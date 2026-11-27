/**
 * گزارش‌های صفحهٔ «گزارش‌ها». ورودی نسخهٔ scope‌شدهٔ کاربر است؛
 * در نمای شخصی (isMine) فقط اقدام‌های خود کاربر شمرده می‌شود.
 */
import { computeHealth, effectiveHealth, HEALTH_LABELS, nowTehran } from './dashboard';
import type { ProjectHealth } from './dashboard';
import { DEPARTMENTS } from './labels';
import type { ActionStatus, ProjectHistoryEvent, ProjectStage } from './project-domain';
import type { PortalProject, WorkspacePayload } from './types';

/**
 * ستون‌های وضعیت ناهم‌پوشان‌اند: هر اقدام دقیقاً در یکی می‌افتد.
 * «معوق» = باز یا در حال انجام با ددلاین گذشته؛ «باز» و «در حال انجام» فقط موارد در موعد.
 */
export type ActionBucket = 'open' | 'overdue' | 'in-progress' | 'done' | 'cancelled';
export const ACTION_BUCKETS: ActionBucket[] = ['open', 'overdue', 'in-progress', 'done', 'cancelled'];
export const ACTION_BUCKET_LABELS: Record<ActionBucket, string> = {
  open: 'باز (در موعد)',
  overdue: 'معوق',
  'in-progress': 'در حال انجام (در موعد)',
  done: 'انجام‌شده',
  cancelled: 'لغوشده',
};

export interface MemberActionRow {
  key: string;
  name: string;
  counts: Record<ActionBucket, number>;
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
  source: ProjectHistoryEvent['source'];
  /** رویداد سیستمی/اداری (مثل یکدست‌سازی کد) که به‌طور پیش‌فرض پنهان است. */
  administrative: boolean;
}

export interface ReportFilters {
  projectId?: string;
  /** بازهٔ تاریخ (YYYY-MM-DD، شامل دو سر) بر اساس تاریخ ایجاد اقدام و تاریخ رویداد. */
  from?: string;
  to?: string;
}

export interface Reports {
  today: string;
  actionsByMember: MemberActionRow[];
  overdue: OverdueRow[];
  byStage: CountRow[];
  byHealth: CountRow[];
  byDepartment: CountRow[];
  history: HistoryRow[];
  /** جمع ستون‌ها؛ برابر با کارت‌های KPI. */
  bucketTotals: Record<ActionBucket, number>;
  totals: {
    projects: number;
    actions: number;
    /** باز + در حال انجام (شامل معوق‌ها). */
    openActions: number;
    overdue: number;
    /** اقدام‌های بدون تاریخ ایجاد که با فیلتر بازه کنار گذاشته شدند. */
    undatedExcluded: number;
  };
}

/** عنوان‌هایی که رویداد اداری/پاک‌سازی داده‌اند، نه اتفاق کاری پروژه. */
const ADMIN_TITLE_RE = /یکدست|یکسان[‌ ]?سازی|اصلاح کد|تغییر کد|مهاجرت|همگام[‌ ]?سازی|درون[‌ ]?ریزی|import|migrat/i;
/** ثبت خودکار و کلی «… به‌روزرسانی شد» (هر ذخیرهٔ جدول) خبری ندارد؛ رویداد سیستمی مشخص مثل «پروژه ساخته شد» می‌ماند. */
const GENERIC_SYSTEM_RE = /به[‌ ]?روز[‌ ]?رسانی شد$/;

/** رویداد اداری/سیستمی که در تاریخچهٔ گزارش‌ها به‌طور پیش‌فرض پنهان می‌شود. */
export function isAdministrativeEvent(h: Pick<ProjectHistoryEvent, 'title' | 'source'>): boolean {
  const title = h.title.trim();
  if (ADMIN_TITLE_RE.test(title)) return true;
  return h.source === 'system' && GENERIC_SYSTEM_RE.test(title);
}

const inRange = (date: string, from?: string, to?: string): boolean => {
  const d = (date || '').slice(0, 10);
  if (!from && !to) return true;
  if (!d) return false;
  return (!from || d >= from) && (!to || d <= to);
};

