import test from 'node:test';
import assert from 'node:assert/strict';
import { agreementState, buildDashboard, needsPrd, prdState, projectInsight } from '../src/dashboard';
import { stageLabel } from '../src/labels';
import { applyMilestoneGrid, toGridRow } from '../src/milestone-grid';
import { buildReports, isAdministrativeEvent } from '../src/reports';
import { needsAttention, normalizeWorkspacePayload } from '../src/workspace-config';

const NOW = '2026-11-27T12:00';
const TODAY = '2026-11-27';
const action = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: id, origin: '', assigneeId: 'kamyar', createdAt: '2026-11-20', deadline: '', completedAt: '', status: 'open', description: '', ...extra,
});

const ws = () =>
  normalizeWorkspacePayload({
    customers: [{ id: 'c1', name: 'چای ادیب', status: 'active' }],
    members: [
      { id: 'kamyar', name: 'کامیار', username: 'kamyar', active: true },
      { id: 'soroush', name: 'سروش', active: true },
    ],
    projects: [
      {
        // پشتیبانی با ۲ اقدام معوق و بدون سلامت دستی (مثل «پشتیبانی چای ادیب»)
        id: 'support', code: 'CTR-1405-0001', name: 'پشتیبانی', customerId: 'c1', stage: 'support', department: 'برنامه‌نویسی', owner: '', technicalManager: 'kamyar',
        actions: [action('s1', { deadline: '2026-11-26' }), action('s2', { deadline: '2026-11-23', status: 'in-progress' }), action('s3', { status: 'done' })],
        keyDocuments: { prdStatus: 'undefined', agreementStatus: 'none', agreementUrl: '' },
      },
      {
        id: 'draft-prd', code: 'DB-1405-0015-F', name: 'پنل مدیریت', stage: 'in-progress', department: 'برنامه‌نویسی', owner: 'kamyar', technicalManager: 'soroush', manualHealth: 'yellow',
        ratings: { urgency: 5, value: 3, risk: 4, dependency: 3 },
        keyDocuments: { prdUrl: 'https://docs.google.com/document/d/x', prdStatus: 'drafting', agreementUrl: 'contract.pdf', agreementStatus: 'none' },
        actions: [action('d1', { deadline: '2026-12-10' }), action('d2', { status: 'done' })],
        history: [
          { id: 'h1', at: '2026-11-18', title: 'یکدست‌سازی کد پروژه', actor: 'مدیر', source: 'manual' },
          { id: 'h2', at: '2026-11-16', title: 'لینک PRD نسخهٔ نهایی ثبت شد', actor: 'طراح', source: 'manual' },
          { id: 'h3', at: '2026-11-25', title: 'اقدام‌ها به‌روزرسانی شد', actor: 'کامیار', source: 'system' },
          { id: 'h4', at: '2026-11-26', title: 'پروژه ساخته شد', actor: '', source: 'system' },
        ],
      },
      {
        id: 'steps', code: 'DB-1405-0002', name: 'با مایلستون', stage: 'in-progress', department: 'سایت', owner: 'kamyar',
        phases: [{ id: 'ph1', title: 'طراحی', status: 'completed', order: 0 }],
        milestoneDetails: [
          { id: 'm1', title: 'تحویل ۱', customerDeadline: '2026-12-05', status: 'delivered', order: 0 },
          { id: 'm2', title: 'تحویل ۲', customerDeadline: '2026-12-20', status: 'planned', order: 1 },
          { id: 'm3', title: 'تحویل ۳', customerDeadline: '2026-12-12', status: 'in-progress', order: 2 },
        ],
        keyDocuments: { prdStatus: 'approved', agreementStatus: 'signed' },
      },
      { id: 'empty', code: 'DB-1405-0020', name: 'بدون مبنا', stage: '', department: 'برنامه‌نویسی', owner: 'kamyar' },
    ],
  });

