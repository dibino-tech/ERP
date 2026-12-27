import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveUser, mergeScopedWrite, AccessError } from '../src/access';
import { projectInsight } from '../src/dashboard';
import { applyEntityOp, EntityError } from '../src/entity-ops';
import { memberRoleOptions, MEMBER_ROLES } from '../src/labels';
import { buildReports } from '../src/reports';
import type { AuthUser } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { validateWorkspace } from '../src/workspace-schema';

const admin: AuthUser = { username: 'ad', displayName: 'مدیر', role: 'admin', roleLabel: '' };
const ali: AuthUser = { username: 'ali', displayName: 'علی', role: 'editor', roleLabel: '' };
const vio: AuthUser = { username: 'vio', displayName: 'ویو', role: 'viewer', roleLabel: '' };

const ws = () =>
  normalizeWorkspacePayload({
    members: [
      { id: 'm-ad', name: 'مدیر', username: 'ad', active: true, roleId: 'role-developer' },
      { id: 'm-ali', name: 'علی', username: 'ali', active: true, email: 'ali@x.test', weeklyCapacityHours: 30, phone: '0912', roleId: 'role-developer', title: 'برنامه‌نویس' },
      { id: 'm-vio', name: 'ویو', username: 'vio', active: true, roleId: 'role-developer' },
    ],
    projects: [
      {
        id: 'p1', code: 'DB-1405-0001', name: 'یک', stage: 'in-progress', owner: 'm-ali',
        phases: [{ id: 'ph1', title: 'فاز قدیمی', status: 'completed', order: 0 }],
        milestoneDetails: [
          { id: 'ms1', title: 'تحویل', customerDeadline: '2026-12-05', status: 'delivered', order: 0 },
          { id: 'ms2', title: 'تحویل ۲', customerDeadline: '2026-12-20', status: 'planned', order: 1 },
        ],
        history: [{ id: 'h1', at: '2026-11-20T10:00:00Z', title: 'رویداد قدیمی', actor: 'x', source: 'manual' }],
      },
    ],
  });

test('round 4: member roleId is normalized, migrated from legacy data, and validated without accessLevel', () => {
  const w = ws();
  assert.equal(w.members.find((m) => m.id === 'm-ali')?.roleId, 'role-developer');
  assert.equal('accessLevel' in (w.members[0] as unknown as Record<string, unknown>), false);
  const legacy = normalizeWorkspacePayload({
    members: [{ id: 'x', name: 'x', username: '', active: true, accessLevel: 'admin' }],
  });
  assert.equal(legacy.members[0]?.roleId, 'role-admin');
  assert.equal(legacy.members[0]?.title, 'مدیر');
  assert.equal(validateWorkspace(w).ok, true);
});

test('round 4: effectiveUser applies member role; env admins are never demoted', () => {
  const w = ws();
  assert.equal(effectiveUser(admin, w.members, w.roles).role, 'admin', 'مدیر env همیشه مدیر می‌ماند');
  assert.equal(effectiveUser(ali, w.members, w.roles).role, 'editor');
  const vioEff = effectiveUser(vio, w.members, w.roles);
  assert.equal(vioEff.role, 'editor');
  assert.equal(vioEff.roleLabel, 'برنامه‌نویس');
  const demoted = normalizeWorkspacePayload({
    roles: [...w.roles, { id: 'role-ro', name: 'فقط مشاهده', description: '', permissions: [] }],
    members: [{ id: 'm-ali', name: 'علی', username: 'ali', active: true, roleId: 'role-ro' }],
  });
  assert.equal(effectiveUser(ali, demoted.members, demoted.roles).role, 'viewer');
  assert.equal(effectiveUser({ ...ali, username: 'nobody', displayName: 'ناشناس' }, w.members, w.roles).role, 'editor', 'بدون عضو متناظر');
});

