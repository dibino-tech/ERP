import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

process.env.AUTH_SESSION_SECRET = 'entity-test-secret-0123456789abcdef-0123456789';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'ad', password: 'ad-pass-1', role: 'admin' },
  { username: 'vi', password: 'vi-pass-1', role: 'viewer' },
]);

/* eslint-disable @typescript-eslint/no-require-imports */
const login = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const ws = require('../app/api/workspace/route') as typeof import('../app/api/workspace/route');
const pulses = require('../app/api/pulses/route') as typeof import('../app/api/pulses/route');
const pulse = require('../app/api/pulses/[id]/route') as typeof import('../app/api/pulses/[id]/route');
const projects = require('../app/api/projects/route') as typeof import('../app/api/projects/route');
const project = require('../app/api/projects/[id]/route') as typeof import('../app/api/projects/[id]/route');
const actions = require('../app/api/projects/[id]/actions/route') as typeof import('../app/api/projects/[id]/actions/route');
const action = require('../app/api/projects/[id]/actions/[actionId]/route') as typeof import('../app/api/projects/[id]/actions/[actionId]/route');
const members = require('../app/api/members/route') as typeof import('../app/api/members/route');
const customers = require('../app/api/customers/route') as typeof import('../app/api/customers/route');

test.before(async () => {
  await setupMongoTestEnv('portal_entity');
});