test('reports: status columns are mutually exclusive and reconcile with the KPI cards', () => {
  const r = buildReports(ws(), { now: NOW, stageLabel, memberName: (id) => id });
  const k = r.actionsByMember.find((m) => m.key === 'kamyar')!;
  assert.deepEqual(k.counts, { open: 1, overdue: 2, 'in-progress': 0, done: 2, cancelled: 0 }, 'اقدام در حال انجامِ معوق فقط در «معوق»');
  const sum = Object.values(r.bucketTotals).reduce((a, b) => a + b, 0);
  assert.equal(sum, r.totals.actions);
  assert.equal(r.bucketTotals.open + r.bucketTotals['in-progress'] + r.bucketTotals.overdue, r.totals.openActions, 'باز + در حال انجام + معوق = کارت «اقدام باز»');
  assert.equal(r.bucketTotals.overdue, r.totals.overdue);
  for (const m of r.actionsByMember) assert.equal(Object.values(m.counts).reduce((a, b) => a + b, 0), m.total);
});

test('reports: project and date filters, zero departments, administrative history hidden by flag', () => {
  const all = buildReports(ws(), { now: NOW, stageLabel, memberName: (id) => id });
  assert.equal(all.byDepartment.find((d) => d.key === 'سئو')?.count, 0, 'دستهٔ رسمی بدون پروژه با صفر');
  const flags = Object.fromEntries(all.history.map((h) => [h.id, h.administrative]));
  assert.deepEqual(flags, { h1: true, h2: false, h3: true, h4: false });

  const one = buildReports(ws(), { now: NOW, stageLabel, memberName: (id) => id, filters: { projectId: 'support' } });
  assert.equal(one.totals.projects, 1);
  assert.equal(one.totals.actions, 3);
  assert.equal(one.history.length, 0);

  const ranged = buildReports(ws(), { now: NOW, stageLabel, memberName: (id) => id, filters: { from: '2026-11-17', to: '2026-11-25' } });
  assert.deepEqual(ranged.history.map((h) => h.id).sort(), ['h1', 'h3']);
  assert.equal(ranged.totals.actions, 5, 'همهٔ اقدام‌ها ۲۰ آبان ساخته شده‌اند');
  const outside = buildReports(ws(), { now: NOW, stageLabel, memberName: (id) => id, filters: { from: '2026-11-21' } });
  assert.equal(outside.totals.actions, 0);
});

test('isAdministrativeEvent: cleanup and generic auto-updates hidden, real events kept', () => {
  assert.equal(isAdministrativeEvent({ title: 'یکدست‌سازی کد پروژه', source: 'manual' }), true);
  assert.equal(isAdministrativeEvent({ title: 'نام پروژه یکدست شد', source: 'manual' }), true);
  assert.equal(isAdministrativeEvent({ title: 'مشخصات پروژه به‌روزرسانی شد', source: 'system' }), true);
  assert.equal(isAdministrativeEvent({ title: 'مایلستون «تحویل طراحی» تحویل شد', source: 'system' }), false);
  assert.equal(isAdministrativeEvent({ title: 'پروژه ساخته شد', source: 'system' }), false);
  assert.equal(isAdministrativeEvent({ title: 'PRD نسخه v0.1 ثبت شد', source: 'manual' }), false);
});

test('projectInsight: attention, progress basis, next item; needsAttention uses the same logic', () => {
  const w = ws();
  const by = (id: string) => w.projects.find((p) => p.id === id)!;
  const sup = projectInsight(by('support'), { now: NOW });
  assert.equal(sup.overdueActions, 2);
  assert.equal(sup.openActions, 2);
  assert.equal(sup.attention, true);
  assert.equal(needsAttention(by('support'), TODAY), true, 'تب «نیازمند توجه» هم همین را می‌شمارد');
  assert.equal(sup.progress, 33, 'بدون مایلستون/فاز: ۱ انجام‌شده از ۳ اقدام');
  assert.equal(sup.progressBasis, 'actions');

  const draft = projectInsight(by('draft-prd'), { now: NOW });
  assert.equal(draft.health, 'at-risk', 'سلامت دستی زرد');
  assert.equal(draft.attention, true);

  const steps = projectInsight(by('steps'), { now: NOW });
  assert.equal(steps.progress, 50, '۱ مایلستون تحویل‌شده + ۱ فاز تکمیل‌شده از ۴');
  assert.equal(steps.progressBasis, 'milestones');
  assert.deepEqual(steps.next, { kind: 'milestone', title: 'تحویل ۳', date: '2026-12-12', overdue: false });
  assert.equal(steps.attention, false);

  const empty = projectInsight(by('empty'), { now: NOW });
  assert.equal(empty.progress, null, 'مبنا نیست → «—»');
  assert.equal(empty.next, null);
  assert.equal(needsAttention(by('empty'), TODAY), false);
});