const isOpen = (s: ActionStatus) => s === 'open' || s === 'in-progress';
const DAY = 86_400_000;

function countBy<T>(items: T[], key: (x: T) => string, label: (k: string) => string, order?: string[]): CountRow[] {
  const map = new Map<string, number>();
  for (const it of items) map.set(key(it), (map.get(key(it)) ?? 0) + 1);
  const rows = [...map.entries()].map(([k, count]) => ({ key: k, label: label(k), count }));
  if (order) return rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return rows.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fa'));
}

/** دسته‌های رسمی بدون پروژه هم با صفر نمایش داده می‌شوند (مثلاً «سئو»). */
function withZeros(rows: CountRow[], keys: string[]): CountRow[] {
  const out = [...rows];
  for (const k of keys) if (!out.some((r) => r.key === k)) out.push({ key: k, label: k, count: 0 });
  return out.sort((a, b) => b.count - a.count || keys.indexOf(a.key) - keys.indexOf(b.key));
}

export function buildReports(
  workspace: WorkspacePayload,
  options: {
    now?: string;
    isMine?: (assigneeId: string) => boolean;
    stageLabel: (s: ProjectStage | '') => string;
    memberName: (id: string) => string;
    filters?: ReportFilters;
  },
): Reports {
  const now = options.now ?? nowTehran();
  const today = now.slice(0, 10);
  const isMine = options.isMine;
  const f = options.filters ?? {};
  const ranged = Boolean(f.from || f.to);
  const active = workspace.projects.filter((p) => p.recordStatus === 'active' && (!f.projectId || p.id === f.projectId));
  const mine = active.flatMap((p) => p.actions.filter((a) => !isMine || isMine(a.assigneeId)).map((a) => ({ ...a, project: p })));
  const actions = mine.filter((a) => inRange(a.createdAt, f.from, f.to));
  const isOverdue = (a: { status: (typeof actions)[number]['status']; deadline: string }) => isOpen(a.status) && Boolean(a.deadline) && a.deadline.slice(0, 10) < today;
  const bucketOf = (a: (typeof actions)[number]): ActionBucket => (isOverdue(a) ? 'overdue' : a.status);

  const bucketTotals: Record<ActionBucket, number> = { open: 0, overdue: 0, 'in-progress': 0, done: 0, cancelled: 0 };
  const byMember = new Map<string, MemberActionRow>();
  for (const a of actions) {
    const key = a.assigneeId || '';
    const row = byMember.get(key) ?? { key, name: key ? options.memberName(key) : 'بدون مسئول', counts: { open: 0, overdue: 0, 'in-progress': 0, done: 0, cancelled: 0 }, total: 0 };
    const b = bucketOf(a);
    row.counts[b] += 1;
    bucketTotals[b] += 1;
    row.total += 1;
    byMember.set(key, row);
  }

  const overdue: OverdueRow[] = actions
    .filter(isOverdue)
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
    .flatMap((p) =>
      p.history
        .filter((h) => inRange(h.at, f.from, f.to))
        .map((h) => ({ projectId: p.id, projectName: p.name, id: h.id, at: h.at, title: h.title, actor: h.actor, description: h.description, source: h.source, administrative: isAdministrativeEvent(h) })),
    )
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''))
    .slice(0, 200);

  return {
    today,
    actionsByMember: [...byMember.values()].sort((a, b) => b.total - a.total),
    overdue,
    byStage: countBy(active, (p) => p.stage, (k) => options.stageLabel(k as ProjectStage | ''), stageOrder),
    byHealth: countBy(active, healthOf, (k) => HEALTH_LABELS[k as ProjectHealth], ['critical', 'at-risk', 'healthy', 'paused', 'done']),
    byDepartment: withZeros(countBy(active, (p) => p.department || p.team || 'بدون بخش', (k) => k), [...DEPARTMENTS]),
    history,
    bucketTotals,
    totals: {
      projects: active.length,
      actions: actions.length,
      openActions: actions.filter((a) => isOpen(a.status)).length,
      overdue: overdue.length,
      undatedExcluded: ranged ? mine.filter((a) => !a.createdAt).length : 0,
    },
  };
}
