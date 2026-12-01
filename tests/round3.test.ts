import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboard } from '../src/dashboard';
import { tarazLabel } from '../src/labels';
import { normalizeWorkspacePayload } from '../src/workspace-config';

const action = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: id, origin: '', assigneeId: 'kamyar', createdAt: '2026-11-20', deadline: '2026-12-20', completedAt: '', status: 'open', description: '', ...extra,
});

test('round 3: alertProjects counts distinct projects, not alert items', () => {
  const ws = normalizeWorkspacePayload({
    members: [{ id: 'kamyar', name: 'کامیار', active: true }],
    projects: [
      // چند هشدار در یک پروژه: بدون PRD، بدون قرارداد، دو اقدام بدون ددلاین
      { id: 'a', code: 'DB-1405-0001', name: 'الف', stage: 'in-progress', owner: 'kamyar', actions: [action('a1', { deadline: '' }), action('a2', { deadline: '' })] },
      // بدون هشدار: PRD تأییدشده، قرارداد امضاشده، اقدام کامل
      {
        id: 'b', code: 'DB-1405-0002', name: 'ب', stage: 'in-progress', owner: 'kamyar', actions: [action('b1')],
        keyDocuments: { prdUrl: 'https://x.test/prd', prdStatus: 'approved', agreementUrl: 'https://x.test/a', agreementStatus: 'signed' },
      },
    ],
  });
  const d = buildDashboard(ws, { now: '2026-11-27T12:00' });
  const items = d.alerts.incompleteActions.length + d.alerts.projectsMissingPrd.length + d.alerts.projectsWithoutAgreement.length;
  assert.ok(items >= 3, 'چند مورد هشدار');
  assert.equal(d.kpis.alertProjects, 1, 'ولی فقط یک پروژه');
});

test('round 3: Taraz label is uniform', () => {
  assert.equal(tarazLabel('در انتظار تسویه'), 'تراز: در انتظار تسویه');
  assert.equal(tarazLabel(''), 'تراز: ثبت نشده');
  assert.equal(tarazLabel(undefined), 'تراز: ثبت نشده');
  assert.equal(tarazLabel('   '), 'تراز: ثبت نشده');
});

test('round 5: alert count shows only projects with overdue work, not data-missing-only alerts', () => {
  const ws = normalizeWorkspacePayload({
    members: [{ id: 'kamyar', name: 'کامیار', active: true }],
    projects: [
      // فقط هشدار «ثبت نشده»: بدون PRD/قرارداد و اقدام بی‌ددلاین
      { id: 'a', code: 'DB-1405-0001', name: 'الف', stage: 'in-progress', owner: 'kamyar', actions: [action('a1', { deadline: '' })] },
      // اقدام معوق
      { id: 'b', code: 'DB-1405-0002', name: 'ب', stage: 'in-progress', owner: 'kamyar', actions: [action('b1', { deadline: '2026-11-01' })] },
      // جلسهٔ گذشته بدون ثبت وضعیت
      { id: 'c', code: 'DB-1405-0003', name: 'پ', stage: 'in-progress', owner: 'kamyar', meetings: [{ id: 'm1', title: 'جلسه', startsAt: '2026-11-20T10:00', status: 'scheduled' }] },
    ],
  });
  const d = buildDashboard(ws, { now: '2026-11-27T12:00' });
  assert.equal(d.kpis.alertProjects, 3);
  assert.equal(d.kpis.actionableAlertProjects, 2);
});
