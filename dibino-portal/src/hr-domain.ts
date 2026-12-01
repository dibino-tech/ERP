import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from './jalali';
import type { WorkspaceMember } from './types';

export type AttendanceEntryType = 'check-in' | 'check-out';
export type WorkDayStatus = 'open' | 'closed' | 'incomplete';
export type LeaveStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';
export type CorrectionStatus = 'pending' | 'approved' | 'rejected';

export interface AttendanceEntry {
  id: string;
  type: AttendanceEntryType;
  at: string;
}

export interface WorkDay {
  id: string;
  memberId: string;
  date: string;
  status: WorkDayStatus;
  entries: AttendanceEntry[];
  eodReport: string;
}

export interface LeaveRequest {
  id: string;
  memberId: string;
  leaveType: string;
  fromDate: string;
  toDate: string;
  /** برای مرخصی ساعتی (HH:mm). */
  fromTime: string;
  toTime: string;
  status: LeaveStatus;
  memberNote: string;
  managerNote: string;
  reviewerId: string;
  reviewedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceCorrectionRequest {
  id: string;
  memberId: string;
  date: string;
  workDayId: string;
  entryId: string;
  proposedCheckIn: string;
  proposedCheckOut: string;
  description: string;
  status: CorrectionStatus;
  managerNote: string;
  reviewerId: string;
  reviewedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyWorkDay {
  dayOfWeek: number;
  enabled: boolean;
  startTime: string;
  endTime: string;
}

export interface HrSettings {
  positions: string[];
  departments: string[];
  cooperationTypes: string[];
  employmentStatuses: string[];
  leaveTypes: string[];
}

export const ENTRY_TYPE_LABELS: Record<AttendanceEntryType, string> = {
  'check-in': 'ورود',
  'check-out': 'خروج',
};

export const WORK_DAY_STATUS_LABELS: Record<WorkDayStatus, string> = {
  open: 'باز',
  closed: 'بسته‌شده',
  incomplete: 'ناقص',
};

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  draft: 'پیش‌نویس',
  pending: 'در انتظار تأیید',
  approved: 'تأییدشده',
  rejected: 'ردشده',
  cancelled: 'لغوشده',
};

export const CORRECTION_STATUS_LABELS: Record<CorrectionStatus, string> = {
  pending: 'در انتظار تأیید',
  approved: 'تأیید و اعمال‌شده',
  rejected: 'ردشده',
};

export const PERSIAN_WEEKDAY_LABELS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'] as const;

const INACTIVE_EMPLOYMENT = new Set(['معلق', 'خاتمه‌یافته']);

export function createDefaultHrSettings(): HrSettings {
  return {
    positions: ['برنامه‌نویس', 'مدیر فنی', 'طراح محصول', 'مدیر پروژه', 'پشتیبانی', 'سایر'],
    departments: ['برنامه‌نویسی', 'سایت', 'سئو', 'محصول', 'عملیات', 'داخلی'],
    cooperationTypes: ['تمام‌وقت', 'پاره‌وقت', 'پروژه‌ای', 'کارآموزی'],
    employmentStatuses: ['فعال', 'معلق', 'خاتمه‌یافته'],
    leaveTypes: ['استحقاقی', 'استعلاجی', 'ساعتی', 'بدون حقوق', 'اضطراری'],
  };
}

export function hrGroupOptions(list: string[] | undefined, current?: string): Array<{ value: string; label: string }> {
  const seen = new Set<string>();
  const out: Array<{ value: string; label: string }> = [];
  for (const item of list ?? []) {
    const value = String(item ?? '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push({ value, label: value });
  }
  const cur = String(current ?? '').trim();
  if (cur && !seen.has(cur)) out.push({ value: cur, label: cur });
  return out;
}

export function isMemberEmploymentActive(member: Pick<WorkspaceMember, 'active' | 'employmentStatus'> | null | undefined): boolean {
  if (!member) return true;
  if (member.active === false) return false;
  const status = String(member.employmentStatus ?? '').trim();
  return !INACTIVE_EMPLOYMENT.has(status);
}

function parseHm(value: string): number | null {
  const m = String(value ?? '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function calculateWeeklyScheduleHours(schedule: WeeklyWorkDay[] | undefined): number {
  let total = 0;
  for (const day of schedule ?? []) {
    if (!day.enabled) continue;
    const start = parseHm(day.startTime);
    const end = parseHm(day.endTime);
    if (start === null || end === null || end <= start) continue;
    total += (end - start) / 60;
  }
  return Math.round(total * 10) / 10;
}

export function summarizeWeeklySchedule(schedule: WeeklyWorkDay[] | undefined): string {
  const days = (schedule ?? []).filter((d) => d.enabled && parseHm(d.startTime) !== null && parseHm(d.endTime) !== null);
  if (days.length === 0) return 'برنامه ثبت نشده';
  const hours = calculateWeeklyScheduleHours(days);
  const hoursLabel = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
  return `${toPersianDigits(days.length)} روز · ${toPersianDigits(hoursLabel)} ساعت`;
}

/** شنبه=۰ … جمعه=۶ به وقت تهران. */
export function getPersianWeekdayIndex(isoDate: string): number {
  const date = String(isoDate ?? '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 0;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran',
    weekday: 'short',
  }).formatToParts(new Date(`${date}T12:00:00+03:30`));
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Sat';
  const map: Record<string, number> = { Sat: 0, Sun: 1, Mon: 2, Tue: 3, Wed: 4, Thu: 5, Fri: 6 };
  return map[wd] ?? 0;
}

export function nowTehranIsoSeconds(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const y = part('year');
  const m = part('month');
  const d = part('day');
  const hh = part('hour');
  const mm = part('minute');
  const ss = part('second');
  const offsetMin = -now.getTimezoneOffset();
  // Offset of Asia/Tehran at `now` via comparison with UTC wall clock.
  const tehranAsUtc = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  const diffMin = Math.round((tehranAsUtc - now.getTime()) / 60000);
  void offsetMin;
  const sign = diffMin >= 0 ? '+' : '-';
  const abs = Math.abs(diffMin);
  const oh = String(Math.floor(abs / 60)).padStart(2, '0');
  const om = String(abs % 60).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}${sign}${oh}:${om}`;
}

export function formatTimeShort(iso: string): string {
  const raw = String(iso ?? '').trim();
  const m = raw.match(/T(\d{2}):(\d{2})/) || raw.match(/^(\d{2}):(\d{2})/);
  if (!m) return raw || '—';
  return toPersianDigits(`${m[1]}:${m[2]}`);
}

export function formatDurationHuman(seconds: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h === 0 && m === 0) return toPersianDigits('۰ دقیقه');
  if (h === 0) return `${toPersianDigits(m)} دقیقه`;
  if (m === 0) return `${toPersianDigits(h)} ساعت`;
  return `${toPersianDigits(h)} ساعت و ${toPersianDigits(m)} دقیقه`;
}

function eachDateInclusive(fromDate: string, toDate: string): string[] {
  const from = fromDate.slice(0, 10);
  const to = toDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return [];
  const out: string[] = [];
  const cur = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

export function leaveDurationLabel(leave: Pick<LeaveRequest, 'fromDate' | 'toDate' | 'fromTime' | 'toTime'>): string {
  const fromTime = String(leave.fromTime ?? '').trim();
  const toTime = String(leave.toTime ?? '').trim();
  if (leave.fromDate.slice(0, 10) === leave.toDate.slice(0, 10) && fromTime && toTime) {
    const start = parseHm(fromTime);
    const end = parseHm(toTime);
    if (start !== null && end !== null && end > start) {
      return formatDurationHuman((end - start) * 60);
    }
  }
  const days = eachDateInclusive(leave.fromDate, leave.toDate).length;
  return days <= 1 ? '۱ روز' : `${toPersianDigits(days)} روز`;
}

function entryMs(at: string): number {
  const t = Date.parse(at);
  return Number.isFinite(t) ? t : 0;
}

export function getOpenCheckIn(workDay: WorkDay | undefined | null): AttendanceEntry | undefined {
  if (!workDay?.entries?.length) return undefined;
  const sorted = [...workDay.entries].sort((a, b) => entryMs(a.at) - entryMs(b.at));
  let open: AttendanceEntry | undefined;
  for (const e of sorted) {
    if (e.type === 'check-in') open = e;
    else if (e.type === 'check-out') open = undefined;
  }
  return open;
}

export function computeWorkDayDurationSeconds(workDay: WorkDay | undefined | null, nowIso?: string): number {
  if (!workDay?.entries?.length) return 0;
  const sorted = [...workDay.entries].sort((a, b) => entryMs(a.at) - entryMs(b.at));
  let total = 0;
  let openAt: number | null = null;
  for (const e of sorted) {
    const t = entryMs(e.at);
    if (!t) continue;
    if (e.type === 'check-in') {
      if (openAt === null) openAt = t;
    } else if (e.type === 'check-out' && openAt !== null) {
      total += Math.max(0, Math.floor((t - openAt) / 1000));
      openAt = null;
    }
  }
  if (openAt !== null && nowIso) {
    const now = entryMs(nowIso);
    if (now > openAt) total += Math.floor((now - openAt) / 1000);
  }
  return total;
}

export function effectiveWorkDayStatus(workDay: WorkDay, todayIso = getTodayIsoTehran()): WorkDayStatus {
  const open = getOpenCheckIn(workDay);
  const hasEod = Boolean(String(workDay.eodReport ?? '').trim());
  if (workDay.date > todayIso) return workDay.status === 'closed' ? 'closed' : 'open';
  if (workDay.date === todayIso) {
    if (workDay.status === 'closed' && hasEod && !open) return 'closed';
    if (open || workDay.entries.length > 0) return open ? 'open' : hasEod ? 'closed' : 'incomplete';
    return 'open';
  }
  // روز گذشته
  if (open || !hasEod || workDay.status !== 'closed') return 'incomplete';
  return 'closed';
}

export interface HrTodayOverview {
  todayLabel: string;
  activeMembersCount: number;
  checkedInTodayCount: number;
  currentlyWorkingCount: number;
  notCheckedInTodayCount: number;
  onLeaveTodayCount: number;
  incompleteDaysCount: number;
  pendingLeavesCount: number;
  pendingCorrectionsCount: number;
  totalPendingApprovals: number;
}

export function buildHrTodayOverview(
  members: WorkspaceMember[],
  workDays: WorkDay[],
  leaveRequests: LeaveRequest[],
  corrections: AttendanceCorrectionRequest[],
  todayIso = getTodayIsoTehran(),
): HrTodayOverview {
  const active = members.filter((m) => isMemberEmploymentActive(m));
  const activeIds = new Set(active.map((m) => m.id));
  const todayByMember = new Map(
    workDays.filter((w) => w.date === todayIso && activeIds.has(w.memberId)).map((w) => [w.memberId, w]),
  );
  let checkedInTodayCount = 0;
  let currentlyWorkingCount = 0;
  for (const m of active) {
    const wd = todayByMember.get(m.id);
    if (!wd || wd.entries.length === 0) continue;
    checkedInTodayCount += 1;
    if (getOpenCheckIn(wd)) currentlyWorkingCount += 1;
  }
  const onLeaveToday = new Set(
    leaveRequests
      .filter((l) => l.status === 'approved' && l.fromDate <= todayIso && l.toDate >= todayIso && activeIds.has(l.memberId))
      .map((l) => l.memberId),
  );
  const notCheckedInTodayCount = active.filter((m) => !todayByMember.get(m.id)?.entries.length && !onLeaveToday.has(m.id)).length;
  const incompleteDaysCount = workDays.filter((w) => activeIds.has(w.memberId) && effectiveWorkDayStatus(w, todayIso) === 'incomplete').length;
  const pendingLeavesCount = leaveRequests.filter((l) => l.status === 'pending').length;
  const pendingCorrectionsCount = corrections.filter((c) => c.status === 'pending').length;
  return {
    todayLabel: formatJalaliHuman(todayIso),
    activeMembersCount: active.length,
    checkedInTodayCount,
    currentlyWorkingCount,
    notCheckedInTodayCount,
    onLeaveTodayCount: onLeaveToday.size,
    incompleteDaysCount,
    pendingLeavesCount,
    pendingCorrectionsCount,
    totalPendingApprovals: pendingLeavesCount + pendingCorrectionsCount,
  };
}

export function findLeaveAttendanceOverlaps(leave: LeaveRequest, workDays: WorkDay[]): string[] {
  if (leave.status === 'cancelled' || leave.status === 'rejected') return [];
  const dates = new Set(eachDateInclusive(leave.fromDate, leave.toDate));
  return workDays
    .filter((w) => w.memberId === leave.memberId && dates.has(w.date) && w.entries.length > 0)
    .map((w) => w.date)
    .sort();
}

function ensureIsoDateTime(date: string, timeOrIso: string): string {
  const raw = String(timeOrIso ?? '').trim();
  if (!raw) return '';
  if (raw.includes('T')) return raw;
  const hm = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!hm) return raw;
  const hh = hm[1]!.padStart(2, '0');
  const mm = hm[2]!;
  const ss = hm[3] ?? '00';
  return `${date.slice(0, 10)}T${hh}:${mm}:${ss}+03:30`;
}

export function applyApprovedCorrectionToWorkDay(
  existingWorkDay: WorkDay | undefined,
  correction: AttendanceCorrectionRequest,
  nowIso: string,
  createIdFn: () => string,
): WorkDay {
  const date = correction.date.slice(0, 10);
  const base: WorkDay = existingWorkDay
    ? {
        ...existingWorkDay,
        entries: existingWorkDay.entries.map((e) => ({ ...e })),
      }
    : {
        id: correction.workDayId || createIdFn(),
        memberId: correction.memberId,
        date,
        status: 'open',
        entries: [],
        eodReport: '',
      };

  if (correction.entryId) {
    const idx = base.entries.findIndex((e) => e.id === correction.entryId);
    const proposed =
      correction.proposedCheckIn ||
      correction.proposedCheckOut ||
      (idx >= 0 ? base.entries[idx]!.at : nowIso);
    const at = ensureIsoDateTime(date, proposed);
    if (idx >= 0) {
      base.entries[idx] = { ...base.entries[idx]!, at };
    } else {
      const type: AttendanceEntryType = correction.proposedCheckOut && !correction.proposedCheckIn ? 'check-out' : 'check-in';
      base.entries.push({ id: createIdFn(), type, at });
    }
  } else {
    if (correction.proposedCheckIn) {
      const at = ensureIsoDateTime(date, correction.proposedCheckIn);
      const existingIn = base.entries.find((e) => e.type === 'check-in');
      if (existingIn) existingIn.at = at;
      else base.entries.push({ id: createIdFn(), type: 'check-in', at });
    }
    if (correction.proposedCheckOut) {
      const at = ensureIsoDateTime(date, correction.proposedCheckOut);
      const existingOut = [...base.entries].reverse().find((e) => e.type === 'check-out');
      if (existingOut) existingOut.at = at;
      else base.entries.push({ id: createIdFn(), type: 'check-out', at });
    }
  }

  base.entries.sort((a, b) => entryMs(a.at) - entryMs(b.at));
  if (!getOpenCheckIn(base) && base.eodReport.trim()) base.status = 'closed';
  else if (getOpenCheckIn(base)) base.status = 'open';
  return base;
}
