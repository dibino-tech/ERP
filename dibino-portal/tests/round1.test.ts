import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboard, weekStartOf } from '../src/dashboard';
import { applyEntityOp, EntityError } from '../src/entity-ops';
import { stageLabel } from '../src/labels';
import { buildReports } from '../src/reports';
import type { AuthUser } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { validateWorkspace } from '../src/workspace-schema';

const NOW = '2026-11-27T12:00';
const act = (id: string, assigneeId: string, extra: Record<string, unknown> = {}) => ({
  id, title: id, origin: '', assigneeId, createdAt: '2026-11-20', deadline: '2026-12-10', completedAt: '', status: 'open', description: '', ...extra,
});

const base = () =>
  normalizeWorkspacePayload({
    customers: [{ id: 'c1', name: 'مشتری', status: 'active' }],
    members: [
      { id: 'm1', name: 'علی', username: 'ali', active: true, weeklyCapacityHours: 40, title: 'برنامه‌نویس' },
      { id: 'm2', name: 'سارا', username: 'sara', active: true, weeklyCapacityHours: 10 },
      { id: 'm3', name: 'رضا', username: 'reza', active: true },
    ],
    projects: [
      { id: 'p1', code: 'DB-1405-0001', name: 'یک', stage: 'in-progress', owner: 'm1', department: 'برنامه‌نویسی', actions: [act('a1', 'm1'), act('a2', 'm2', { deadline: '2026-11-01' }), act('a3', 'm2'), act('a4', 'm3')] },
      { id: 'p2', code: 'CTR-1405-0003', name: 'پشتیبانی', owner: 'm2', department: 'سایت' },
      { id: 'p3', code: 'DB-1405-0020', name: 'تسک داخلی', owner: 'm1' },
    ],
  });

const admin: AuthUser = { username: 'ad', displayName: 'مدیر', role: 'admin', roleLabel: '' };
const ali: AuthUser = { username: 'ali', displayName: 'علی', role: 'editor', roleLabel: '' };
const sara: AuthUser = { username: 'sara', displayName: 'سارا', role: 'editor', roleLabel: '' };
const viewer: AuthUser = { username: 'v', displayName: 'بیننده', role: 'viewer', roleLabel: '' };

test('stage: missing stage is empty (not in-progress); CTR codes default to support; explicit empty stays empty', () => {
  const ws = base();
  assert.equal(ws.projects.find((p) => p.id === 'p2')?.stage, 'support');
  assert.equal(ws.projects.find((p) => p.id === 'p3')?.stage, '');
  assert.equal(stageLabel(''), 'نامشخص');
  const explicit = normalizeWorkspacePayload({ projects: [{ id: 'x', code: 'CTR-1', name: 'x', stage: '' }] });
  assert.equal(explicit.projects[0]?.stage, '');
  const legacy = normalizeWorkspacePayload({ projects: [{ id: 'y', name: 'y', stage: 'garbage' }] });
  assert.equal(legacy.projects[0]?.stage, '');
  assert.equal(validateWorkspace(ws).ok, true, 'مرحلهٔ خالی در schema معتبر است');
});

test('backward compatible: a revision-1 document without the new fields loads and validates', () => {
  const old = {
    revision: 1,
    members: [{ id: 'کامیار', name: 'کامیار', username: 'kamyar', active: true }],
    projects: [{ id: 'p', code: 'DB-1', name: 'پ', stage: 'handover', keyDocuments: { prdUrl: '', prdStatus: 'approved', agreementUrl: 'https://x.test/a.pdf', agreementStatus: 'signed', driveFolderUrl: '' } }],
  };
  const ws = normalizeWorkspacePayload(old);
  assert.equal(ws.revision, 1);
  assert.deepEqual(ws.pulses, []);
  assert.equal(ws.members[0]?.weeklyCapacityHours, null);
  assert.equal(ws.members[0]?.title, '');
  assert.equal(ws.projects[0]?.manualHealth, '');
  assert.equal(ws.projects[0]?.orderStatus, '');
  assert.equal(ws.projects[0]?.stage, 'handover');
  assert.equal(ws.projects[0]?.keyDocuments.agreementUrl, 'https://x.test/a.pdf');
  assert.equal(validateWorkspace(ws).ok, true);
});

