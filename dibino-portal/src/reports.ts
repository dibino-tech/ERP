/**
 * گزارش‌های صفحهٔ «گزارش‌ها». ورودی نسخهٔ scope‌شدهٔ کاربر است؛
 * در نمای شخصی (isMine) فقط اقدام‌های خود کاربر شمرده می‌شود.
 */
import { computeHealth, effectiveHealth, HEALTH_LABELS, nowTehran } from './dashboard';
import type { ProjectHealth } from './dashboard';
import type { ActionStatus, ProjectStage } from './project-domain';
import type { PortalProject, WorkspacePayload } from './types';

export interface MemberActionRow {
  key: string;
  name: string;
  counts: Record<ActionStatus, number>;
  overdue: number;
  total: number;
}

export interface OverdueRow {
  projectId: string;
  projectName: string;
  actionId: string;
  title: string;
  assignee: string;
  deadline: string;
  daysOverdue: number;
}

export interface CountRow {
  key: string;
  label: string;
  count: number;
}

export interface HistoryRow {
  projectId: string;
  projectName: string;
  id: string;
  at: string;
  title: string;
  actor: string;
  description: string;
}

export interface Reports {
  today: string;
  actionsByMember: MemberActionRow[];
  overdue: OverdueRow[];
  byStage: CountRow[];
  byHealth: CountRow[];
  byDepartment: CountRow[];
  history: HistoryRow[];
  totals: { projects: number; actions: number; openActions: number; overdue: number };
}

const isOpen = (s: ActionStatus) => s === 'open' || s === 'in-progress';
const DAY = 86_400_000;

function countBy<T>(items: T[], key: (x: T) => string, label: (k: string) => string, order?: string[]): CountRow[] {
  const map = new Map<string, number>();
  for (const it of items) map.set(key(it), (map.get(key(it)) ?? 0) + 1);
  const rows = [...map.entries()].map(([k, count]) => ({ key: k, label: label(k), count }));
  if (order) return rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return rows.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fa'));
}

export function buildReports(
  workspace: WorkspacePayload,
  options: { now?: string; isMine?: (assigneeId: string) => boolean; stageLabel: (s: ProjectStage | '') => string; memberName: (id: string) => string },
): Reports {
  const now = options.now ?? nowTehran();
  const today = now.slice(0, 10);
  const isMine = options.isMine;
  const active = workspace.projects.filter((p) => p.recordStatus === 'active');
  const actions = active.flatMap((p) => p.actions.filter((a) => !isMine || isMine(a.assigneeId)).map((a) => ({ ...a, project: p })));

  const byMember = new Map<string, MemberActionRow>();
  for (const a of actions) {
    const key = a.assigneeId || '';
    const row = byMember.get(key) ?? { key, name: key ? options.memberName(key) : 'بدون مسئول', counts: { open: 0, 'in-progress': 0, done: 0, cancelled: 0 }, overdue: 0, total: 0 };
    row.counts[a.status] += 1;
    row.total += 1;
    if (isOpen(a.status) && a.deadline && a.deadline.slice(0, 10) < today) row.overdue += 1;
    byMember.set(key, row);
  }

  const overdue: OverdueRow[] = actions
    .filter((a) => isOpen(a.status) && a.deadline && a.deadline.slice(0, 10) < today)
    .map((a) => ({
      projectId: a.project.id,
      projectName: a.project.name,
      actionId: a.id,
      title: a.title,
      assignee: a.assigneeId ? options.memberName(a.assigneeId) : 'بدون مسئول',
      deadline: a.deadline,
      daysOverdue: Math.max(1, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${a.deadline.slice(0, 10)}T00:00:00Z`)) / DAY)),
    }))
    .sort((a, b) => b.daysOverdue - a.daysOverdue);

  const healthOf = (p: PortalProject): ProjectHealth => effectiveHealth(p, computeHealth(p, today, now, isMine).health).health;
  const stageOrder = ['', 'prd', 'pricing', 'order', 'in-progress', 'handover', 'support', 'awaiting-payment', 'paused', 'completed'];

  const history: HistoryRow[] = active
    .flatMap((p) => p.history.map((h) => ({ projectId: p.id, projectName: p.name, id: h.id, at: h.at, title: h.title, actor: h.actor, description: h.description })))
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''))
    .slice(0, 200);

  return {
    today,
    actionsByMember: [...byMember.values()].sort((a, b) => b.total - a.total),
    overdue,
    byStage: countBy(active, (p) => p.stage, (k) => options.stageLabel(k as ProjectStage | ''), stageOrder),
    byHealth: countBy(active, healthOf, (k) => HEALTH_LABELS[k as ProjectHealth], ['critical', 'at-risk', 'healthy', 'paused', 'done']),
    byDepartment: countBy(active, (p) => p.department || p.team || 'بدون بخش', (k) => k),
    history,
    totals: {
      projects: active.length,
      actions: actions.length,
      openActions: actions.filter((a) => isOpen(a.status)).length,
      overdue: overdue.length,
    },
  };
}