test('dashboard: PRD split, agreement states, owner vs technical-manager facets, overdue list', () => {
  const w = ws();
  assert.equal(prdState(w.projects[1]!.keyDocuments), 'unapproved');
  assert.equal(prdState(w.projects[3]!.keyDocuments), 'missing');
  assert.equal(agreementState(w.projects[1]!.keyDocuments), 'registered', 'لینک/فایل دارد ولی وضعیت none');
  assert.equal(agreementState(w.projects[0]!.keyDocuments), 'none');
  assert.equal(needsPrd(w.projects[0]!), false, 'قرارداد پشتیبانی (CTR) PRD لازم ندارد');

  const d = buildDashboard(w, { now: NOW });
  assert.deepEqual(d.alerts.projectsMissingPrd.map((p) => p.id), ['empty']);
  assert.deepEqual(d.alerts.projectsUnapprovedPrd.map((p) => p.id), ['draft-prd']);
  assert.equal(d.kpis.prdMissing, 1);
  assert.equal(d.kpis.prdUnapproved, 1);
  assert.deepEqual(d.kpis.agreements, { signed: 1, sent: 0, registered: 1, none: 2 });
  assert.deepEqual(d.facets.owners, ['kamyar'], 'سروش فقط مدیر فنی است');
  assert.deepEqual(d.facets.technicalManagers.sort(), ['kamyar', 'soroush'].sort());
  assert.equal(d.kpis.attentionProjects, 2);
  assert.deepEqual(d.alerts.overdueActions.map((a) => [a.id, a.daysOverdue]), [['s2', 4], ['s1', 1]]);

  const tm = buildDashboard(w, { now: NOW, filters: { technicalManager: 'soroush' } });
  assert.deepEqual(tm.projects.map((p) => p.id), ['draft-prd']);
  const own = buildDashboard(w, { now: NOW, filters: { owner: 'soroush' } });
  assert.equal(own.projects.length, 0);
  const row = d.projects.find((p) => p.id === 'support')!;
  assert.equal(row.overdueActions, 2);
  assert.equal(row.attention, true);
});

test('milestone grid: add, edit, move between projects and delete only within the shown rows', () => {
  const w = ws();
  const steps = w.projects.find((p) => p.id === 'steps')!;
  const shown = new Set(['m2', 'm3']);
  const rows = [
    { ...toGridRow('steps', steps.milestoneDetails.find((m) => m.id === 'm2')!), title: 'تحویل دوم' },
    // m3 حذف شده؛ m1 بیرون از فیلتر است و نباید دست بخورد
    { id: 'new', projectId: 'draft-prd', title: 'نسخهٔ آزمایشی', output: '', customerDeadline: '2026-12-30', developerDeadline: '', actualDeliveryDate: '', status: 'planned' as const },
  ];
  const editable = new Set(w.projects.map((p) => p.id));
  const changed = applyMilestoneGrid(w, shown, rows, editable, '2026-11-27T09:00:00.000Z');
  assert.deepEqual([...changed].sort(), ['draft-prd', 'steps']);
  assert.deepEqual(steps.milestoneDetails.map((m) => [m.id, m.title]), [['m1', 'تحویل ۱'], ['m2', 'تحویل دوم']]);
  const moved = w.projects.find((p) => p.id === 'draft-prd')!.milestoneDetails;
  assert.equal(moved.length, 1);
  assert.equal(moved[0]?.createdAt, '2026-11-27T09:00:00.000Z');

  // انتقال m2 به پروژهٔ دیگر
  const again = applyMilestoneGrid(w, new Set(['m2']), [{ ...toGridRow('steps', steps.milestoneDetails[1]!), projectId: 'empty' }], editable, '2026-11-27T10:00:00.000Z');
  assert.deepEqual([...again].sort(), ['empty', 'steps']);
  assert.deepEqual(steps.milestoneDetails.map((m) => m.id), ['m1']);
  assert.equal(w.projects.find((p) => p.id === 'empty')!.milestoneDetails[0]?.title, 'تحویل دوم');

  // پروژهٔ غیرقابل ویرایش دست نمی‌خورد
  const none = applyMilestoneGrid(w, new Set(['m1']), [], new Set(), '2026-11-27T11:00:00.000Z');
  assert.equal(none.size, 0);
  assert.equal(steps.milestoneDetails.length, 1);
});