test('agreement accepts a URL or free text such as a filename', () => {
  const ws = normalizeWorkspacePayload({ projects: [{ id: 'p', name: 'p', keyDocuments: { agreementUrl: 'contract.pdf' } }, { id: 'q', name: 'q', keyDocuments: { agreementUrl: '  https://drive.google.com/file/d/1  ' } }] });
  assert.equal(ws.projects[0]?.keyDocuments.agreementUrl, 'contract.pdf');
  assert.equal(ws.projects[1]?.keyDocuments.agreementUrl, 'https://drive.google.com/file/d/1');
  assert.equal(validateWorkspace({ ...ws, projects: [{ ...ws.projects[0], keyDocuments: { ...ws.projects[0]!.keyDocuments, agreementUrl: 'قرارداد امضاشده.pdf' } }] }).ok, true);
});

test('dashboard: manual health overrides computed health and says so; computed is the fallback', () => {
  const ws = base();
  ws.projects[0]!.manualHealth = 'green';
  const d = buildDashboard(ws, { now: NOW });
  const p1 = d.projects.find((p) => p.id === 'p1')!;
  assert.equal(p1.healthSource, 'manual');
  assert.equal(p1.health, 'healthy');
  assert.equal(p1.computedHealth, 'at-risk', 'یک اقدام معوق → در خطر');
  const p3 = d.projects.find((p) => p.id === 'p3')!;
  assert.equal(p3.healthSource, 'computed');
  assert.equal(p3.stage, '');
  // فیلتر سلامت روی سلامت مؤثر
  assert.deepEqual(buildDashboard(ws, { now: NOW, filters: { health: 'at-risk' } }).projects.map((p) => p.id), []);
  assert.deepEqual(buildDashboard(ws, { now: NOW, filters: { stage: 'none' } }).projects.map((p) => p.id), ['p3']);
  // پروژهٔ تمام‌شده وضعیت خودش را دارد
  ws.projects[0]!.stage = 'completed';
  assert.equal(buildDashboard(ws, { now: NOW }).projects.find((p) => p.id === 'p1')?.health, 'done');
});

test('dashboard: capacity vs open actions per member, and latest pulse per project', () => {
  const ws = base();
  ws.pulses = [
    { id: 'u1', weekStart: '2026-11-14', projectId: 'p1', health: 'yellow', note: 'قدیمی', author: 'm1', createdAt: '', updatedAt: '' },
    { id: 'u2', weekStart: '2026-11-21', projectId: 'p1', health: 'red', note: 'این هفته', author: 'm1', createdAt: '', updatedAt: '' },
  ];
  const d = buildDashboard(ws, { now: NOW });
  assert.equal(d.weekStart, '2026-11-21', 'جمعه ۲۷ نوامبر → شنبه ۲۱ نوامبر');
  const sara = d.capacity.find((c) => c.memberId === 'm2')!;
  assert.equal(sara.openActions, 2);
  assert.equal(sara.overdueActions, 1);
  assert.equal(sara.loadPer10h, 2);
  assert.equal(sara.flag, 'overloaded', 'سارا ۸ برابر علی بار دارد');
  assert.equal(d.capacity.find((c) => c.memberId === 'm1')?.flag, 'ok');
  assert.equal(d.capacity.find((c) => c.memberId === 'm3')?.flag, 'no-capacity');
  const pulse = d.pulses.find((x) => x.projectId === 'p1')!;
  assert.equal(pulse.pulse?.id, 'u2');
  assert.equal(pulse.current, true);
  assert.equal(d.pulses.find((x) => x.projectId === 'p2')?.pulse, null);
  // نمای شخصی فقط ردیف خود کاربر
  const mine = buildDashboard(ws, { now: NOW, isMine: (id) => id === 'm1' });
  assert.deepEqual(mine.capacity.map((c) => c.memberId), ['m1']);
  assert.equal(weekStartOf('2026-11-21'), '2026-11-21');
  assert.equal(weekStartOf('2026-11-22'), '2026-11-21');
});

