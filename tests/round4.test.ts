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
      { id: 'm-ad', name: 'مدیر', username: 'ad', active: true, accessLevel: 'viewer' },
      { id: 'm-ali', name: 'علی', username: 'ali', active: true, email: 'ali@x.test', weeklyCapacityHours: 30, phone: '0912', title: 'برنامه‌نویس' },
      { id: 'm-vio', name: 'ویو', username: 'vio', active: true, accessLevel: 'editor' },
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

test('round 4: member accessLevel is normalized, optional and validated', () => {
  const w = ws();
  assert.equal(w.members.find((m) => m.id === 'm-ali')?.accessLevel, '', 'دادهٔ قدیمی بدون فیلد → خالی');
  assert.equal(w.members.find((m) => m.id === 'm-vio')?.accessLevel, 'editor');
  const bad = normalizeWorkspacePayload({ members: [{ id: 'x', name: 'x', username: '', active: true, accessLevel: 'root' }] });
  assert.equal(bad.members[0]?.accessLevel, '');
  assert.equal(validateWorkspace(w).ok, true);
  assert.equal(validateWorkspace({ ...w, members: [{ ...w.members[0]!, accessLevel: 'root' as never }] }).ok, false);
});

test('round 4: effectiveUser applies member access level; env admins are never demoted', () => {
  const w = ws();
  assert.equal(effectiveUser(admin, w.members).role, 'admin', 'مدیر env با سطح «فقط مشاهده» در فرم هم مدیر می‌ماند');
  assert.equal(effectiveUser(ali, w.members).role, 'editor', 'سطح خالی → نقش حساب ورود');
  const vioEff = effectiveUser(vio, w.members);
  assert.equal(vioEff.role, 'editor');
  assert.equal(vioEff.roleLabel, 'ویرایشگر');
  const demoted = normalizeWorkspacePayload({ members: [{ id: 'm-ali', name: 'علی', username: 'ali', active: true, accessLevel: 'viewer' }] });
  assert.equal(effectiveUser(ali, demoted.members).role, 'viewer');
  assert.equal(effectiveUser({ ...ali, username: 'nobody', displayName: 'ناشناس' }, w.members).role, 'editor', 'بدون عضو متناظر');
});

test('round 4: non-admin may only change own email/phone/capacity via the members API', () => {
  const w = ws();
  assert.throws(() => applyEntityOp(w, ali, { kind: 'members', method: 'update', id: 'm-vio', data: { accessLevel: 'admin' } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  assert.throws(() => applyEntityOp(w, ali, { kind: 'members', method: 'update', id: 'm-ali', data: { email: 'new@x.test', accessLevel: 'admin' } }), (e: unknown) => e instanceof EntityError && e.status === 403, 'سطح دسترسی خودش را بالا نمی‌برد');
  assert.throws(() => applyEntityOp(w, ali, { kind: 'members', method: 'update', id: 'm-ali', data: { title: 'مدیر' } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  const { next } = applyEntityOp(w, ali, { kind: 'members', method: 'update', id: 'm-ali', data: { email: 'new@x.test', name: 'علی' } });
  const me = next.members.find((m) => m.id === 'm-ali')!;
  assert.equal(me.email, 'new@x.test');
  assert.equal(me.accessLevel, '');
  assert.equal(me.title, 'برنامه‌نویس');
  // ادغام PUT غیرمدیر: تغییر سطح دسترسی خودش رد می‌شود
  const incoming = structuredClone(w);
  incoming.members.find((m) => m.id === 'm-ali')!.accessLevel = 'admin';
  assert.throws(() => mergeScopedWrite(w, incoming, ali), AccessError);
  // مدیر می‌تواند
  const byAdmin = applyEntityOp(w, admin, { kind: 'members', method: 'update', id: 'm-ali', data: { accessLevel: 'viewer' } });
  assert.equal(byAdmin.next.members.find((m) => m.id === 'm-ali')?.accessLevel, 'viewer');
});

test('round 4: member form keeps hidden fields intact (capacity, phone, username)', () => {
  const w = ws();
  const { next } = applyEntityOp(w, admin, { kind: 'members', method: 'update', id: 'm-ali', data: { title: 'مدیر پروژه' } });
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
