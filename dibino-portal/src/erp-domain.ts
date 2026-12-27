import {
  effectiveWorkDayStatus,
  formatDurationHuman,
  formatTimeShort,
  getPersianWeekdayIndex,
  leaveCoversDate,
  LEAVE_STATUS_LABELS,
  nowTehranIsoSeconds,
  WORK_DAY_STATUS_LABELS,
} from './hr-domain';
import type { HrOptionItem, WeekdayIndex } from './hr-domain';
import { getTodayIsoTehran, toPersianDigits } from './jalali';
import { hasPermission } from './roles';
import type { AuthUser, WorkspacePayload } from './types';

/* ============================================================
   بخش ۱۲ PRD — جلسات (پروژه‌ای و تیمی، موردی و دوره‌ای)
   ============================================================ */

export type MeetingKind = 'project' | 'team';
export type MeetingScheduleMode = 'one-off' | 'recurring';
export type MeetingDeliveryMode = 'in-person' | 'online' | 'call';
export type MeetingManualStatus = '' | 'held' | 'not-held';
export type MeetingComputedStatus = 'awaiting' | 'pending-status' | 'held' | 'not-held';
export type AttendeeKind = 'member' | 'customer' | 'guest';

export interface MeetingAttendee {
  id: string;
  kind: AttendeeKind;
  memberId: string;
  customerId: string;
  guestName: string;
  /** توضیح هویت مهمان تایپی (اجباری وقتی kind === 'guest') */
  guestDescription: string;
}

export interface ErpMeeting {
  id: string;
  title: string;
  kind: MeetingKind;
  projectId: string;
  scheduleMode: MeetingScheduleMode;
  recurrencePattern: string;
  recurrenceDays: WeekdayIndex[];
  repeatUntil: string;
  seriesId: string;
  seriesStopped: boolean;
  /** YYYY-MM-DD به وقت تهران */
  date: string;
  /** HH:mm */
  startTime: string;
  /** HH:mm یا خالی */
  endTime: string;
  deliveryMode: MeetingDeliveryMode;
  onlineUrl: string;
  location: string;
  attendees: MeetingAttendee[];
  manualStatus: MeetingManualStatus;
  /** نتیجه یا لینک صورت‌جلسه */
  outcome: string;
  minutesUrl: string;
  notHeldReason: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const MEETING_KIND_LABELS: Record<MeetingKind, string> = {
  project: 'جلسهٔ پروژه',
  team: 'جلسهٔ تیمی',
};

export const MEETING_SCHEDULE_LABELS: Record<MeetingScheduleMode, string> = {
  'one-off': 'موردی',
  recurring: 'دوره‌ای',
};

export const MEETING_DELIVERY_LABELS: Record<MeetingDeliveryMode, string> = {
  'in-person': 'حضوری',
  online: 'آنلاین',
  call: 'تماس',
};

export const MEETING_MANUAL_STATUS_LABELS: Record<Exclude<MeetingManualStatus, ''>, string> = {
  held: 'برگزار شد',
  'not-held': 'برگزار نشد',
};

export const MEETING_COMPUTED_STATUS_LABELS: Record<MeetingComputedStatus, string> = {
  awaiting: 'در انتظار برگزاری',
  'pending-status': 'در انتظار تعیین وضعیت',
  held: 'برگزار شد',
  'not-held': 'برگزار نشد',
};

export const ATTENDEE_KIND_LABELS: Record<AttendeeKind, string> = {
  member: 'همکار',
  customer: 'مشتری',
  guest: 'مهمان تایپی',
};

export function computeMeetingStatus(
  meeting: Pick<ErpMeeting, 'date' | 'startTime' | 'manualStatus'>,
  todayIso = getTodayIsoTehran(),
  nowIso = nowTehranIsoSeconds(),
): MeetingComputedStatus {
  if (meeting.manualStatus === 'held') return 'held';
  if (meeting.manualStatus === 'not-held') return 'not-held';
  const d = meeting.date.slice(0, 10);
  if (!d) return 'awaiting';
  if (d > todayIso) return 'awaiting';
  if (d < todayIso) return 'pending-status';
  void nowIso;
  return 'awaiting';
}

export function meetingCompletionIssue(
  meeting: Pick<ErpMeeting, 'manualStatus' | 'outcome' | 'minutesUrl' | 'notHeldReason'>,
): string {
  if (meeting.manualStatus === 'held' && !meeting.outcome.trim() && !meeting.minutesUrl.trim()) {
    return 'نتیجه یا لینک صورت‌جلسه ثبت نشده است';
  }
  if (meeting.manualStatus === 'not-held' && !meeting.notHeldReason.trim()) {
    return 'علت برگزار نشدن ثبت نشده است';
  }
  return '';
}

function addDaysIso(isoDate: string, days: number): string {
  const m = isoDate.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function addMonthsIso(isoDate: string, months: number): string {
  const m = isoDate.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1 + months;
  const day = Number(m[3]);
  const firstOfTarget = new Date(Date.UTC(y, mo, 1));
  const lastDay = new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth() + 1, 0)).getUTCDate();
  const clamped = Math.min(day, lastDay);
  const dt = new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth(), clamped));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function generateRecurringDates(
  startDate: string,
  pattern: string,
  recurrenceDays: WeekdayIndex[],
  repeatUntil = '',
  maxOccurrences = 12,
): string[] {
  const start = startDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return [];
  const until = /^\d{4}-\d{2}-\d{2}$/.test(repeatUntil.slice(0, 10)) ? repeatUntil.slice(0, 10) : '';
  const cap = Math.max(1, Math.min(52, maxOccurrences));
  const out: string[] = [];

  if (pattern === 'ماهانه') {
    for (let i = 0; i < cap; i += 1) {
      const candidate = addMonthsIso(start, i);
      if (until && candidate > until) break;
      out.push(candidate);
    }
    return out;
  }

  const daysSet = new Set<WeekdayIndex>(
    recurrenceDays.length > 0 ? recurrenceDays : [getPersianWeekdayIndex(start)],
  );
  const weekStep = pattern === 'هر دو هفته' ? 2 : 1;
  const startWeekday = getPersianWeekdayIndex(start);

  for (let dayOffset = 0; dayOffset < 366 && out.length < cap; dayOffset += 1) {
    const candidate = addDaysIso(start, dayOffset);
    if (until && candidate > until) break;
    const wd = getPersianWeekdayIndex(candidate);
    if (!daysSet.has(wd)) continue;
    const weekIndex = Math.floor((dayOffset + startWeekday) / 7);
    if (weekIndex % weekStep !== 0) continue;
    out.push(candidate);
  }
  return out.length > 0 ? out : [start];
}