test('reports: actions per member and status, overdue, projects by stage/health/department (no history since round 4)', () => {
  const ws = base();
  ws.projects[0]!.history = [{ id: 'h1', at: '2026-11-25T10:00:00Z', title: 'ثبت', actor: 'm1', description: '', source: 'manual' }];
  const r = buildReports(ws, { now: NOW, stageLabel, memberName: (id) => ws.members.find((m) => m.id === id)?.name ?? id });
  assert.equal(r.totals.projects, 3);
  assert.equal(r.totals.actions, 4);
  // ستون‌ها از دور ۲ ناهم‌پوشان‌اند: اقدام باز معوق فقط در «معوق» شمرده می‌شود.
  const m2 = r.actionsByMember.find((m) => m.key === 'm2')!;
  assert.equal(m2.counts.open + m2.counts.overdue, 2);
  assert.equal(m2.counts.overdue, 1);
  assert.equal(r.overdue.length, 1);
  assert.equal(r.overdue[0]?.daysOverdue, 26);
  assert.deepEqual(r.byStage.map((x) => x.label), ['نامشخص', 'در حال توسعه', 'پشتیبانی']);
  assert.equal(r.byDepartment.find((x) => x.key === 'برنامه‌نویسی')?.count, 1);
  assert.equal(r.byDepartment.find((x) => x.key === 'سایت')?.count, 1);
  assert.equal('history' in r, false, 'تاریخچه از گزارش‌ها حذف شده');
  const mine = buildReports(ws, { now: NOW, isMine: (id) => id === 'm2', stageLabel, memberName: (id) => id });
  assert.equal(mine.totals.actions, 2);
});

test('entity ops: admin creates/updates/deletes a pulse; validation and 404s', () => {
  let ws = base();
  const created = applyEntityOp(ws, admin, { kind: 'pulses', method: 'create', data: { projectId: 'p1', health: 'yellow', note: 'نکته', weekStart: '2026-11-26' } }, '2026-11-27T08:00:00.000Z');
  ws = created.next;
  const pulse = created.entity as { id: string; weekStart: string; author: string };
  assert.equal(pulse.weekStart, '2026-11-21');
  assert.equal(ws.pulses.length, 1);
  ws = applyEntityOp(ws, admin, { kind: 'pulses', method: 'update', id: pulse.id, data: { health: 'red' } }).next;
  assert.equal(ws.pulses[0]?.health, 'red');
  assert.throws(() => applyEntityOp(ws, admin, { kind: 'pulses', method: 'create', data: { projectId: 'p1', health: 'blue' } }), (e: unknown) => e instanceof EntityError && e.status === 422);
  assert.throws(() => applyEntityOp(ws, admin, { kind: 'pulses', method: 'create', data: { projectId: 'nope', health: 'red' } }), (e: unknown) => e instanceof EntityError && e.status === 404);
  ws = applyEntityOp(ws, admin, { kind: 'pulses', method: 'delete', id: pulse.id }).next;
  assert.equal(ws.pulses.length, 0);
});

