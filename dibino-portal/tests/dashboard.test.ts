import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboard, computeHealth, jalaliTodayLabel, projectKindOf } from '../src/dashboard';
import { normalizeWorkspacePayload } from '../src/workspace-config';

const NOW = '2026-11-27T12:00';
const action = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: id, origin: 'جلسه', assigneeId: 'm1', createdAt: '2026-11-20', deadline: '2026-12-10', completedAt: '', status: 'open', description: '', ...extra,
});

const ws = normalizeWorkspacePayload({
  customers: [{ id: 'c1', name: 'مشتری یک', status: 'active' }],
  members: [{ id: 'm1', name: 'علی', username: 'ali', active: true }],
  projects: [
    {
      id: 'late', code: 'DB-1405-0001', name: 'دیرکرد', customerId: 'c1', stage: 'in-progress',
      ratings: { urgency: 5, value: 5, risk: 4, dependency: 4 },
      milestoneDetails: [{ id: 'ms1', title: 'فاز ۱', customerDeadline: '2026-11-01', status: 'in-progress' }],
      actions: [action('x1', { deadline: '2026-11-10' }), action('x2', { assigneeId: '', deadline: '' })],
      meetings: [
        { id: 'mt1', title: 'گذشته', startsAt: '2026-11-26T10:00', status: 'scheduled' },
        { id: 'mt2', title: 'آینده', startsAt: '2026-11-29T10:00', status: 'scheduled' },
        { id: 'mt3', title: 'بدون صورت‌جلسه', startsAt: '2026-11-20T10:00', status: 'held', outcome: 'خوب' },
      ],
      keyDocuments: { prdStatus: 'approved', agreementStatus: 'signed' },
    },
    { id: 'ok', code: 'CTR-1405-0002', name: 'سالم', stage: 'in-progress', ratings: { urgency: 1, value: 2, risk: 1, dependency: 1 }, keyDocuments: { prdStatus: 'approved', agreementStatus: 'sent' } },
    { id: 'paused', code: 'PRJ-1', name: 'متوقف', stage: 'paused' },
    { id: 'arch', name: 'بایگانی', stage: 'in-progress', recordStatus: 'archived' },
  ],
});

test('dashboard: KPIs, priority order, alerts and health', () => {
  const d = buildDashboard(ws, { now: NOW });
  assert.deepEqual(d.projects.map((p) => p.id), ['late', 'ok', 'paused']);
  assert.equal(d.kpis.openActions, 2);
  assert.equal(d.kpis.overdueActions, 1);
  assert.equal(d.kpis.upcomingMeetings, 1);
  assert.equal(d.alerts.awaitingMeetings.length, 1, 'جلسهٔ گذشتهٔ scheduled = بدون ثبت وضعیت');
  assert.equal(d.kpis.meetingsWithoutOutcome, 2, 'بدون وضعیت + برگزارشده بدون نتیجه');
  assert.equal(d.kpis.overdueMilestones, 1);
  assert.deepEqual(d.kpis.agreements, { signed: 1, sent: 1, registered: 0, none: 0 });
  assert.equal(d.alerts.openActions[0]?.id, 'x1', 'معوق‌ها اول');
  assert.deepEqual(d.alerts.incompleteActions.map((a) => a.id), ['x2']);
  assert.deepEqual(d.alerts.heldWithoutOutcome.map((m) => m.id), ['mt3']);
  assert.equal(d.projects[0]?.health, 'critical');
  assert.equal(d.projects[1]?.health, 'healthy');
  assert.equal(d.projects[2]?.health, 'paused');
  assert.equal(d.projects[0]?.kind, 'development');
  assert.equal(d.projects[1]?.kind, 'support');
  assert.equal(d.projects[2]?.kind, null);
  assert.equal(d.recentActions.length, 2);
});

test('dashboard: filters and personal view', () => {
  assert.deepEqual(buildDashboard(ws, { now: NOW, filters: { kind: 'support' } }).projects.map((p) => p.id), ['ok']);
  assert.deepEqual(buildDashboard(ws, { now: NOW, filters: { health: 'critical' } }).projects.map((p) => p.id), ['late']);
  const mine = buildDashboard(ws, { now: NOW, isMine: (id) => id === 'm1' });
  assert.equal(mine.kpis.openActions, 1);
});

test('dashboard helpers', () => {
  assert.equal(projectKindOf('db-1405-1'), 'development');
  assert.equal(projectKindOf('SEO-1'), null);
  assert.match(jalaliTodayLabel('2026-11-27'), /آذر ۱۴۰۵$/);
  const p = ws.projects.find((x) => x.id === 'ok');
  assert.ok(p);
  assert.equal(computeHealth(p, '2026-11-27', NOW).health, 'healthy');
});
