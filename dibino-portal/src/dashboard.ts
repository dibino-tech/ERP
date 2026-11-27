/**
 * محاسبهٔ داشبورد (KPI، فهرست اولویت، اقدام‌های اخیر، هشدارها) از روی workspace.
 * ورودی باید نسخهٔ scope‌شدهٔ کاربر باشد (scopeWorkspace)؛ این تابع خودش چیزی را پنهان نمی‌کند
 * جز اینکه در نمای «کارهای من» فقط اقدام‌های همان کاربر را می‌شمارد.
 */
import { gregorianToJalali, JALALI_MONTHS, getTodayIsoTehran, toPersianDigits } from './jalali';
import { calculateProjectPriority, getCurrentMilestone, getNextDeadline } from './project-domain';
import type { ProjectAction, ProjectMeeting, ProjectMilestone, ProjectStage } from './project-domain';
import type { ManualHealth, PortalProject, WeeklyPulse, WorkspacePayload } from './types';

export type ProjectHealth = 'critical' | 'at-risk' | 'healthy' | 'paused' | 'done';
export type ProjectKind = 'development' | 'support' | null;

export const HEALTH_LABELS: Record<ProjectHealth, string> = {
  critical: 'بحرانی',
  'at-risk': 'در خطر',
  healthy: 'سالم',
  paused: 'متوقف',
  done: 'تمام‌شده',
};

/** نگاشت سلامت دستی (سبز/زرد/قرمز) به سلامت داشبورد. */
export const MANUAL_TO_HEALTH: Record<Exclude<ManualHealth, ''>, ProjectHealth> = {
  green: 'healthy',
  yellow: 'at-risk',
  red: 'critical',
};

export type HealthSource = 'manual' | 'computed';

export interface DashboardFilters {
  customerId?: string;
  department?: string;
  stage?: string;
  owner?: string;
  health?: string;
  kind?: string;
}

export interface DashboardOptions {
  /** «اکنون» به وقت تهران به شکل YYYY-MM-DDTHH:mm. */
  now?: string;
  /** اگر داده شود فقط اقدام‌هایی که مسئولشان این کاربر است شمرده می‌شوند (نمای شخصی). */
  isMine?: (assigneeId: string) => boolean;
  filters?: DashboardFilters;
}

export interface ProjectRow {
  id: string;
  code: string;
  name: string;
  customer: string;
  customerId: string;
  department: string;
  owner: string;
  technicalManager: string;
  stage: ProjectStage | '';
  orderStatus: string;
  currentMilestone: string;
  nextDeadline: string;
  score: number | null;
  /** سلامت مؤثر: دستی اگر ثبت شده باشد، وگرنه محاسبه‌شده. */
  health: ProjectHealth;
  healthSource: HealthSource;
  computedHealth: ProjectHealth;
  healthReasons: string[];
  latestPulse: WeeklyPulse | null;
  kind: ProjectKind;
  driveUrl: string;
  partial: boolean;
}

export interface ActionRow extends ProjectAction {
  projectId: string;
  projectName: string;
  overdue: boolean;
}

export interface MeetingRow extends ProjectMeeting {
  projectId: string;
  projectName: string;
}

export interface MilestoneRow extends ProjectMilestone {
  projectId: string;
  projectName: string;
  due: string;
  overdue: boolean;
}

export interface CapacityRow {
  memberId: string;
  name: string;
  title: string;
  capacityHours: number | null;
  openActions: number;
  overdueActions: number;
  dueThisWeek: number;
  /** اقدام باز به ازای هر ۱۰ ساعت ظرفیت (null اگر ظرفیت ثبت نشده یا صفر است). */
  loadPer10h: number | null;
  /** overloaded: بیش از ۱٫۵ برابر میانگین تیم؛ no-capacity: اقدام باز دارد ولی ظرفیت ثبت نشده. */
  flag: 'ok' | 'overloaded' | 'no-capacity' | 'idle';
}

export interface PulseRow {
  projectId: string;
  projectName: string;
  pulse: WeeklyPulse | null;
  /** آیا پالس این هفته ثبت شده است؟ */
  current: boolean;
}