test('entity ops: projects, actions, members and customers with role rules', () => {
  let ws = base();
  // پروژه بدون مرحله با کد CTR → پشتیبانی
  const p = applyEntityOp(ws, admin, { kind: 'projects', method: 'create', data: { name: 'تازه', code: 'CTR-1405-0099' } });
  assert.equal((p.entity as { stage: string }).stage, 'support');
  ws = p.next;
  assert.throws(() => applyEntityOp(ws, admin, { kind: 'projects', method: 'create', data: { name: 'تکراری', code: 'CTR-1405-0099' } }), (e: unknown) => e instanceof EntityError && e.status === 409);
  ws = applyEntityOp(ws, admin, { kind: 'projects', method: 'update', id: 'p3', data: { orderStatus: 'در انتظار تسویه', manualHealth: 'red', keyDocuments: { agreementUrl: 'contract.pdf' } } }).next;
  const p3 = ws.projects.find((x) => x.id === 'p3')!;
  assert.equal(p3.orderStatus, 'در انتظار تسویه');
  assert.equal(p3.manualHealth, 'red');
  assert.equal(p3.keyDocuments.agreementUrl, 'contract.pdf');
  assert.equal(p3.stage, '', 'ویرایش بی‌ربط مرحله را عوض نمی‌کند');

  // اقدام: ساخت با عنوان الزامی
  assert.throws(() => applyEntityOp(ws, admin, { kind: 'actions', method: 'create', projectId: 'p1', data: { title: '' } }), (e: unknown) => e instanceof EntityError && e.status === 422);
  const a = applyEntityOp(ws, admin, { kind: 'actions', method: 'create', projectId: 'p1', data: { title: 'اقدام تازه', assigneeId: 'm3' } });
  ws = a.next;
  assert.equal(ws.projects.find((x) => x.id === 'p1')?.actions.length, 5);

  // بیننده نمی‌نویسد
  assert.throws(() => applyEntityOp(ws, viewer, { kind: 'pulses', method: 'create', data: { projectId: 'p1', health: 'red' } }), (e: unknown) => e instanceof EntityError && e.status === 403);

  // سارا در p1 فقط اقدام‌های خودش را دارد (partial)
  assert.throws(() => applyEntityOp(ws, sara, { kind: 'projects', method: 'update', id: 'p1', data: { name: 'هک' } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  assert.throws(() => applyEntityOp(ws, sara, { kind: 'actions', method: 'create', projectId: 'p1', data: { title: 'برای دیگری', assigneeId: 'm1' } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  ws = applyEntityOp(ws, sara, { kind: 'actions', method: 'update', projectId: 'p1', id: 'a2', data: { status: 'done' } }).next;
  assert.equal(ws.projects.find((x) => x.id === 'p1')?.actions.find((x) => x.id === 'a2')?.status, 'done');
  assert.throws(() => applyEntityOp(ws, sara, { kind: 'actions', method: 'update', projectId: 'p1', id: 'a1', data: { status: 'done' } }), (e: unknown) => e instanceof EntityError && e.status === 404, 'اقدام دیگران دیده نمی‌شود');
  assert.throws(() => applyEntityOp(ws, sara, { kind: 'pulses', method: 'create', data: { projectId: 'p1', health: 'red' } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  // سارا مالک p2 است: پالس مجاز
  ws = applyEntityOp(ws, sara, { kind: 'pulses', method: 'create', data: { projectId: 'p2', health: 'green' } }).next;
  assert.equal(ws.pulses.at(-1)?.author, 'm2');

  // اعضا: کاربر عادی فقط ظرفیت/تماس خودش
  ws = applyEntityOp(ws, sara, { kind: 'members', method: 'update', id: 'm2', data: { weeklyCapacityHours: 20, email: 's@x.test' } }).next;
  assert.equal(ws.members.find((m) => m.id === 'm2')?.weeklyCapacityHours, 20);
  assert.throws(() => applyEntityOp(ws, sara, { kind: 'members', method: 'update', id: 'm2', data: { name: 'تغییر نام' } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  assert.throws(() => applyEntityOp(ws, sara, { kind: 'members', method: 'update', id: 'm1', data: { weeklyCapacityHours: 1 } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  assert.throws(() => applyEntityOp(ws, sara, { kind: 'members', method: 'create', data: { name: 'تازه' } }), (e: unknown) => e instanceof EntityError && e.status === 403);
  assert.throws(() => applyEntityOp(ws, admin, { kind: 'members', method: 'update', id: 'm1', data: { weeklyCapacityHours: 500 } }), (e: unknown) => e instanceof EntityError && e.status === 422);
  ws = applyEntityOp(ws, admin, { kind: 'members', method: 'update', id: 'm1', data: { title: 'سرپرست', weeklyCapacityHours: 36 } }).next;
  assert.equal(ws.members.find((m) => m.id === 'm1')?.title, 'سرپرست');

  // مشتری: حذف فقط مدیر و فقط بدون پروژه
  assert.throws(() => applyEntityOp(ws, ali, { kind: 'customers', method: 'delete', id: 'c1' }), (e: unknown) => e instanceof EntityError && e.status === 403);
  ws = applyEntityOp(ws, admin, { kind: 'projects', method: 'update', id: 'p1', data: { customerId: 'c1' } }).next;
  assert.throws(() => applyEntityOp(ws, admin, { kind: 'customers', method: 'delete', id: 'c1' }), (e: unknown) => e instanceof EntityError && e.status === 409);
  const c = applyEntityOp(ws, ali, { kind: 'customers', method: 'create', data: { name: 'مشتری ۲' } });
  ws = applyEntityOp(c.next, admin, { kind: 'customers', method: 'delete', id: (c.entity as { id: string }).id }).next;
  assert.equal(ws.customers.length, 1);

  // حذف پروژه فقط مدیر و پالس‌هایش هم می‌رود
  assert.throws(() => applyEntityOp(ws, sara, { kind: 'projects', method: 'delete', id: 'p2' }), (e: unknown) => e instanceof EntityError && e.status === 403);
  ws = applyEntityOp(ws, admin, { kind: 'projects', method: 'delete', id: 'p2' }).next;
  assert.equal(ws.pulses.some((x) => x.projectId === 'p2'), false);
});
