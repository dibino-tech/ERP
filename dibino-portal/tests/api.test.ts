import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

process.env.AUTH_SESSION_SECRET = 'api-test-secret-0123456789abcdef-0123456789';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'ed', password: 'ed-pass-1', role: 'editor' },
  { username: 'ad', password: 'ad-pass-1', role: 'admin' },
  { username: 'vi', password: 'vi-pass-1', role: 'viewer' },
  { username: 'dev', password: 'dev-pass-1', role: 'editor', memberId: 'm-dev', displayName: 'برنامه‌نویس' },
]);

/* eslint-disable @typescript-eslint/no-require-imports */
const login = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const logout = require('../app/api/auth/logout/route') as typeof import('../app/api/auth/logout/route');
const ws = require('../app/api/workspace/route') as typeof import('../app/api/workspace/route');
const dash = require('../app/api/dashboard/route') as typeof import('../app/api/dashboard/route');
const health = require('../app/api/health/route') as typeof import('../app/api/health/route');

test.before(async () => {
  await setupMongoTestEnv('portal_api');
});

test.after(async () => {
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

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

test('role-scoped workspace: developer sees only own data and cannot clobber hidden data', async () => {
  const admin = await signIn('ad', 'ad-pass-1', '5.5.5.1');
  const cur = (await (await ws.GET(req('/api/workspace', { headers: { cookie: admin } }))).json()) as {
    workspace: { revision: number } & Record<string, unknown>;
  };
  const action = (id: string, assigneeId: string) => ({
    id, title: `اقدام ${id}`, origin: '', assigneeId, createdAt: '2026-11-01', deadline: '', completedAt: '', status: 'open', description: '',
  });
  const seeded = {
    ...cur.workspace,
    members: [
      { id: 'm-dev', name: 'برنامه‌نویس', username: '', active: true },
      { id: 'm-other', name: 'دیگری', username: 'other', active: true },
    ],
    projects: [
      { id: 'p-own', name: 'پروژهٔ من', stage: 'in-progress', owner: 'm-dev', notes: 'یادداشت من', actions: [action('a1', 'm-other')] },
      { id: 'p-task', name: 'پروژهٔ دیگری', stage: 'in-progress', owner: 'm-other', notes: 'محرمانه', actions: [action('a2', 'm-dev'), action('a3', 'm-other')] },
      { id: 'p-hidden', name: 'پنهان', stage: 'prd', owner: 'm-other', notes: 'خیلی محرمانه', actions: [action('a4', 'm-other')] },
    ],
  };
  const normalized = (await import('../src/workspace-config')).normalizeWorkspacePayload(seeded);
  const put = (c: string, payload: unknown, base: number) =>
    ws.PUT(req('/api/workspace', { method: 'PUT', body: JSON.stringify({ workspace: payload, baseRevision: base }), headers: { cookie: c, 'content-type': 'application/json' } }));
  const seededRes = await put(admin, normalized, cur.workspace.revision);
  assert.equal(seededRes.status, 200);

  const dev = await signIn('dev', 'dev-pass-1', '5.5.5.2');
  const got = (await (await ws.GET(req('/api/workspace', { headers: { cookie: dev } }))).json()) as {
    workspace: { revision: number; projects: Array<{ id: string; notes: string; actions: Array<{ id: string; title: string }> }> } & Record<string, unknown>;
    access: { scope: string; fullProjectIds: string[]; partialProjectIds: string[] };
  };
  const ids = got.workspace.projects.map((p) => p.id).sort();
  assert.deepEqual(ids, ['p-own', 'p-task']);
  assert.equal(got.access.scope, 'own');
  assert.deepEqual(got.access.fullProjectIds, ['p-own']);
  const task = got.workspace.projects.find((p) => p.id === 'p-task');
  assert.equal(task?.notes, '');
  assert.deepEqual(task?.actions.map((a) => a.id), ['a2']);
  assert.ok(!JSON.stringify(got).includes('خیلی محرمانه'));

  // تلاش برای پاک‌کردن پروژهٔ پنهان و اقدام دیگران با ذخیرهٔ کل workspace
  const edited = structuredClone(got.workspace);
  edited.projects = edited.projects.filter((p) => p.id !== 'p-own');
  const t2 = edited.projects.find((p) => p.id === 'p-task');
  if (t2) { t2.notes = 'هک'; t2.actions[0]!.title = 'به‌روز شد'; }
  const saved = await put(dev, edited, got.workspace.revision);
  assert.equal(saved.status, 200);

  const after = (await (await ws.GET(req('/api/workspace', { headers: { cookie: admin } }))).json()) as {
    workspace: { revision: number; projects: Array<{ id: string; notes: string; actions: Array<{ id: string; title: string }> }> };
  };
  const byId = new Map(after.workspace.projects.map((p) => [p.id, p]));
  assert.equal(byId.size, 3, 'هیچ پروژه‌ای حذف نشده');
  assert.equal(byId.get('p-hidden')?.notes, 'خیلی محرمانه');
  assert.equal(byId.get('p-task')?.notes, 'محرمانه', 'فیلدهای پروژهٔ دیگران تغییر نکرده');
  assert.deepEqual(byId.get('p-task')?.actions.map((a) => a.id), ['a2', 'a3']);
  assert.equal(byId.get('p-task')?.actions[0]?.title, 'به‌روز شد');

  // ساخت پروژه برای دیگری یا اقدام برای دیگری ممنوع
  const again = (await (await ws.GET(req('/api/workspace', { headers: { cookie: dev } }))).json()) as { workspace: typeof edited };
  const bad = structuredClone(again.workspace);
  bad.projects.push({ ...(bad.projects[0] as object), id: 'p-new', owner: 'm-other', technicalManager: '' } as never);
  assert.equal((await put(dev, bad, again.workspace.revision)).status, 403);
  const bad2 = structuredClone(again.workspace);
  bad2.projects.find((p) => p.id === 'p-task')!.actions.push({ ...action('a9', 'm-other') } as never);
  assert.equal((await put(dev, bad2, again.workspace.revision)).status, 403);
  // تغییر اعضا فقط برای مدیر
  const bad3 = { ...structuredClone(again.workspace), members: [] };
  assert.equal((await put(dev, bad3, again.workspace.revision)).status, 403);
});

test('dashboard API: developer gets a personal dashboard without hidden projects; admin sees all', async () => {
  // داده از آزمون قبلی (p-own، p-task، p-hidden) باقی است
  const dev = await signIn('dev', 'dev-pass-1', '5.5.5.3');
  const admin = await signIn('ad', 'ad-pass-1', '5.5.5.4');
  const anon = await dash.GET(req('/api/dashboard'));
  assert.equal(anon.status, 401);

  const devRes = await dash.GET(req('/api/dashboard', { headers: { cookie: dev } }));
  assert.equal(devRes.status, 200);
  const devText = await devRes.text();
  assert.ok(!devText.includes('p-hidden') && !devText.includes('خیلی محرمانه'));
  const devBody = JSON.parse(devText) as { view: string; dashboard: { projects: Array<{ id: string; partial: boolean }>; kpis: { openActions: number }; recentActions: Array<{ id: string }> } };
  assert.equal(devBody.view, 'mine');
  assert.deepEqual(devBody.dashboard.projects.map((p) => p.id).sort(), ['p-own', 'p-task']);
  assert.equal(devBody.dashboard.projects.find((p) => p.id === 'p-task')?.partial, true);
  assert.deepEqual(devBody.dashboard.recentActions.map((a) => a.id), ['a2']);
  assert.equal(devBody.dashboard.kpis.openActions, 1);

  // کاربر عادی نمی‌تواند با view=all نمای کل را بگیرد
  const devAll = (await (await dash.GET(req('/api/dashboard?view=all', { headers: { cookie: dev } }))).json()) as { view: string };
  assert.equal(devAll.view, 'mine');

  const adminBody = (await (await dash.GET(req('/api/dashboard', { headers: { cookie: admin } }))).json()) as { view: string; dashboard: { projects: Array<{ id: string }>; kpis: { openActions: number } } };
  assert.equal(adminBody.view, 'all');
  assert.equal(adminBody.dashboard.projects.length, 3);
  assert.equal(adminBody.dashboard.kpis.openActions, 4);
  const filtered = (await (await dash.GET(req('/api/dashboard?stage=prd', { headers: { cookie: admin } }))).json()) as { dashboard: { projects: Array<{ id: string }> } };
  assert.deepEqual(filtered.dashboard.projects.map((p) => p.id), ['p-hidden']);
});

test('health: reports mongo ok when connected', async () => {
  const res = await health.GET();
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; mongo: string; storageMode: string };
  assert.equal(body.ok, true);
  assert.equal(body.mongo, 'ok');
  assert.equal(body.storageMode, 'mongo');
});