export interface Dashboard {
  today: string;
  /** شروع هفتهٔ جاری (شنبه) به میلادی. */
  weekStart: string;
  todayLabel: string;
  kpis: {
    openActions: number;
    overdueActions: number;
    upcomingMeetings: number;
    awaitingMeetings: number;
    overdueMilestones: number;
    unapprovedPrds: number;
    unsignedAgreements: number;
  };
  projects: ProjectRow[];
  capacity: CapacityRow[];
  pulses: PulseRow[];
  recentActions: ActionRow[];
  alerts: {
    openActions: ActionRow[];
    incompleteActions: ActionRow[];
    upcomingMeetings: MeetingRow[];
    awaitingMeetings: MeetingRow[];
    heldWithoutOutcome: MeetingRow[];
    milestonesDue: MilestoneRow[];
    projectsWithoutPrd: ProjectRow[];
  };
  facets: {
    customers: Array<{ value: string; label: string }>;
    departments: string[];
    owners: string[];
  };
}

const DAY = 86_400_000;
const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

export function nowTehran(at = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const p = (t: Intl.DateTimeFormatPartTypes) => parts.find((x) => x.type === t)?.value ?? '00';
  return `${p('year')}-${p('month')}-${p('day')}T${p('hour')}:${p('minute')}`;
}

export function jalaliTodayLabel(iso: string): string {
  const [gy, gm, gd] = iso.split('-').map(Number) as [number, number, number];
  const [jy, jm, jd] = gregorianToJalali(gy, gm, gd);
  const weekday = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'][new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay()];
  return `${weekday} ${toPersianDigits(jd)} ${JALALI_MONTHS[jm - 1]} ${toPersianDigits(jy)}`;
}

/** شنبهٔ هفتهٔ تاریخ داده‌شده (هفتهٔ کاری ایران). */
export function weekStartOf(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  const back = (d.getUTCDay() + 1) % 7; // شنبه=6 → 0
  return new Date(d.getTime() - back * DAY).toISOString().slice(0, 10);
}

/** آخرین پالس هر پروژه (بر اساس هفته و سپس زمان ثبت). */
export function latestPulseByProject(pulses: WeeklyPulse[]): Map<string, WeeklyPulse> {
  const map = new Map<string, WeeklyPulse>();
  for (const p of pulses) {
    const prev = map.get(p.projectId);
    const key = (x: WeeklyPulse) => `${x.weekStart}|${x.updatedAt || x.createdAt}`;
    if (!prev || key(p) > key(prev)) map.set(p.projectId, p);
  }
  return map;
}

export function effectiveHealth(p: PortalProject, computed: ProjectHealth): { health: ProjectHealth; source: HealthSource } {
  // پروژهٔ تمام‌شده/متوقف وضعیت خودش را دارد؛ سلامت دستی فقط برای پروژهٔ جاری است.
  if (p.manualHealth && computed !== 'done' && computed !== 'paused') return { health: MANUAL_TO_HEALTH[p.manualHealth], source: 'manual' };
  return { health: computed, source: 'computed' };
}

export function projectKindOf(code: string): ProjectKind {
  const prefix = code.trim().toUpperCase().split('-')[0];
  if (prefix === 'DB') return 'development';
  if (prefix === 'CTR') return 'support';
  return null;
}

/** زمان جلسه: اگر فقط تاریخ باشد، پایان آن روز در نظر گرفته می‌شود. */
const meetingAt = (m: ProjectMeeting): string => (m.startsAt.length <= 10 ? `${m.startsAt}T23:59` : m.startsAt.slice(0, 16));
const isOpen = (a: ProjectAction) => a.status === 'open' || a.status === 'in-progress';
const milestoneDue = (m: ProjectMilestone) => m.customerDeadline || m.developerDeadline;

export function computeHealth(p: PortalProject, today: string, now: string, isMine?: (id: string) => boolean): { health: ProjectHealth; reasons: string[] } {
  if (p.stage === 'completed') return { health: 'done', reasons: [] };
  if (p.stage === 'paused') return { health: 'paused', reasons: [] };
  const critical: string[] = [];
  const risk: string[] = [];
  const actions = p.actions.filter((a) => !isMine || isMine(a.assigneeId));
  const overdueMs = p.milestoneDetails.filter((m) => m.status !== 'delivered' && milestoneDue(m) && milestoneDue(m) < today);
  if (overdueMs.length) critical.push(`${toPersianDigits(overdueMs.length)} مایلستون معوق`);
  if (p.finalDeadline && p.finalDeadline < today) critical.push('ددلاین نهایی گذشته');
  const overdueActions = actions.filter((a) => isOpen(a) && a.deadline && a.deadline < today).length;
  if (overdueActions >= 3) critical.push(`${toPersianDigits(overdueActions)} اقدام معوق`);
  else if (overdueActions) risk.push(`${toPersianDigits(overdueActions)} اقدام معوق`);
  const soon = addDays(today, 7);
  if (p.milestoneDetails.some((m) => m.status !== 'delivered' && milestoneDue(m) >= today && milestoneDue(m) <= soon)) risk.push('مایلستون در ۷ روز آینده');
  if (p.meetings.some((m) => m.status === 'scheduled' && m.startsAt && meetingAt(m) < now)) risk.push('جلسهٔ بدون تعیین وضعیت');
  if (p.milestoneDetails.some((m) => m.customerDeadline && m.developerDeadline && m.developerDeadline > m.customerDeadline && m.status !== 'delivered')) risk.push('ددلاین برنامه‌نویس بعد از مشتری');
  if (p.stage !== 'prd' && p.keyDocuments.prdStatus !== 'approved' && p.milestoneDetails.length + p.phases.length > 0) risk.push('PRD تأیید نشده');
  if (critical.length) return { health: 'critical', reasons: [...critical, ...risk] };
  if (risk.length) return { health: 'at-risk', reasons: risk };
  return { health: 'healthy', reasons: [] };
}

