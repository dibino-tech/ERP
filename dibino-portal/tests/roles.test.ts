import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { setupMongoTestEnv, stopMongoTestReplSet } from './mongo-test-helper';
import { AccessError, assertValidRoleMutation, effectiveUser, hasPermission, scopeWorkspace } from '../src/access';
import { applyEntityOp, EntityError } from '../src/entity-ops';
import { ALL_PERMISSIONS, SYSTEM_ADMIN_ROLE_ID, SYSTEM_ADMIN_ROLE_NAME } from '../src/roles';
import type { AuthUser } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import * as login from '../app/api/auth/login/route';
import * as wsRoute from '../app/api/workspace/route';
import * as payslipsRoute from '../app/api/payslips/route';
import * as payslipPubRoute from '../app/api/payslips/publication/route';
import * as mcpKeysRoute from '../app/api/mcp-keys/route';
import * as tarazRoute from '../app/api/integrations/taraz/route';
import * as vaultRoute from '../app/api/vault/route';
import * as reorderRoute from '../app/api/projects/reorder/route';

process.env.AUTH_SESSION_SECRET = 'roles-test-secret-0123456789abcdef';
process.env.VAULT_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'boss', password: 'boss-pass-1', displayName: 'کامیار', role: 'admin' },
  { username: 'finance', password: 'fin-pass-1', displayName: 'حسابدار', role: 'editor' },
  { username: 'dev', password: 'dev-pass-1', displayName: 'مهدی', role: 'editor' },
  { username: 'guest', password: 'guest-pass-1', displayName: 'بیننده', role: 'viewer' },
]);

before(async () => {
  await setupMongoTestEnv('roles');
});

after(async () => {
  await stopMongoTestReplSet();
});