test('round 4: non-admin may only change own email/phone/capacity via the members API', () => {
  const w = ws();
  assert.throws(() => applyEntityOp(w, ali, { kind: 'members', method: 'update', id: 'm-vio', data: { roleId: 'role-admin' } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  assert.throws(() => applyEntityOp(w, ali, { kind: 'members', method: 'update', id: 'm-ali', data: { email: 'new@x.test', roleId: 'role-admin' } }), (e: unknown) => e instanceof EntityError && e.status === 403, 'نقش خودش را بالا نمی‌برد');
  assert.throws(() => applyEntityOp(w, ali, { kind: 'members', method: 'update', id: 'm-ali', data: { title: 'مدیر' } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  const { next } = applyEntityOp(w, ali, { kind: 'members', method: 'update', id: 'm-ali', data: { email: 'new@x.test', name: 'علی' } });
  const me = next.members.find((m) => m.id === 'm-ali')!;
  assert.equal(me.email, 'new@x.test');
  assert.equal(me.roleId, 'role-developer');
  assert.equal(me.title, 'برنامه‌نویس');
  // ادغام PUT غیرمدیر: تغییر نقش خودش رد می‌شود
  const incoming = structuredClone(w);
  incoming.members.find((m) => m.id === 'm-ali')!.roleId = 'role-admin';
  assert.throws(() => mergeScopedWrite(w, incoming, ali), AccessError);
  // مدیر می‌تواند نقش را تغییر دهد
  const byAdmin = applyEntityOp(w, admin, { kind: 'members', method: 'update', id: 'm-ali', data: { roleId: 'role-pm' } });
  assert.equal(byAdmin.next.members.find((m) => m.id === 'm-ali')?.roleId, 'role-pm');
  assert.equal(byAdmin.next.members.find((m) => m.id === 'm-ali')?.title, 'مدیر پروژه');
});

test('round 4: member form keeps hidden fields intact (capacity, phone, username)', () => {
  const w = ws();
  const { next } = applyEntityOp(w, admin, { kind: 'members', method: 'update', id: 'm-ali', data: { roleId: 'role-pm' } });
  const m = next.members.find((x) => x.id === 'm-ali')!;
  assert.equal(m.weeklyCapacityHours, 30);
  assert.equal(m.phone, '0912');
  assert.equal(m.username, 'ali');
  assert.equal(m.title, 'مدیر پروژه');
});

test('round 4: role list is predefined and keeps legacy free-text roles selectable', () => {
  const opts = memberRoleOptions(['برنامه‌نویس', 'نقش قدیمی', '', 'نقش قدیمی']);
  assert.equal(opts.length, MEMBER_ROLES.length + 1);
  assert.equal(opts.at(-1)?.value, 'نقش قدیمی');
});

test('round 4: history is no longer written or reported, but stored history is preserved', () => {
  const w = ws();
  const created = applyEntityOp(w, admin, { kind: 'projects', method: 'create', data: { name: 'تازه', code: 'DB-1405-0099' } });
  assert.deepEqual((created.entity as { history: unknown[] }).history, [], 'پروژهٔ تازه رویداد تاریخچه نمی‌سازد');
  const updated = applyEntityOp(w, admin, { kind: 'projects', method: 'update', id: 'p1', data: { orderStatus: 'در حال اجرا' } });
  assert.equal(updated.next.projects.find((p) => p.id === 'p1')?.history.length, 1, 'تاریخچهٔ قدیمی پاک نمی‌شود');
  const r = buildReports(w, { now: '2026-11-27T12:00', stageLabel: (s) => s, memberName: (x) => x });
  assert.equal('history' in r, false);
});

test('round 4: phases are ignored by progress/health (only milestones)', () => {
  const p = ws().projects[0]!;
  const ins = projectInsight(p, { today: '2026-11-27', now: '2026-11-27T12:00' });
  assert.equal(ins.progress, 50, '۱ از ۲ مایلستون؛ فاز قدیمی شمرده نمی‌شود');
  assert.equal(ins.progressBasis, 'milestones');
  assert.equal(p.phases.length, 1, 'دادهٔ فاز در سند حذف نمی‌شود');
});