/* ============================================================
   بخش ۱۳ PRD — گاوصندوق اعتبارنامه‌ها (دسترسی نفر‌به‌نفر)
   ============================================================ */

export type VaultStatus = 'active' | 'archived' | 'needs-rotation';

export interface VaultCredential {
  id: string;
  title: string;
  kind: string;
  url: string;
  username: string;
  secretCiphertext: string;
  hasSecret: boolean;
  note: string;
  projectId: string;
  status: VaultStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VaultAccessGrant {
  id: string;
  credentialId: string;
  memberId: string;
  grantedAt: string;
  grantedBy: string;
}

export const VAULT_STATUS_LABELS: Record<VaultStatus, string> = {
  active: 'فعال',
  'needs-rotation': 'نیاز به چرخش',
  archived: 'آرشیو',
};

/* ============================================================
   بخش ۱۴ PRD — تنظیمات ماژولار (پروژه‌ها، جلسات، گاوصندوق)
   ============================================================ */

export interface ModuleSettings {
  projectDepartments: HrOptionItem[];
  projectStages: HrOptionItem[];
  projectHealthOptions: HrOptionItem[];
  tarazOrderStatuses: HrOptionItem[];
  assetKinds: HrOptionItem[];
  meetingRecurrencePatterns: HrOptionItem[];
  vaultCredentialKinds: HrOptionItem[];
}

export type ModuleOptionGroupKey = keyof ModuleSettings;

export const MODULE_GROUP_LABELS: Record<ModuleOptionGroupKey, string> = {
  projectDepartments: 'بخش‌های پروژه',
  projectStages: 'مراحل پروژه',
  projectHealthOptions: 'گزینه‌های سلامت پروژه',
  tarazOrderStatuses: 'وضعیت سفارش تراز',
  assetKinds: 'نوع دارایی لینکی',
  meetingRecurrencePatterns: 'الگوهای تکرار جلسه',
  vaultCredentialKinds: 'انواع اعتبارنامه (گاوصندوق)',
};

function mkOpts(prefix: string, labels: readonly string[], defaultLabel?: string): HrOptionItem[] {
  return labels.map((label, idx) => ({
    id: `${prefix}-${idx + 1}`,
    label,
    order: idx,
    active: true,
    isDefault: label === defaultLabel,
  }));
}

export function createDefaultModuleSettings(): ModuleSettings {
  return {
    projectDepartments: mkOpts('pdep', ['برنامه‌نویسی', 'سایت', 'سئو']),
    projectStages: mkOpts('pstg', [
      'PRD',
      'قیمت‌دهی',
      'ثبت سفارش',
      'در حال توسعه',
      'در حال تحویل',
      'پشتیبانی',
      'متوقف',
      'در انتظار تسویه',
      'انجام شده',
    ]),
    projectHealthOptions: mkOpts('phlt', ['سبز', 'زرد', 'قرمز']),
    tarazOrderStatuses: mkOpts('ptarz', ['محاسبه قیمت', 'در حال اجرا', 'در انتظار تسویه']),
    assetKinds: mkOpts('passet', ['سند', 'فایل درایو', 'سایت', 'طرح', 'دیگر'], 'سند'),
    meetingRecurrencePatterns: mkOpts('mrec', ['هفتگی', 'هر دو هفته', 'ماهانه'], 'هفتگی'),
    vaultCredentialKinds: mkOpts(
      'vkind',
      ['ورود وب', 'پنل ادمین', 'ایمیل', 'API', 'سرور یا پنل استقرار', 'دیگر'],
      'ورود وب',
    ),
  };
}

/* ============================================================
   بخش ۱۱ PRD — تقویم یکپارچه (نمای محاسبه‌شده)
   ============================================================ */

export type CalendarEventKind =
  | 'attendance'
  | 'incomplete-day'
  | 'pending-correction'
  | 'leave'
  | 'meeting'
  | 'action-deadline'
  | 'milestone-deadline'
  | 'project-deadline';

export const CALENDAR_EVENT_KIND_LABELS: Record<CalendarEventKind, string> = {
  attendance: 'حضور',
  'incomplete-day': 'روز ناقص',
  'pending-correction': 'در انتظار اصلاح تردد',
  leave: 'مرخصی',
  meeting: 'جلسه',
  'action-deadline': 'ددلاین اقدام',
  'milestone-deadline': 'ددلاین مایلستون',
  'project-deadline': 'ددلاین نهایی پروژه',
};

export interface UnifiedCalendarEvent {
  id: string;
  date: string;
  kind: CalendarEventKind;
  title: string;
  subtitle: string;
  timeLabel: string;
  memberId: string;
  projectId: string;
  statusLabel: string;
  tone: 'ok' | 'info' | 'warn' | 'danger' | 'accent' | 'neutral';
  href: string;
}

export interface UnifiedCalendarFilters {
  mode: 'mine' | 'member' | 'team';
  targetMemberId?: string;
  projectId?: string;
  kinds?: CalendarEventKind[];
}

function normKey(v: unknown): string {
  return String(v ?? '')
    .replace(/[\u200c\u200d\u200e\u200f]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function expandDateRange(fromDate: string, toDate: string, maxDays = 60): string[] {
  const from = fromDate.slice(0, 10);
  const to = toDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return [];
  const out: string[] = [];
  for (let i = 0; i < maxDays; i += 1) {
    const d = addDaysIso(from, i);
    if (d > to) break;
    out.push(d);
  }
  return out;
}

export function buildUnifiedCalendarEvents(
  workspace: WorkspacePayload,
  user: AuthUser,
  filters: UnifiedCalendarFilters,
  todayIso = getTodayIsoTehran(),
): UnifiedCalendarEvent[] {
  const isAdmin = hasPermission(user, 'hr.view_team') || hasPermission(user, 'hr.manage');
  const effectiveMode: UnifiedCalendarFilters['mode'] = isAdmin ? filters.mode : 'mine';

  const memberById = new Map(workspace.members.map((m) => [m.id, m]));
  const projectById = new Map(workspace.projects.map((p) => [p.id, p]));
  const memberName = (id: string) => memberById.get(id)?.name ?? id;

  const ownMember =
    (user.memberId ? workspace.members.find((m) => m.id === user.memberId) : undefined) ??
    workspace.members.find((m) => m.username && normKey(m.username) === normKey(user.username)) ??
    workspace.members.find((m) => normKey(m.name) === normKey(user.displayName)) ??
    null;

  const focusMember =
    effectiveMode === 'member' && filters.targetMemberId
      ? memberById.get(filters.targetMemberId) ?? null
      : effectiveMode === 'mine'
        ? ownMember
        : null;

  const focusKeys = new Set<string>();
  const addKey = (v: unknown) => {
    const n = normKey(v);
    if (n) focusKeys.add(n);
  };
  if (effectiveMode === 'mine') {
    addKey(user.memberId);
    addKey(user.username);
    addKey(user.displayName);
  }
  if (focusMember) {
    addKey(focusMember.id);
    addKey(focusMember.name);
    addKey(focusMember.username);
  }
  const matchesFocus = (v: unknown): boolean => {
    if (effectiveMode === 'team') return true;
    const n = normKey(v);
    return Boolean(n) && focusKeys.has(n);
  };

  const fullProjectIds = new Set<string>();
  for (const p of workspace.projects) {
    if (effectiveMode === 'team' || matchesFocus(p.owner) || matchesFocus(p.technicalManager)) {
      fullProjectIds.add(p.id);
    }
  }

  const events: UnifiedCalendarEvent[] = [];

  for (const wd of workspace.workDays ?? []) {
    if (!matchesFocus(wd.memberId)) continue;
    if (filters.projectId) continue;
    const st = effectiveWorkDayStatus(wd, todayIso);
    const totalSec = wd.entries.reduce((acc, _, idx, arr) => {
      if (arr[idx]!.type !== 'check-in') return acc;
      const next = arr[idx + 1];
      if (!next || next.type !== 'check-out') return acc;
      const a = Date.parse(arr[idx]!.at.slice(0, 19) + 'Z');
      const b = Date.parse(next.at.slice(0, 19) + 'Z');
      return Number.isFinite(a) && Number.isFinite(b) && b > a ? acc + Math.floor((b - a) / 1000) : acc;
    }, 0);
    const firstIn = wd.entries.find((e) => e.type === 'check-in');
    const lastOut = [...wd.entries].reverse().find((e) => e.type === 'check-out');
    const timeLabel = firstIn
      ? `${formatTimeShort(firstIn.at)}${lastOut ? ` تا ${formatTimeShort(lastOut.at)}` : ' — جاری'}`
      : '';

    events.push({
      id: `wd:${wd.id}`,
      date: wd.date.slice(0, 10),
      kind: st === 'incomplete' ? 'incomplete-day' : 'attendance',
      title: st === 'incomplete' ? `روز ناقص · ${memberName(wd.memberId)}` : `حضور ${memberName(wd.memberId)}`,
      subtitle: totalSec > 0 ? formatDurationHuman(totalSec) : WORK_DAY_STATUS_LABELS[st],
      timeLabel,
      memberId: wd.memberId,
      projectId: '',
      statusLabel: WORK_DAY_STATUS_LABELS[st],
      tone: st === 'incomplete' ? 'danger' : st === 'closed' ? 'info' : 'ok',
      href: isAdmin ? `/members/${encodeURIComponent(wd.memberId)}?tab=attendance` : '/hr?tab=my-day',
    });
  }

  for (const c of workspace.attendanceCorrections ?? []) {
    if (c.status !== 'pending') continue;
    if (!matchesFocus(c.memberId)) continue;
    if (filters.projectId) continue;
    events.push({
      id: `corr:${c.id}`,
      date: c.date.slice(0, 10),
      kind: 'pending-correction',
      title: `در انتظار ${c.kind === 'cancellation' ? 'ابطال' : 'اصلاح'} تردد · ${memberName(c.memberId)}`,
      subtitle: c.description.slice(0, 80),
      timeLabel: [
        c.proposedCheckIn && `ورود ${formatTimeShort(c.proposedCheckIn)}`,
        c.proposedCheckOut && `خروج ${formatTimeShort(c.proposedCheckOut)}`,
      ]
        .filter(Boolean)
        .join(' · '),
      memberId: c.memberId,
      projectId: '',
      statusLabel: 'در انتظار تأیید',
      tone: 'accent',
      href: '/hr?tab=corrections',
    });
  }

  for (const l of workspace.leaveRequests ?? []) {
    if (l.status === 'cancelled' || l.status === 'draft') continue;
    if (!matchesFocus(l.memberId)) continue;
    if (filters.projectId) continue;
    const dates = expandDateRange(l.fromDate, l.toDate);
    for (const d of dates) {
      events.push({
        id: `leave:${l.id}:${d}`,
        date: d,
        kind: 'leave',
        title: `مرخصی ${memberName(l.memberId)} (${l.leaveType})`,
        subtitle: LEAVE_STATUS_LABELS[l.status],
        timeLabel: l.fullDay ? 'تمام‌روز' : `${formatTimeShort(l.fromTime)} تا ${formatTimeShort(l.toTime)}`,
        memberId: l.memberId,
        projectId: '',
        statusLabel: LEAVE_STATUS_LABELS[l.status],
        tone: l.status === 'rejected' ? 'danger' : l.status === 'approved' ? 'warn' : 'neutral',
        href: '/hr?tab=leaves',
      });
    }
  }

  for (const m of workspace.erpMeetings ?? []) {
    if (!m.date) continue;
    if (filters.projectId && m.projectId !== filters.projectId) continue;
    const isAttendee = m.attendees.some((a) => a.kind === 'member' && matchesFocus(a.memberId));
    const inOwnedProject = Boolean(m.projectId && fullProjectIds.has(m.projectId));
    if (effectiveMode !== 'team' && !isAttendee && !inOwnedProject) continue;

    const st = computeMeetingStatus(m, todayIso);
    const proj = m.projectId ? projectById.get(m.projectId) : undefined;
    events.push({
      id: `erp-meet:${m.id}`,
      date: m.date.slice(0, 10),
      kind: 'meeting',
      title: m.title,
      subtitle: proj ? proj.name : MEETING_KIND_LABELS[m.kind],
      timeLabel: m.endTime ? `${formatTimeShort(m.startTime)} تا ${formatTimeShort(m.endTime)}` : formatTimeShort(m.startTime),
      memberId: '',
      projectId: m.projectId,
      statusLabel: MEETING_COMPUTED_STATUS_LABELS[st],
      tone: st === 'pending-status' ? 'warn' : st === 'not-held' ? 'danger' : 'accent',
      href: '/meetings',
    });
  }

  for (const p of workspace.projects) {
    if (p.recordStatus === 'archived') continue;
    if (filters.projectId && p.id !== filters.projectId) continue;
    const isFull = fullProjectIds.has(p.id);

    if (isFull) {
      for (const pm of p.meetings) {
        if (!pm.startsAt) continue;
        events.push({
          id: `pmeet:${p.id}:${pm.id}`,
          date: pm.startsAt.slice(0, 10),
          kind: 'meeting',
          title: pm.title,
          subtitle: p.name,
          timeLabel: formatTimeShort(pm.startsAt),
          memberId: '',
          projectId: p.id,
          statusLabel: pm.status === 'held' ? 'برگزارشده' : pm.status === 'not-held' ? 'برگزارنشده' : 'برنامه‌ریزی‌شده',
          tone: pm.status === 'not-held' ? 'danger' : 'accent',
          href: `/projects/${encodeURIComponent(p.id)}?tab=meetings`,
        });
      }
    }

    for (const a of p.actions) {
      if (!a.deadline || a.status === 'done' || a.status === 'cancelled') continue;
      if (effectiveMode !== 'team' && !matchesFocus(a.assigneeId)) continue;
      const overdue = a.deadline.slice(0, 10) < todayIso;
      events.push({
        id: `act:${p.id}:${a.id}`,
        date: a.deadline.slice(0, 10),
        kind: 'action-deadline',
        title: a.title,
        subtitle: `${p.name}${a.assigneeId ? ` · ${memberName(a.assigneeId)}` : ''}`,
        timeLabel: overdue ? 'معوق' : 'ددلاین اقدام',
        memberId: a.assigneeId,
        projectId: p.id,
        statusLabel: overdue ? 'معوق' : 'باز',
        tone: overdue ? 'danger' : 'warn',
        href: `/projects/${encodeURIComponent(p.id)}?tab=actions`,
      });
    }

    if (isFull) {
      for (const ms of p.milestoneDetails) {
        if (ms.status === 'delivered') continue;
        const due = ms.customerDeadline || ms.developerDeadline;
        if (!due) continue;
        const overdue = due.slice(0, 10) < todayIso;
        events.push({
          id: `ms:${p.id}:${ms.id}`,
          date: due.slice(0, 10),
          kind: 'milestone-deadline',
          title: `مایلستون: ${ms.title}`,
          subtitle: p.name,
          timeLabel: ms.customerDeadline ? 'ددلاین مشتری' : 'ددلاین برنامه‌نویس',
          memberId: p.owner,
          projectId: p.id,
          statusLabel: overdue ? 'عقب‌افتاده' : 'در جریان',
          tone: overdue ? 'danger' : 'info',
          href: `/projects/${encodeURIComponent(p.id)}?tab=milestones`,
        });
      }

      if (p.finalDeadline) {
        const overdue = p.finalDeadline.slice(0, 10) < todayIso && p.stage !== 'completed';
        events.push({
          id: `pdead:${p.id}`,
          date: p.finalDeadline.slice(0, 10),
          kind: 'project-deadline',
          title: `ددلاین نهایی: ${p.name}`,
          subtitle: p.code,
          timeLabel: 'تحویل پروژه',
          memberId: p.owner,
          projectId: p.id,
          statusLabel: overdue ? 'گذشته' : 'نهایی',
          tone: overdue ? 'danger' : 'accent',
          href: `/projects/${encodeURIComponent(p.id)}`,
        });
      }
    }
  }

  const kindFilter = filters.kinds && filters.kinds.length > 0 ? new Set(filters.kinds) : null;
  return events
    .filter((ev) => !kindFilter || kindFilter.has(ev.kind))
    .sort((a, b) => a.date.localeCompare(b.date) || a.timeLabel.localeCompare(b.timeLabel));
}

export function appendPreviousCodeNote(prevCode: string, nextCode: string, notes: string): string {
  const oldC = prevCode.trim();
  const newC = nextCode.trim();
  if (!oldC || !newC || oldC === newC) return notes;
  const tag = `کد قبلی: ${oldC}`;
  if (notes.includes(tag)) return notes;
  return notes.trim() ? `${notes.trim()}\n${tag}` : tag;
}

export function formatRecurringSummary(m: Pick<ErpMeeting, 'scheduleMode' | 'recurrencePattern' | 'recurrenceDays'>): string {
  if (m.scheduleMode !== 'recurring') return 'موردی';
  const names = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
  const dayList = m.recurrenceDays.map((d) => names[d]).filter(Boolean).join('، ');
  return dayList ? `دوره‌ای · ${m.recurrencePattern || 'هفتگی'} (${dayList})` : `دوره‌ای · ${m.recurrencePattern || 'هفتگی'}`;
}

export function formatMeetingTimeRange(m: Pick<ErpMeeting, 'startTime' | 'endTime'>): string {
  if (!m.startTime) return '—';
  return m.endTime ? `${formatTimeShort(m.startTime)} تا ${formatTimeShort(m.endTime)}` : `ساعت ${formatTimeShort(m.startTime)}`;
}

export function countVaultGrants(credentialId: string, grants: VaultAccessGrant[]): number {
  return grants.filter((g) => g.credentialId === credentialId).length;
}

export function formatMeetingCount(n: number): string {
  return toPersianDigits(n);
}

export { leaveCoversDate };