function req(path: string, init: { method?: string; body?: unknown; cookie?: string; ip?: string } = {}): NextRequest {
  const headers = new Headers({ host: 'localhost:3000', origin: 'http://localhost:3000', 'x-forwarded-for': init.ip ?? '9.9.9.1' });
  if (init.cookie) headers.set('cookie', init.cookie);
  if (init.body !== undefined) headers.set('content-type', 'application/json');
  return new NextRequest(`http://localhost:3000${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

async function signIn(username: string, password: string, ip: string): Promise<string> {
  const res = await login.POST(req('/api/auth/login', { method: 'POST', body: { username, password }, ip }));
  assert.equal(res.status, 200);
  return (res.headers.get('set-cookie') || '').split(';')[0] as string;
}

test('roles: auto-migrates the 5 live Loop members cleanly without accessLevel', () => {
  const migrated = normalizeWorkspacePayload({
    members: [
      { id: 'کامیار', name: 'کامیار', username: 'tools@kamyarpouretesam.com', active: true, title: 'مدیر', accessLevel: 'admin' },
      { id: 'مهدی', name: 'مهدی', username: 'mahdi.elmi@dibino.tech', active: true, title: 'برنامه‌نویس', accessLevel: 'editor' },
      { id: 'نگار', name: 'نگار', username: 'negar.kazempour@dibino.tech', active: true, title: 'مدیر پروژه', accessLevel: 'editor' },
      { id: 'روژان', name: 'روژان', username: 'rozhan.shaliari@dibino.tech', active: true, title: 'برنامه‌نویس', accessLevel: 'editor' },
      { id: 'امیر', name: 'امیر', username: '', active: true, title: '', accessLevel: '' },
    ],
  });

  assert.ok(migrated.roles.some((r) => r.id === SYSTEM_ADMIN_ROLE_ID && r.isSystemAdmin));
  const byId = new Map(migrated.members.map((m) => [m.id, m]));
  assert.equal(byId.get('کامیار')?.roleId, 'role-admin');
  assert.equal(byId.get('کامیار')?.title, 'مدیر');
  assert.equal(byId.get('مهدی')?.roleId, 'role-developer');
  assert.equal(byId.get('مهدی')?.title, 'برنامه‌نویس');
  assert.equal(byId.get('نگار')?.roleId, 'role-pm');
  assert.equal(byId.get('نگار')?.title, 'مدیر پروژه');
  assert.equal(byId.get('روژان')?.roleId, 'role-developer');
  assert.equal(byId.get('امیر')?.roleId, '');
  assert.equal(byId.get('امیر')?.title, '');

  for (const m of migrated.members) {
    assert.equal('accessLevel' in (m as unknown as Record<string, unknown>), false, 'accessLevel باید کاملاً حذف شده باشد');
  }
});

test('roles: locked system admin role cannot be deleted or stripped, and assigned roles cannot be deleted', () => {
  const w = normalizeWorkspacePayload({
    members: [{ id: 'm1', name: 'مهدی', username: 'dev', active: true, roleId: 'role-developer' }],
  });

  // تلاش برای حذف نقش مدیر
  assert.throws(
    () => assertValidRoleMutation(w.roles, w.roles.filter((r) => r.id !== SYSTEM_ADMIN_ROLE_ID), w.members),
    AccessError,
  );

  // تلاش برای کم‌کردن مجوزهای نقش مدیر → همیشه با همه مجوزها برمی‌گردد
  const tampered = w.roles.map((r) => (r.id === SYSTEM_ADMIN_ROLE_ID ? { ...r, name: 'عادی', permissions: [] } : r));
  const validated = assertValidRoleMutation(w.roles, tampered, w.members);
  const adminRole = validated.find((r) => r.id === SYSTEM_ADMIN_ROLE_ID)!;
  assert.equal(adminRole.name, SYSTEM_ADMIN_ROLE_NAME);
  assert.equal(adminRole.isSystemAdmin, true);
  assert.equal(adminRole.permissions.length, ALL_PERMISSIONS.length);

  // تلاش برای حذف نقشی که به همکار تخصیص داده شده
  assert.throws(
    () => assertValidRoleMutation(w.roles, w.roles.filter((r) => r.id !== 'role-developer'), w.members),
    AccessError,
  );

  // حذف نقش بدون عضو مجاز است
  const afterDelete = assertValidRoleMutation(w.roles, w.roles.filter((r) => r.id !== 'role-seo'), w.members);
  assert.equal(afterDelete.some((r) => r.id === 'role-seo'), false);
});

test('roles: standalone payslips.manage grants ONLY payslip management and blocks unrelated admin areas', async () => {
  const bossCookie = await signIn('boss', 'boss-pass-1', '9.9.1.1');
  const finCookie = await signIn('finance', 'fin-pass-1', '9.9.1.2');
  const devCookie = await signIn('dev', 'dev-pass-1', '9.9.1.3');
  const guestCookie = await signIn('guest', 'guest-pass-1', '9.9.1.4');

  // ساخت نقش «مسئول فیش حقوقی» که فقط تیک payslips.manage دارد + نقش «فقط مشاهده» بدون هیچ مجوزی
  const cur = (await (await wsRoute.GET(req('/api/workspace', { cookie: bossCookie }))).json()) as {
    workspace: Record<string, unknown> & { revision: number; roles: Array<Record<string, unknown>> };
  };
  const customRoles = [
    ...cur.workspace.roles,
    { id: 'role-payroll', name: 'مسئول فیش حقوقی', description: 'فقط مدیریت فیش حقوقی', permissions: ['payslips.manage'] },
    { id: 'role-readonly', name: 'فقط مشاهده', description: 'بدون مجوز نوشتن', permissions: [] },
  ];
  const members = [
    { id: 'm-boss', name: 'کامیار', username: 'boss', active: true, roleId: 'role-admin' },
    { id: 'm-fin', name: 'حسابدار', username: 'finance', active: true, roleId: 'role-payroll' },
    { id: 'm-dev', name: 'مهدی', username: 'dev', active: true, roleId: 'role-developer' },
    { id: 'm-guest', name: 'بیننده', username: 'guest', active: true, roleId: 'role-readonly' },
  ];
  const putRes = await wsRoute.PUT(
    req('/api/workspace', {
      method: 'PUT',
      cookie: bossCookie,
      body: { workspace: { ...cur.workspace, roles: customRoles, members }, baseRevision: cur.workspace.revision },
    }),
  );
  assert.equal(putRes.status, 200);

  // ۱. مسئول فیش حقوقی می‌تواند یادداشت مدیر برای فیش حقوقی مهدی ذخیره کند و فیش همه را ببیند
  const finPayslipGet = await payslipsRoute.GET(req('/api/payslips?memberId=m-dev', { cookie: finCookie }));
  assert.equal(finPayslipGet.status, 200);
  const finPayslipData = (await finPayslipGet.json()) as { isAdmin: boolean };
  assert.equal(finPayslipData.isAdmin, true);

  const finPubNote = await payslipPubRoute.PUT(
    req('/api/payslips/publication', {
      method: 'PUT',
      cookie: finCookie,
      body: { memberId: 'm-dev', year: 1405, month: 9, adminNote: 'تأیید مالی انجام شد' },
    }),
  );
  assert.equal(finPubNote.status, 200);

  // ۲. مسئول فیش حقوقی به بخش‌های مدیریتی دیگر دسترسی ندارد (۴۰۳)
  assert.equal((await mcpKeysRoute.GET(req('/api/mcp-keys', { cookie: finCookie }))).status, 403);
  assert.equal((await tarazRoute.GET(req('/api/integrations/taraz', { cookie: finCookie }))).status, 403);
  assert.equal(
    (await vaultRoute.POST(req('/api/vault', { method: 'POST', cookie: finCookie, body: { title: 'x', secret: 'y' } }))).status,
    403,
  );
  assert.equal(
    (await reorderRoute.POST(req('/api/projects/reorder', { method: 'POST', cookie: finCookie, body: { projectIds: [] } }))).status,
    403,
  );

  // ۳. برنامه‌نویس (بدون payslips.manage) نمی‌تواند فیش دیگران را ببیند یا یادداشت مدیر ثبت کند (۴۰۳)
  assert.equal((await payslipsRoute.GET(req('/api/payslips?memberId=m-fin', { cookie: devCookie }))).status, 403);
  assert.equal(
    (
      await payslipPubRoute.PUT(
        req('/api/payslips/publication', {
          method: 'PUT',
          cookie: devCookie,
          body: { memberId: 'm-dev', year: 1405, month: 9, adminNote: 'غیرمجاز' },
        }),
      )
    ).status,
    403,
  );

  // ۴. نقش فقط مشاهده (بدون هیچ مجوزی) در نوشتن ۴۰۳ می‌گیرد
  const guestWs = (await (await wsRoute.GET(req('/api/workspace', { cookie: guestCookie }))).json()) as {
    workspace: Record<string, unknown> & { revision: number };
    user: { role: string; permissions: string[] };
  };
  assert.equal(guestWs.user.role, 'viewer');
  assert.deepEqual(guestWs.user.permissions, []);
  const guestPut = await wsRoute.PUT(
    req('/api/workspace', {
      method: 'PUT',
      cookie: guestCookie,
      body: { workspace: guestWs.workspace, baseRevision: guestWs.workspace.revision },
    }),
  );
  assert.equal(guestPut.status, 403);
});

test('roles: granular HR and project permissions work independently', () => {
  const w = normalizeWorkspacePayload({
    roles: [
      { id: 'role-admin', name: 'مدیر', description: '', permissions: [...ALL_PERMISSIONS], isSystemAdmin: true },
      { id: 'role-hr-only', name: 'مدیر منابع انسانی', description: '', permissions: ['hr.view_team', 'hr.manage'] },
    ],
    members: [
      { id: 'm-hr', name: 'سارا', username: 'sara', active: true, roleId: 'role-hr-only' },
      { id: 'm-dev', name: 'مهدی', username: 'dev', active: true, roleId: 'role-developer' },
    ],
    projects: [{ id: 'p1', code: 'DB-1', name: 'پروژه یک', owner: 'm-hr' }],
    leaveRequests: [
      {
        id: 'l1',
        memberId: 'm-dev',
        leaveType: 'استحقاقی',
        fromDate: '2026-12-28',
        toDate: '2026-12-28',
        fullDay: true,
        status: 'pending',
      },
    ],
  });

  const saraBase: AuthUser = { username: 'sara', displayName: 'سارا', role: 'editor', roleLabel: '' };
  const sara = effectiveUser(saraBase, w.members, w.roles);
  assert.equal(hasPermission(sara, 'hr.manage'), true);
  assert.equal(hasPermission(sara, 'payslips.manage'), false);
  assert.equal(hasPermission(sara, 'projects.delete'), false);

  // سارا مرخصی مهدی را می‌بیند و تأیید می‌کند
  const scoped = scopeWorkspace(w, sara);
  assert.equal(scoped.workspace.leaveRequests.length, 1);
  const approved = applyEntityOp(w, sara, { kind: 'leaveRequests', method: 'update', id: 'l1', data: { status: 'approved' } });
  assert.equal(approved.next.leaveRequests[0]?.status, 'approved');

  // اما سارا نمی‌تواند پروژه را حذف کند
  assert.throws(
    () => applyEntityOp(w, sara, { kind: 'projects', method: 'delete', id: 'p1' }),
    (e: unknown) => e instanceof EntityError && e.status === 403,
  );
});