test.after(async () => {
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

const BASE = 'http://portal.test';
const req = (url: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(new URL(url, BASE), {
    method: init.method ?? 'GET',
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers: { ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...(init.cookie ? { cookie: init.cookie } : {}), ...(init.headers ?? {}) },
  });
const ctx = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });

async function signIn(username: string, password: string, ip: string): Promise<string> {
  const res = await login.POST(req('/api/auth/login', { method: 'POST', body: { username, password }, headers: { 'x-forwarded-for': ip } }));
  assert.equal(res.status, 200);
  return (res.headers.get('set-cookie') || '').split(';')[0] as string;
}

test('entity API: CRUD, auth, and concurrent edits of different entities do not 409', async () => {
  const admin = await signIn('ad', 'ad-pass-1', '1.1.1.1');
  const viewer = await signIn('vi', 'vi-pass-1', '1.1.1.2');

  assert.equal((await pulses.GET(req('/api/pulses'))).status, 401);

  const p = await projects.POST(req('/api/projects', { method: 'POST', cookie: admin, body: { name: 'پروژهٔ آزمون', code: 'DB-1405-0500', customerId: '' } }));
  assert.equal(p.status, 201);
  const pid = ((await p.json()) as { item: { id: string; stage: string } }).item;
  assert.equal(pid.stage, '', 'بدون مرحله → نامشخص');
  const p2 = await projects.POST(req('/api/projects', { method: 'POST', cookie: admin, body: { name: 'دومی', code: 'CTR-1405-0501' } }));
  const pid2 = ((await p2.json()) as { item: { id: string; stage: string } }).item;
  assert.equal(pid2.stage, 'support');

  // دو تغییر هم‌زمان روی موجودیت‌های متفاوت: هر دو موفق، هیچ 409
  const [r1, r2, r3] = await Promise.all([
    project.PATCH(req(`/api/projects/${pid.id}`, { method: 'PATCH', cookie: admin, body: { orderStatus: 'محاسبه قیمت' } }), ctx({ id: pid.id })),
    project.PATCH(req(`/api/projects/${pid2.id}`, { method: 'PATCH', cookie: admin, body: { manualHealth: 'yellow' } }), ctx({ id: pid2.id })),
    actions.POST(req(`/api/projects/${pid.id}/actions`, { method: 'POST', cookie: admin, body: { title: 'اقدام هم‌زمان' } }), ctx({ id: pid.id })),
  ]);
  assert.deepEqual([r1.status, r2.status, r3.status], [200, 200, 201]);
  const actId = ((await r3.json()) as { item: { id: string } }).item.id;

  const all = (await (await ws.GET(req('/api/workspace', { cookie: admin }))).json()) as { workspace: { revision: number; projects: Array<{ id: string; orderStatus: string; manualHealth: string; actions: unknown[] }> } };
  const byId = new Map(all.workspace.projects.map((x) => [x.id, x]));
  assert.equal(byId.get(pid.id)?.orderStatus, 'محاسبه قیمت');
  assert.equal(byId.get(pid2.id)?.manualHealth, 'yellow');
  assert.equal(byId.get(pid.id)?.actions.length, 1);

  // پالس: ساخت، خواندن، ویرایش، حذف
  const cp = await pulses.POST(req('/api/pulses', { method: 'POST', cookie: admin, body: { projectId: pid.id, health: 'green', note: 'آزمون' } }));
  assert.equal(cp.status, 201);
  const pul = ((await cp.json()) as { item: { id: string } }).item;
  const list = (await (await pulses.GET(req(`/api/pulses?projectId=${pid.id}`, { cookie: admin }))).json()) as { items: unknown[] };
  assert.equal(list.items.length, 1);
  assert.equal((await pulse.PATCH(req(`/api/pulses/${pul.id}`, { method: 'PATCH', cookie: admin, body: { health: 'red' } }), ctx({ id: pul.id }))).status, 200);
  assert.equal((await pulse.PATCH(req(`/api/pulses/${pul.id}`, { method: 'PATCH', cookie: viewer, body: { health: 'green' } }), ctx({ id: pul.id }))).status, 403);
  assert.equal((await pulse.DELETE(req(`/api/pulses/${pul.id}`, { method: 'DELETE', cookie: admin }), ctx({ id: pul.id }))).status, 200);
  assert.equal((await pulse.GET(req(`/api/pulses/${pul.id}`, { cookie: admin }), ctx({ id: pul.id }))).status, 404);

  // خطاهای ورودی
  assert.equal((await pulses.POST(req('/api/pulses', { method: 'POST', cookie: admin, body: { projectId: pid.id, health: 'purple' } }))).status, 422);
  assert.equal((await pulses.POST(req('/api/pulses', { method: 'POST', cookie: admin, body: { projectId: pid.id, health: 'red' }, headers: { origin: 'https://evil.example' } }))).status, 403);
  assert.equal((await members.POST(req('/api/members', { method: 'POST', cookie: viewer, body: { name: 'x' } }))).status, 403);
  const m = await members.POST(req('/api/members', { method: 'POST', cookie: admin, body: { name: 'عضو آزمون', weeklyCapacityHours: 32 } }));
  assert.equal(m.status, 201);
  assert.equal(((await m.json()) as { item: { weeklyCapacityHours: number } }).item.weeklyCapacityHours, 32);
  assert.equal((await customers.POST(req('/api/customers', { method: 'POST', cookie: admin, body: { name: '' } }))).status, 422);

  // اقدام: ویرایش و حذف
  assert.equal((await action.PATCH(req('/x', { method: 'PATCH', cookie: admin, body: { status: 'done' } }), ctx({ id: pid.id, actionId: actId }))).status, 200);
  assert.equal((await action.DELETE(req('/x', { method: 'DELETE', cookie: admin }), ctx({ id: pid.id, actionId: actId }))).status, 200);
  assert.equal((await action.DELETE(req('/x', { method: 'DELETE', cookie: admin }), ctx({ id: pid.id, actionId: actId }))).status, 404);

  // PUT کل workspace هنوز کار می‌کند (ورود انبوه)
  const cur = (await (await ws.GET(req('/api/workspace', { cookie: admin }))).json()) as { workspace: { revision: number } };
  const put = await ws.PUT(req('/api/workspace', { method: 'PUT', cookie: admin, body: { workspace: cur.workspace, baseRevision: cur.workspace.revision } }));
  assert.equal(put.status, 200);
});