export function buildDashboard(workspace: WorkspacePayload, options: DashboardOptions & { partialProjectIds?: string[] } = {}): Dashboard {
  const now = options.now ?? nowTehran();
  const today = now.slice(0, 10) || getTodayIsoTehran();
  const isMine = options.isMine;
  const f = options.filters ?? {};
  const partial = new Set(options.partialProjectIds ?? []);
  const active = workspace.projects.filter((p) => p.recordStatus === 'active');
  const customerName = (p: PortalProject) => workspace.customers.find((c) => c.id === p.customerId)?.name ?? p.client;

  const pulseMap = latestPulseByProject(workspace.pulses ?? []);
  const allRows: ProjectRow[] = active.map((p) => {
    const current = getCurrentMilestone(p.milestoneDetails);
    const { health: computedHealth, reasons } = computeHealth(p, today, now, isMine);
    const { health, source } = effectiveHealth(p, computedHealth);
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      customer: customerName(p),
      customerId: p.customerId,
      department: p.department || p.team,
      owner: p.owner,
      technicalManager: p.technicalManager,
      stage: p.stage,
      orderStatus: p.orderStatus ?? '',
      currentMilestone: current?.title ?? [...p.phases].sort((a, b) => a.order - b.order).find((x) => x.status === 'active')?.title ?? '',
      nextDeadline: getNextDeadline(current) || p.finalDeadline,
      score: calculateProjectPriority(p.ratings),
      health,
      healthSource: source,
      computedHealth,
      healthReasons: reasons,
      latestPulse: pulseMap.get(p.id) ?? null,
      kind: projectKindOf(p.code),
      driveUrl: p.keyDocuments.driveFolderUrl,
      partial: partial.has(p.id),
    };
  });

  const rows = allRows.filter(
    (r) =>
      (!f.customerId || r.customerId === f.customerId) &&
      (!f.department || r.department === f.department) &&
      (!f.stage || (f.stage === 'none' ? r.stage === '' : r.stage === f.stage)) &&
      (!f.owner || r.owner === f.owner || r.technicalManager === f.owner) &&
      (!f.health || r.health === f.health) &&
      (!f.kind || (f.kind === 'none' ? r.kind === null : r.kind === f.kind)),
  );
  const visible = new Set(rows.map((r) => r.id));
  const projects = active.filter((p) => visible.has(p.id));

  rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (a.nextDeadline || '9999').localeCompare(b.nextDeadline || '9999'));

  const actions: ActionRow[] = projects.flatMap((p) =>
    p.actions
      .filter((a) => !isMine || isMine(a.assigneeId))
      .map((a) => ({ ...a, projectId: p.id, projectName: p.name, overdue: isOpen(a) && Boolean(a.deadline) && a.deadline < today })),
  );
  const openActions = actions
    .filter(isOpen)
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.deadline || '9999').localeCompare(b.deadline || '9999'));

  // جلسه‌ها و مایلستون‌ها فقط برای پروژه‌های با دسترسی کامل وجود دارند (scope سمت سرور).
  const meetings: MeetingRow[] = projects.flatMap((p) => p.meetings.map((m) => ({ ...m, projectId: p.id, projectName: p.name })));
  const upcoming = meetings.filter((m) => m.status === 'scheduled' && m.startsAt && meetingAt(m) >= now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const awaiting = meetings.filter((m) => m.status === 'scheduled' && m.startsAt && meetingAt(m) < now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const heldWithoutOutcome = meetings.filter((m) => m.status === 'held' && (!m.outcome.trim() || !m.minutesUrl.trim()));

  const horizon = addDays(today, 14);
  const milestones: MilestoneRow[] = projects
    .flatMap((p) => p.milestoneDetails.map((m) => ({ ...m, projectId: p.id, projectName: p.name, due: milestoneDue(m), overdue: m.status !== 'delivered' && Boolean(milestoneDue(m)) && milestoneDue(m) < today })))
    .filter((m) => m.status !== 'delivered' && m.due && m.due <= horizon)
    .sort((a, b) => a.due.localeCompare(b.due));

  const full = projects.filter((p) => !partial.has(p.id));
  const needsDocs = full.filter((p) => p.stage !== 'completed' && p.stage !== 'paused');
  const withoutPrd = rows.filter((r) => !r.partial && r.stage !== 'completed' && r.stage !== 'paused' && full.find((p) => p.id === r.id)?.keyDocuments.prdStatus !== 'approved');

  // ظرفیت در برابر اقدام‌های باز (در نمای شخصی فقط ردیف خود کاربر)
  const weekStart = weekStartOf(today);
  const weekEnd = addDays(weekStart, 6);
  const allOpen = projects.flatMap((p) => p.actions.filter(isOpen));
  const capacityBase = workspace.members
    .filter((m) => m.active && (!isMine || isMine(m.id)))
    .map((m) => {
      const mine = allOpen.filter((a) => a.assigneeId === m.id || a.assigneeId === m.name);
      const cap = m.weeklyCapacityHours ?? null;
      return {
        memberId: m.id,
        name: m.name,
        title: m.title ?? '',
        capacityHours: cap,
        openActions: mine.length,
        overdueActions: mine.filter((a) => a.deadline && a.deadline < today).length,
        dueThisWeek: mine.filter((a) => a.deadline && a.deadline >= today && a.deadline <= weekEnd).length,
        loadPer10h: cap ? Math.round((mine.length / cap) * 100) / 10 : null,
      };
    });
  const loads = capacityBase.map((r) => r.loadPer10h).filter((x): x is number => x !== null);
  const avgLoad = loads.length ? loads.reduce((a, b) => a + b, 0) / loads.length : 0;
  const capacity: CapacityRow[] = capacityBase
    .map((r) => ({
      ...r,
      flag: (r.openActions === 0
        ? 'idle'
        : r.loadPer10h === null
          ? 'no-capacity'
          : loads.length > 1 && r.loadPer10h > avgLoad * 1.5
            ? 'overloaded'
            : 'ok') as CapacityRow['flag'],
    }))
    .sort((a, b) => b.openActions - a.openActions || a.name.localeCompare(b.name, 'fa'));

  // آخرین پالس هر پروژهٔ قابل مشاهده (نه پروژه‌های فقط-اقدام)
  const pulses: PulseRow[] = rows
    .filter((r) => !r.partial && r.stage !== 'completed')
    .map((r) => ({ projectId: r.id, projectName: r.name, pulse: r.latestPulse, current: Boolean(r.latestPulse && r.latestPulse.weekStart >= weekStart) }))
    .sort((a, b) => Number(a.current) - Number(b.current) || (b.pulse?.weekStart ?? '').localeCompare(a.pulse?.weekStart ?? ''));

  return {
    today,
    weekStart,
    todayLabel: jalaliTodayLabel(today),
    kpis: {
      openActions: openActions.length,
      overdueActions: openActions.filter((a) => a.overdue).length,
      upcomingMeetings: upcoming.length,
      awaitingMeetings: awaiting.length,
      overdueMilestones: milestones.filter((m) => m.overdue).length,
      unapprovedPrds: needsDocs.filter((p) => p.keyDocuments.prdStatus !== 'approved').length,
      unsignedAgreements: needsDocs.filter((p) => p.keyDocuments.agreementStatus !== 'signed').length,
    },
    projects: rows,
    capacity,
    pulses,
    recentActions: [...actions].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 10),
    alerts: {
      openActions,
      incompleteActions: openActions.filter((a) => !a.assigneeId || !a.deadline),
      upcomingMeetings: upcoming.slice(0, 20),
      awaitingMeetings: awaiting,
      heldWithoutOutcome,
      milestonesDue: milestones,
      projectsWithoutPrd: withoutPrd,
    },
    facets: {
      customers: workspace.customers.filter((c) => active.some((p) => p.customerId === c.id)).map((c) => ({ value: c.id, label: c.name })),
      departments: [...new Set(allRows.map((r) => r.department).filter(Boolean))],
      owners: [...new Set(allRows.flatMap((r) => [r.owner, r.technicalManager]).filter(Boolean))],
    },
  };
}
