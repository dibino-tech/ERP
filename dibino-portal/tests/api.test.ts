import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-api-'));
process.env.DATA_DIR = tmp;
process.env.AUTH_SESSION_SECRET = 'api-test-secret-0123456789abcdef-0123456789';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'ed', password: 'ed-pass-1', role: 'editor' },
  { username: 'ad', password: 'ad-pass-1', role: 'admin' },
  { username: 'vi', password: 'vi-pass-1', role: 'viewer' },
]);

/* eslint-disable @typescript-eslint/no-require-imports */
const login = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const logout = require('../app/api/auth/logout/route') as typeof import('../app/api/auth/logout/route');
const ws = require('../app/api/workspace/route') as typeof import('../app/api/workspace/route');

const BASE = 'http://portal.test';
const req = (url: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(new URL(url, BASE), { method: init.method ?? 'GET', body: init.body, headers: init.headers });

async function signIn(username: string, password: string, ip = '9.9.9.9'): Promise<string> {
  const res = await login.POST(
    req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    }),
  );
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie') || '';
  return cookie.split(';')[0] as string;
}

test('login: malformed JSON -> clean 400 without parser text', async () => {
  const res = await login.POST(
    req('/api/auth/login', { method: 'POST', body: '{bad', headers: { 'content-type': 'application/json' } }),
  );
  assert.equal(res.status, 400);
  const body = (await res.json()) as { error: string };
  assert.equal(body.error, 'درخواست نامعتبر است.');
});

test('login: rate limited after repeated failures (429 + Retry-After)', async () => {
  let last = 0;
  for (let i = 0; i < 6; i += 1) {
    const res = await login.POST(
      req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: 'ed', password: 'wrong' }),
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '7.7.7.7' },
      }),
    );
    last = res.status;
    if (i === 5) assert.ok(res.headers.get('retry-after'));
  }
  assert.equal(last, 429);
});

test('workspace: 409 on stale revision, viewer is read-only, editor cannot change settings', async () => {
  const cookie = await signIn('ed', 'ed-pass-1');
  const get = await ws.GET(req('/api/workspace', { headers: { cookie } }));
  const { workspace } = (await get.json()) as { workspace: { revision: number; settings: Record<string, string> } };
  const put = (c: string, payload: unknown, base: number) =>
    ws.PUT(
      req('/api/workspace', {
        method: 'PUT',
        body: JSON.stringify({ workspace: payload, baseRevision: base }),
        headers: { cookie: c, 'content-type': 'application/json' },
      }),
    );
  const first = await put(cookie, workspace, workspace.revision);
  assert.equal(first.status, 200);
  const stale = await put(cookie, workspace, workspace.revision);
  assert.equal(stale.status, 409);
  const body = (await stale.json()) as { code: string; workspace: { revision: number } };
  assert.equal(body.code, 'conflict');
  assert.equal(body.workspace.revision, workspace.revision + 1);

  const settingsChange = { ...workspace, settings: { ...workspace.settings, workspaceName: 'تغییر' } };
  assert.equal((await put(cookie, settingsChange, workspace.revision + 1)).status, 403);

  const viewer = await signIn('vi', 'vi-pass-1');
  assert.equal((await put(viewer, workspace, workspace.revision + 1)).status, 403);
});

test('workspace: body size limit, content-type and schema validation', async () => {
  process.env.WORKSPACE_MAX_BYTES = '2000';
  const cookie = await signIn('ad', 'ad-pass-1', '8.8.8.8');
  const big = JSON.stringify({ workspace: { projects: [], notes: 'x'.repeat(5000) }, baseRevision: 0 });
  const r1 = await ws.PUT(
    req('/api/workspace', { method: 'PUT', body: big, headers: { cookie, 'content-type': 'application/json' } }),
  );
  assert.equal(r1.status, 413);
  delete process.env.WORKSPACE_MAX_BYTES;
  const r2 = await ws.PUT(
    req('/api/workspace', { method: 'PUT', body: '{}', headers: { cookie, 'content-type': 'text/plain' } }),
  );
  assert.equal(r2.status, 415);
  const r3 = await ws.PUT(
    req('/api/workspace', {
      method: 'PUT',
      body: JSON.stringify({ workspace: { projects: [{ id: 1 }] }, baseRevision: 0 }),
      headers: { cookie, 'content-type': 'application/json' },
    }),
  );
  assert.equal(r3.status, 422);
  const r4 = await ws.PUT(
    req('/api/workspace', {
      method: 'PUT',
      body: '{}',
      headers: { cookie, 'content-type': 'application/json', origin: 'https://evil.example' },
    }),
  );
  assert.equal(r4.status, 403);
});

test('logout invalidates the copied cookie', async () => {
  const cookie = await signIn('ad', 'ad-pass-1', '6.6.6.6');
  assert.equal((await ws.GET(req('/api/workspace', { headers: { cookie } }))).status, 200);
  await logout.POST(req('/api/auth/logout', { method: 'POST', headers: { cookie } }));
  assert.equal((await ws.GET(req('/api/workspace', { headers: { cookie } }))).status, 401);
});
