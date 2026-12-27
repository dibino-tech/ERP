import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

process.env.AUTH_SESSION_SECRET = 'round4-test-secret-0123456789abcdef-0123456789';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'ad', password: 'ad-pass-1', role: 'admin' },
  { username: 'ed', password: 'ed-pass-1', role: 'editor' },
  { username: 'vi', password: 'vi-pass-1', role: 'viewer' },
]);

/* eslint-disable @typescript-eslint/no-require-imports */
const login = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const ws = require('../app/api/workspace/route') as typeof import('../app/api/workspace/route');
const projects = require('../app/api/projects/route') as typeof import('../app/api/projects/route');
const member = require('../app/api/members/[id]/route') as typeof import('../app/api/members/[id]/route');

test.before(async () => {
  await setupMongoTestEnv('portal_round4');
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

type WsBody = { workspace: { revision: number; roles: Array<{ id: string; name: string; description: string; permissions: string[]; isSystemAdmin?: boolean }>; members: Array<{ id: string; roleId: string }> }; user: { role: string; roleId?: string; permissions?: string[] }; access: { scope: string } };

test('round 4 API: dynamic role permissions are enforced server-side', async () => {
  const admin = await signIn('ad', 'ad-pass-1', '2.2.2.1');
  const editor = await signIn('ed', 'ed-pass-1', '2.2.2.2');
  const viewer = await signIn('vi', 'vi-pass-1', '2.2.2.3');

  // مدیر نقش فقط مشاهده می‌سازد و نقش اعضا را تعیین می‌کند
  const cur = (await (await ws.GET(req('/api/workspace', { cookie: admin }))).json()) as WsBody;
  const roles = [...cur.workspace.roles, { id: 'role-ro', name: 'فقط مشاهده', description: '', permissions: [] }];
  const members = [
    { id: 'm-ed', name: 'ویرایشگر', username: 'ed', active: true, roleId: 'role-ro' },
    { id: 'm-vi', name: 'بیننده', username: 'vi', active: true, roleId: 'role-admin' },
    { id: 'm-ad', name: 'مدیر', username: 'ad', active: true, roleId: 'role-ro' },
  ];
  const put = await ws.PUT(req('/api/workspace', { method: 'PUT', cookie: admin, body: { workspace: { ...cur.workspace, roles, members }, baseRevision: cur.workspace.revision } }));
  assert.equal(put.status, 200);

  // عضوی که نقشش فقط مشاهده است نمی‌تواند بنویسد
  const edGet = (await (await ws.GET(req('/api/workspace', { cookie: editor }))).json()) as WsBody;
  assert.equal(edGet.user.role, 'viewer');
  const edPut = await ws.PUT(req('/api/workspace', { method: 'PUT', cookie: editor, body: { workspace: edGet.workspace, baseRevision: edGet.workspace.revision } }));
  assert.equal(edPut.status, 403);
  assert.equal((await projects.POST(req('/api/projects', { method: 'POST', cookie: editor, body: { name: 'x', code: 'DB-1405-0700' } }))).status, 403);

  // عضوی که نقشش «مدیر» شده دسترسی کامل می‌گیرد
  const viGet = (await (await ws.GET(req('/api/workspace', { cookie: viewer }))).json()) as WsBody;
  assert.equal(viGet.user.role, 'admin');
  assert.equal(viGet.access.scope, 'all');
  assert.equal((await projects.POST(req('/api/projects', { method: 'POST', cookie: viewer, body: { name: 'پروژهٔ مدیر جدید', code: 'DB-1405-0701' } }))).status, 201);

  // مدیر env هرگز پایین نمی‌آید
  const adGet = (await (await ws.GET(req('/api/workspace', { cookie: admin }))).json()) as WsBody;
  assert.equal(adGet.user.role, 'admin');

  // برگرداندن نقش عضو از راه API عضو (فقط با مجوز مدیریت اعضا)
  assert.equal((await member.PATCH(req('/api/members/m-ed', { method: 'PATCH', cookie: editor, body: { roleId: 'role-admin' } }), ctx({ id: 'm-ed' }))).status, 403);
  assert.equal((await member.PATCH(req('/api/members/m-ed', { method: 'PATCH', cookie: admin, body: { roleId: 'role-developer' } }), ctx({ id: 'm-ed' }))).status, 200);
  assert.equal((await projects.POST(req('/api/projects', { method: 'POST', cookie: editor, body: { name: 'حالا مجاز', code: 'DB-1405-0702', owner: 'm-ed' } }))).status, 201);
});
