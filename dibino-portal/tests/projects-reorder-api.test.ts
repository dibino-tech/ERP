import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

process.env.AUTH_SESSION_SECRET = 'reorder-test-secret-0123456789abcdef-01234567';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'rad', password: 'rad-pass-1', role: 'admin' },
  { username: 'rvi', password: 'rvi-pass-1', role: 'viewer' },
]);

/* eslint-disable @typescript-eslint/no-require-imports */
const login = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const projects = require('../app/api/projects/route') as typeof import('../app/api/projects/route');
const reorder = require('../app/api/projects/reorder/route') as typeof import('../app/api/projects/reorder/route');
const ws = require('../app/api/workspace/route') as typeof import('../app/api/workspace/route');

test.before(async () => {
  await setupMongoTestEnv('portal_reorder');
});

test.after(async () => {
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

const BASE = 'http://portal.test';
const req = (url: string, init: { method?: string; body?: unknown; cookie?: string } = {}) =>
  new NextRequest(new URL(url, BASE), {
    method: init.method ?? 'GET',
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers: { ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...(init.cookie ? { cookie: init.cookie } : {}) },
  });

async function signIn(username: string, password: string, ip: string): Promise<string> {
  const res = await login.POST(req('/api/auth/login', { method: 'POST', body: { username, password } }));
  assert.equal(res.status, 200, ip);
  return (res.headers.get('set-cookie') || '').split(';')[0] as string;
}

type Item = { id: string; code: string; order: number };

test('projects reorder API: admin sets manual order; list returns manual order; validation and permissions', async () => {
  const admin = await signIn('rad', 'rad-pass-1', '1');
  const viewer = await signIn('rvi', 'rvi-pass-1', '2');

  const ids: string[] = [];
  const codes: string[] = [];
  for (let i = 0; i < 4; i++) {
    const code = 'RO-1405-060' + i;
    const res = await projects.POST(req('/api/projects', { method: 'POST', cookie: admin, body: { name: 'پروژه ' + i, code } }));
    assert.equal(res.status, 201);
    ids.push(((await res.json()) as { item: { id: string } }).item.id);
    codes.push(code);
  }

  assert.equal((await reorder.POST(req('/api/projects/reorder', { method: 'POST', body: { projectIds: ids } }))).status, 401);
  assert.equal((await reorder.POST(req('/api/projects/reorder', { method: 'POST', cookie: viewer, body: { projectIds: ids } }))).status, 403);

  const [a, b, c, d] = ids as [string, string, string, string];
  const ok = await reorder.POST(req('/api/projects/reorder', { method: 'POST', cookie: admin, body: { projectIds: [d, codes[1], a, c] } }));
  assert.equal(ok.status, 200);
  const body = (await ok.json()) as { items: Item[] };
  assert.deepEqual(body.items.map((x) => x.id), [d, b, a, c]);
  assert.deepEqual(body.items.map((x) => x.order), [0, 1, 2, 3]);

  const listed = (await (await projects.GET(req('/api/projects', { cookie: admin }))).json()) as { items: Item[] };
  assert.deepEqual(listed.items.map((x) => x.id), [d, b, a, c]);

  const saved = (await (await ws.GET(req('/api/workspace', { cookie: admin }))).json()) as { workspace: { projects: Item[] } };
  const orderOf = new Map(saved.workspace.projects.map((p) => [p.id, p.order]));
  assert.equal(orderOf.get(d), 0);
  assert.equal(orderOf.get(c), 3);

  assert.equal((await reorder.POST(req('/api/projects/reorder', { method: 'POST', cookie: admin, body: { projectIds: [] } }))).status, 400);
  assert.equal((await reorder.POST(req('/api/projects/reorder', { method: 'POST', cookie: admin, body: { ids } }))).status, 400);
  assert.equal((await reorder.POST(req('/api/projects/reorder', { method: 'POST', cookie: admin, body: { projectIds: [a, a] } }))).status, 400);
  assert.equal((await reorder.POST(req('/api/projects/reorder', { method: 'POST', cookie: admin, body: { projectIds: [a, 'missing'] } }))).status, 404);

  // فهرست ناموفق چیزی را تغییر نمی‌دهد
  const after = (await (await projects.GET(req('/api/projects', { cookie: admin }))).json()) as { items: Item[] };
  assert.deepEqual(after.items.map((x) => x.id), [d, b, a, c]);
});
