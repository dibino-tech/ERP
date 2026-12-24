import { formatJalaliHuman, getTodayIsoTehran, toLatinDigits, toPersianDigits } from './jalali';
import type { Option } from './labels';

/** روزهای هفته به ترتیب تقویم ایران: ۰ = شنبه تا ۶ = جمعه */
export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const WEEKDAY_ORDER: readonly WeekdayIndex[] = [0, 1, 2, 3, 4, 5, 6];

export const WEEKDAY_LABELS: Record<WeekdayIndex, string> = {
  0: 'شنبه',
  1: 'یکشنبه',
  2: 'دوشنبه',
  3: 'سه‌شنبه',
  4: 'چهارشنبه',
  5: 'پنجشنبه',
  6: 'جمعه',
};

export const WEEKDAY_SHORT: Record<WeekdayIndex, string> = {
  0: 'ش',
  1: 'ی',
  2: 'د',
  3: 'س',
  4: 'چ',
  5: 'پ',
  6: 'ج',
};

/** الگوی ساعت کاری یک روز از هفته برای همکار (بخش ۴.۳ PRD). */
export interface WeeklyWorkDay {
  dayOfWeek: WeekdayIndex;
  working: boolean;
  /** قالب HH:mm به وقت تهران */
  startTime: string;
  /** قالب HH:mm به وقت تهران؛ باید بعد از startTime باشد */
  endTime: string;
}

export type WorkDayStatus = 'in-progress' | 'closed' | 'incomplete';
export type AttendanceEntryType = 'check-in' | 'check-out';
export type AttendanceEntrySource = 'self' | 'approved-correction' | 'manager';

/** رکورد تردد ورود/خروج (بخش ۵.۳ PRD). */
export interface AttendanceEntry {
  id: string;
  type: AttendanceEntryType;
  /** YYYY-MM-DDTHH:mm:ss به وقت تهران */
  at: string;
  source: AttendanceEntrySource;
  note: string;
}

/** روز کاری برای هر همکار در هر تاریخ یکتاست (بخش ۵.۲ PRD). */
export interface WorkDay {
  id: string;
  memberId: string;
  /** YYYY-MM-DD به وقت تهران */
  date: string;
  status: WorkDayStatus;
  entries: AttendanceEntry[];
  /** گزارش متنی بلند پایان روز؛ برای بستن روز اجباری است */
  eodReport: string;
  eodSubmittedAt: string;
  updatedAt: string;
}

export type CorrectionStatus = 'pending' | 'approved' | 'rejected';
/** نوع درخواست: اصلاح ساعت تردد یا ابطال (حذف پس از تأیید مدیریت) یک رکورد تردد ثبت‌شده به‌اشتباه. */
export type CorrectionKind = 'correction' | 'cancellation';

export const CORRECTION_KIND_LABELS: Record<CorrectionKind, string> = {
  correction: 'اصلاح تردد',
  cancellation: 'ابطال تردد',
};

/** درخواست اصلاح تردد (بخش ۵.۴ PRD). */
export interface AttendanceCorrectionRequest {
  id: string;
  memberId: string;
  /** تاریخ روز کاری مورد نظر (YYYY-MM-DD) */
  date: string;
  workDayId: string;
  entryId: string;
  /** نوع درخواست؛ دادهٔ قدیمی بدون این فیلد «اصلاح» است. */
  kind?: CorrectionKind;
  /** نوع رکورد هدف هنگام ثبت درخواست (برای نگهداری سابقه پس از حذف رکورد). */
  targetEntryType?: AttendanceEntryType | '';
  /** زمان رکورد هدف هنگام ثبت درخواست (YYYY-MM-DDTHH:mm:ss) برای نگهداری سابقه پس از حذف رکورد. */
  targetEntryAt?: string;
  description: string;
  /** ساعت پیشنهادی ورود (HH:mm یا خالی) */
  proposedCheckIn: string;
  /** ساعت پیشنهادی خروج (HH:mm یا خالی) */
  proposedCheckOut: string;
  status: CorrectionStatus;
  reviewerId: string;
  reviewedAt: string;
  managerNote: string;
  createdAt: string;
  updatedAt: string;
}

export type LeaveStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';

/** درخواست مرخصی (بخش ۶.۲ PRD). */
export interface LeaveRequest {
  id: string;
  memberId: string;
  leaveType: string;
  /** YYYY-MM-DD */
  fromDate: string;
  /** YYYY-MM-DD؛ شامل این روز */
  toDate: string;
  fullDay: boolean;
  /** HH:mm وقتی fullDay=false */
  fromTime: string;
  /** HH:mm وقتی fullDay=false */
  toTime: string;
  memberNote: string;
  status: LeaveStatus;
  reviewerId: string;
  reviewedAt: string;
  managerNote: string;
  createdAt: string;
  updatedAt: string;
}

/** گزینهٔ تنظیمات قابل مدیریت برای ماژول منابع انسانی (بخش ۱۴.۲ PRD). */
export interface HrOptionItem {
  id: string;
  label: string;
  order: number;
  active: boolean;
  isDefault: boolean;
}

export interface HrSettings {
  positions: HrOptionItem[];
  departments: HrOptionItem[];
  cooperationTypes: HrOptionItem[];
  employmentStatuses: HrOptionItem[];
  leaveTypes: HrOptionItem[];
}

export type HrOptionGroupKey = keyof HrSettings;

export const HR_GROUP_LABELS: Record<HrOptionGroupKey, string> = {
  positions: 'سمت‌ها',
  departments: 'بخش‌ها',
  cooperationTypes: 'نوع همکاری',
  employmentStatuses: 'وضعیت همکاری',
  leaveTypes: 'انواع مرخصی',
};

export const WORK_DAY_STATUS_LABELS: Record<WorkDayStatus, string> = {
  'in-progress': 'در جریان',
  closed: 'بسته‌شده',
  incomplete: 'ناقص',
};

export const CORRECTION_STATUS_LABELS: Record<CorrectionStatus, string> = {
  pending: 'در انتظار تأیید',
  approved: 'تأییدشده',
  rejected: 'ردشده',
};

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  draft: 'پیش‌نویس',
  pending: 'در انتظار تأیید',
  approved: 'تأییدشده',
  rejected: 'ردشده',
  cancelled: 'لغوشده',
};

export const ENTRY_TYPE_LABELS: Record<AttendanceEntryType, string> = {
  'check-in': 'ورود',
  'check-out': 'خروج',
};

export const ENTRY_SOURCE_LABELS: Record<AttendanceEntrySource, string> = {
  self: 'ثبت خود فرد',
  'approved-correction': 'اصلاح تأییدشده',
  manager: 'ثبت مدیریت',
};

function makeOptions(prefix: string, labels: readonly string[], defaultLabel?: string): HrOptionItem[] {
  return labels.map((label, idx) => ({
    id: `${prefix}-${idx + 1}`,
    label,
    order: idx,
    active: true,
    isDefault: label === defaultLabel,
  }));
}

/** مقادیر اولیهٔ پیشنهادی تنظیمات منابع انسانی مطابق بخش ۱۴.۳ سند PRD. */
export function createDefaultHrSettings(): HrSettings {
  return {
    positions: makeOptions('pos', ['مدیر تیم', 'طراح محصول', 'مدیر فنی', 'برنامه‌نویس']),
    departments: makeOptions('dep', [
      'برنامه‌نویسی',
      'سایت',
      'سئو',
      'طراحی محصول',
      'مدیریت',
      'مالی',
      'منابع انسانی',
      'تضمین کیفیت',
    ]),
    cooperationTypes: makeOptions('coop', ['پروژه‌ای', 'پارت‌تایم', 'فول‌تایم'], 'فول‌تایم'),
    employmentStatuses: makeOptions('emp', ['فعال', 'معلق', 'خاتمه‌یافته'], 'فعال'),
    leaveTypes: makeOptions('leave', ['استحقاقی', 'استعلاجی', 'بدون حقوق', 'ساعتی'], 'استحقاقی'),
  };
}

/** الگوی پیش‌فرض ساعت کاری هفتگی (شنبه تا چهارشنبه ۹–۱۸، پنجشنبه ۹–۱۴، جمعه تعطیل). */
export function createDefaultWeeklySchedule(): WeeklyWorkDay[] {
  return WEEKDAY_ORDER.map((dayOfWeek) => {
    if (dayOfWeek === 6) return { dayOfWeek, working: false, startTime: '', endTime: '' };
    if (dayOfWeek === 5) return { dayOfWeek, working: true, startTime: '09:00', endTime: '14:00' };
    return { dayOfWeek, working: true, startTime: '09:00', endTime: '18:00' };
  });
}

/** الگوی پارت‌تایم پیشنهادی (شنبه، دوشنبه، چهارشنبه ۹–۱۷). */
export function createPartTimeWeeklySchedule(): WeeklyWorkDay[] {
  return WEEKDAY_ORDER.map((dayOfWeek) => {
    if (dayOfWeek === 0 || dayOfWeek === 2 || dayOfWeek === 4) {
      return { dayOfWeek, working: true, startTime: '09:00', endTime: '17:00' };
    }
    return { dayOfWeek, working: false, startTime: '', endTime: '' };
  });
}

export function createEmptyWeeklySchedule(): WeeklyWorkDay[] {
  return WEEKDAY_ORDER.map((dayOfWeek) => ({ dayOfWeek, working: false, startTime: '', endTime: '' }));
}

export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * یکسان‌سازی ساعت واردشده: اعداد فارسی/عربی به لاتین، جداکنندهٔ «:» یا «٫» یا «.» به «:» و صفر پیشرو
 * (مثلاً «۹:۵» → «09:05»). اگر قالب ساعت نباشد، همان متن (تمیزشده) برگردانده می‌شود تا اعتبارسنجی خطا بدهد.
 */
export function normalizeTimeInput(value: string): string {
  const latin = toLatinDigits(String(value ?? ''))
    .replace(/[\u200c\u200f\u200e\s]/g, '')
    .replace(/[：٫.]/g, ':');
  const m = latin.match(/^(\d{1,2}):(\d{1,2})$/);
  return m ? `${m[1]!.padStart(2, '0')}:${m[2]!.padStart(2, '0')}` : latin;
}

export function timeToMinutes(hhmm: string): number | null {
  const m = normalizeTimeInput(hhmm).match(TIME_RE);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function calculateDayMinutes(day: WeeklyWorkDay): number {
  if (!day.working) return 0;
  const s = timeToMinutes(day.startTime);
  const e = timeToMinutes(day.endTime);
  if (s === null || e === null || e <= s) return 0;
  return e - s;
}

export function calculateWeeklyScheduleHours(schedule: WeeklyWorkDay[]): number {
  const mins = schedule.reduce((sum, d) => sum + calculateDayMinutes(d), 0);
  return Math.round((mins / 60) * 10) / 10;
}

/** زمان کنونی به وقت تهران با ثانیه (YYYY-MM-DDTHH:mm:ss) برای تایمر دقیق و ثبت تردد. */
export function nowTehranIsoSeconds(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Tehran',
  }).formatToParts(now);
  const p = (t: Intl.DateTimeFormatPartTypes) => parts.find((x) => x.type === t)?.value ?? '00';
  const hh = p('hour') === '24' ? '00' : p('hour');
  return `${p('year')}-${p('month')}-${p('day')}T${hh}:${p('minute')}:${p('second')}`;
}

/** اندیس روز هفته در تقویم ایران (۰=شنبه .. ۶=جمعه) برای تاریخ YYYY-MM-DD. */
export function getPersianWeekdayIndex(isoDate: string): WeekdayIndex {
  const m = isoDate.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 0;
  const jsDay = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
  return ((jsDay + 1) % 7) as WeekdayIndex;
}

function parseLocalTimestampSeconds(ts: string): number | null {
  const m = ts.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const ms = Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6] ?? '0'),
  );
  return Math.floor(ms / 1000);
}

/** آخرین ورود باز (ورودی که بعدش خروج ثبت نشده) در یک روز کاری. */
export function getOpenCheckIn(day: WorkDay | null | undefined): AttendanceEntry | null {
  if (!day || day.entries.length === 0) return null;
  const sorted = [...day.entries].sort((a, b) => a.at.localeCompare(b.at));
  const last = sorted[sorted.length - 1];
  return last && last.type === 'check-in' ? last : null;
}

/** جمع مدت حضور در یک روز کاری به ثانیه (در صورت ارسال nowIso، بازهٔ باز جاری هم اضافه می‌شود). */
export function computeWorkDayDurationSeconds(day: WorkDay, nowIso?: string): number {
  const sorted = [...day.entries].sort((a, b) => a.at.localeCompare(b.at));
  let total = 0;
  let openStart: number | null = null;
  for (const entry of sorted) {
    const sec = parseLocalTimestampSeconds(entry.at);
    if (sec === null) continue;
    if (entry.type === 'check-in') {
      // ورودِ بدون خروجِ قبلی (مثلاً پس از ابطال یک خروج) ناقص است و در مدت حضور لحاظ نمی‌شود؛ بازهٔ بعدی از ورود جدید شروع می‌شود.
      openStart = sec;
    } else if (entry.type === 'check-out') {
      if (openStart !== null) {
        if (sec > openStart) total += sec - openStart;
        openStart = null;
      }
    }
  }
  if (openStart !== null && nowIso) {
    const nowSec = parseLocalTimestampSeconds(nowIso);
    if (nowSec !== null && nowSec > openStart) total += nowSec - openStart;
  }
  return total;
}

/** مدت بازهٔ حضور جاری به ثانیه (از لحظهٔ آخرین ورود باز). */
export function computeCurrentIntervalSeconds(day: WorkDay | null | undefined, nowIso: string): number {
  const open = getOpenCheckIn(day);
  if (!open) return 0;
  const start = parseLocalTimestampSeconds(open.at);
  const nowSec = parseLocalTimestampSeconds(nowIso);
  if (start === null || nowSec === null || nowSec <= start) return 0;
  return nowSec - start;
}

/** وضعیت واقعی روز کاری با در نظر گرفتن تاریخ امروز (بخش ۵.۲ PRD). */
export function effectiveWorkDayStatus(day: WorkDay, todayIso = getTodayIsoTehran()): WorkDayStatus {
  if (day.status === 'closed' && day.eodReport.trim() && !getOpenCheckIn(day)) return 'closed';
  if (day.date < todayIso) return 'incomplete';
  return day.status === 'incomplete' ? 'incomplete' : 'in-progress';
}

export function formatDurationClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return toPersianDigits(
    `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
  );
}

export function formatDurationHuman(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const totalMins = Math.floor(clamped / 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0 && m === 0) return 'کمتر از ۱ دقیقه';
  if (h === 0) return `${toPersianDigits(m)} دقیقه`;
  if (m === 0) return `${toPersianDigits(h)} ساعت`;
  return `${toPersianDigits(h)} ساعت و ${toPersianDigits(m)} دقیقه`;
}

export function formatTimeShort(isoOrTime: string): string {
  if (!isoOrTime) return '—';
  const m = isoOrTime.match(/(\d{2}:\d{2})/);
  return m ? toPersianDigits(m[1]!) : toPersianDigits(isoOrTime);
}

/** تعداد روزهای تقویمی یک مرخصی (شامل روز ابتدا و انتها). */
export function countLeaveDays(fromDate: string, toDate: string): number {
  const a = fromDate.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const b = toDate.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!a || !b) return 0;
  const start = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const end = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  if (end < start) return 0;
  return Math.floor((end - start) / 86_400_000) + 1;
}

export function leaveDurationLabel(
  leave: Pick<LeaveRequest, 'fromDate' | 'toDate' | 'fullDay' | 'fromTime' | 'toTime'>,
): string {
  if (!leave.fullDay) {
    const s = timeToMinutes(leave.fromTime);
    const e = timeToMinutes(leave.toTime);
    if (s !== null && e !== null && e > s) {
      return `ساعتی (${formatTimeShort(leave.fromTime)} تا ${formatTimeShort(leave.toTime)} · ${formatDurationHuman((e - s) * 60)})`;
    }
    return 'ساعتی';
  }
  const days = countLeaveDays(leave.fromDate, leave.toDate);
  if (days <= 0) return '—';
  return days === 1 ? '۱ روز کامل' : `${toPersianDigits(days)} روز کامل`;
}

export function leaveCoversDate(leave: LeaveRequest, isoDate: string): boolean {
  const d = isoDate.slice(0, 10);
  return Boolean(leave.fromDate && leave.toDate && d >= leave.fromDate.slice(0, 10) && d <= leave.toDate.slice(0, 10));
}

/** تاریخ‌هایی که مرخصی با حضور ثبت‌شدهٔ همان همکار هم‌پوشانی دارد (هشدار بخش ۶.۳ PRD). */
export function findLeaveAttendanceOverlaps(
  leave: Pick<LeaveRequest, 'memberId' | 'fromDate' | 'toDate'>,
  workDays: WorkDay[],
): string[] {
  if (!leave.memberId || !leave.fromDate || !leave.toDate) return [];
  const from = leave.fromDate.slice(0, 10);
  const to = leave.toDate.slice(0, 10);
  return workDays
    .filter((wd) => wd.memberId === leave.memberId && wd.entries.length > 0 && wd.date >= from && wd.date <= to)
    .map((wd) => wd.date)
    .sort();
}

/** اعمال درخواست اصلاح تردد تأییدشده روی روز کاری (بخش ۵.۵ PRD). */
export function applyApprovedCorrectionToWorkDay(
  existing: WorkDay | undefined,
  correction: AttendanceCorrectionRequest,
  nowIso: string,
  newId: () => string,
): WorkDay {
  const date = correction.date.slice(0, 10);
  const base: WorkDay = existing
    ? structuredClone(existing)
    : {
        id: correction.workDayId || newId(),
        memberId: correction.memberId,
        date,
        status: 'in-progress',
        entries: [],
        eodReport: '',
        eodSubmittedAt: '',
        updatedAt: nowIso,
      };

  const sorted = [...base.entries].sort((a, b) => a.at.localeCompare(b.at));
  const checkInTime = normalizeTimeInput(correction.proposedCheckIn);
  const checkOutTime = normalizeTimeInput(correction.proposedCheckOut);
  const note = `اصلاح تأییدشده: ${correction.description.slice(0, 120)}`;

  if (checkInTime && TIME_RE.test(checkInTime)) {
    const targetAt = `${date}T${checkInTime}:00`;
    const targetEntry =
      (correction.entryId ? sorted.find((e) => e.id === correction.entryId && e.type === 'check-in') : undefined) ??
      sorted.find((e) => e.type === 'check-in');
    if (targetEntry) {
      targetEntry.at = targetAt;
      targetEntry.source = 'approved-correction';
      targetEntry.note = note;
    } else {
      sorted.push({
        id: newId(),
        type: 'check-in',
        at: targetAt,
        source: 'approved-correction',
        note,
      });
    }
  }

  if (checkOutTime && TIME_RE.test(checkOutTime)) {
    const targetAt = `${date}T${checkOutTime}:00`;
    const targetEntry =
      (correction.entryId ? sorted.find((e) => e.id === correction.entryId && e.type === 'check-out') : undefined) ??
      [...sorted].reverse().find((e) => e.type === 'check-out');
    if (targetEntry) {
      targetEntry.at = targetAt;
      targetEntry.source = 'approved-correction';
      targetEntry.note = note;
    } else {
      sorted.push({
        id: newId(),
        type: 'check-out',
        at: targetAt,
        source: 'approved-correction',
        note,
      });
    }
  }

  sorted.sort((a, b) => a.at.localeCompare(b.at));
  base.entries = sorted;
  base.updatedAt = nowIso;
  if (base.eodReport.trim() && !getOpenCheckIn(base)) {
    base.status = 'closed';
  }
  return base;
}

export function correctionKindOf(c: Pick<AttendanceCorrectionRequest, 'kind'>): CorrectionKind {
  return c.kind === 'cancellation' ? 'cancellation' : 'correction';
}

/**
 * اعمال ابطال تردد تأییدشده: فقط رکورد هدف از ترددهای فعال حذف می‌شود.
 * گزارش پایان روز، مرخصی و سایر داده‌ها دست نمی‌خورند. مدت حضور و وضعیت روز از ترددهای معتبر باقی‌مانده محاسبه می‌شود
 * (ورود/خروجِ بی‌جفت در محاسبه لحاظ نمی‌شود). اگر روز پس از حذف نه تردد دارد و نه گزارش پایان روز، `null` برمی‌گردد.
 */
export function applyApprovedCancellationToWorkDay(
  existing: WorkDay | undefined,
  correction: AttendanceCorrectionRequest,
  nowIso: string,
): WorkDay | null {
  if (!existing) return null;
  const base: WorkDay = structuredClone(existing);
  base.entries = base.entries.filter((e) => e.id !== correction.entryId);
  base.updatedAt = nowIso;
  if (base.entries.length === 0 && !base.eodReport.trim()) return null;
  if (base.status === 'closed' && (getOpenCheckIn(base) || !base.eodReport.trim())) {
    // پس از حذف، روزِ بسته‌شده دیگر کامل نیست: برای بررسی مدیریت «ناقص» می‌شود.
    base.status = 'incomplete';
  }
  return base;
}

/** ساخت گزینه‌های Combobox از تنظیمات HR: گزینه‌های فعال + حفظ مقدار قدیمی غیرفعال (بخش ۱۴.۴ PRD). */
export function hrGroupOptions(items: HrOptionItem[], currentValue?: string): Option[] {
  const ordered = [...items].sort((a, b) => a.order - b.order);
  const active = ordered.filter((x) => x.active).map((x) => ({ value: x.label, label: x.label }));
  const trimmed = (currentValue ?? '').trim();
  if (trimmed && !active.some((o) => o.value === trimmed)) {
    const inactive = ordered.find((x) => x.label === trimmed);
    active.push({
      value: trimmed,
      label: inactive ? `${trimmed} (غیرفعال)` : trimmed,
    });
  }
  return active;
}

export function defaultHrOptionLabel(items: HrOptionItem[]): string {
  const ordered = [...items].filter((x) => x.active).sort((a, b) => a.order - b.order);
  return ordered.find((x) => x.isDefault)?.label ?? ordered[0]?.label ?? '';
}

/** خلاصهٔ متنی کوتاه از ساعت کاری هفتگی همکار (برای کارت‌ها و پرونده). */
export function summarizeWeeklySchedule(schedule: WeeklyWorkDay[]): string {
  const working = schedule.filter((d) => d.working && d.startTime && d.endTime);
  if (working.length === 0) return 'برنامه ثبت نشده';
  const totalHours = calculateWeeklyScheduleHours(schedule);
  return `${toPersianDigits(working.length)} روز · ${toPersianDigits(totalHours)} ساعت/هفته`;
}

export interface HrTodayOverview {
  todayIso: string;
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
  members: Array<{ id: string; active: boolean; employmentStatus?: string }>,
  workDays: WorkDay[],
  leaveRequests: LeaveRequest[],
  corrections: AttendanceCorrectionRequest[],
  todayIso = getTodayIsoTehran(),
): HrTodayOverview {
  const activeMembers = members.filter(
    (m) => m.active && m.employmentStatus !== 'معلق' && m.employmentStatus !== 'خاتمه‌یافته',
  );
  const activeIds = new Set(activeMembers.map((m) => m.id));

  const todayDays = workDays.filter((wd) => wd.date === todayIso && activeIds.has(wd.memberId) && wd.entries.length > 0);
  const checkedInMemberIds = new Set(todayDays.map((wd) => wd.memberId));
  const currentlyWorkingCount = todayDays.filter((wd) => Boolean(getOpenCheckIn(wd))).length;

  const onLeaveTodayIds = new Set(
    leaveRequests
      .filter((lr) => lr.status === 'approved' && activeIds.has(lr.memberId) && leaveCoversDate(lr, todayIso))
      .map((lr) => lr.memberId),
  );

  const notCheckedInTodayCount = activeMembers.filter(
    (m) => !checkedInMemberIds.has(m.id) && !onLeaveTodayIds.has(m.id),
  ).length;

  const incompleteDaysCount = workDays.filter(
    (wd) => activeIds.has(wd.memberId) && effectiveWorkDayStatus(wd, todayIso) === 'incomplete',
  ).length;

  const pendingLeavesCount = leaveRequests.filter((lr) => lr.status === 'pending').length;
  const pendingCorrectionsCount = corrections.filter((c) => c.status === 'pending').length;

  return {
    todayIso,
    todayLabel: formatJalaliHuman(todayIso),
    activeMembersCount: activeMembers.length,
    checkedInTodayCount: checkedInMemberIds.size,
    currentlyWorkingCount,
    notCheckedInTodayCount,
    onLeaveTodayCount: onLeaveTodayIds.size,
    incompleteDaysCount,
    pendingLeavesCount,
    pendingCorrectionsCount,
    totalPendingApprovals: pendingLeavesCount + pendingCorrectionsCount,
  };
}

/** آیا وضعیت همکاری این عضو اجازهٔ ورود و فعالیت در سامانه را می‌دهد؟ (بخش ۴.۲ PRD) */
export function isMemberEmploymentActive(
  member: { active?: boolean; employmentStatus?: string } | null | undefined,
): boolean {
  if (!member) return true;
  if (member.active === false) return false;
  const st = (member.employmentStatus ?? '').trim();
  return st !== 'معلق' && st !== 'خاتمه‌یافته';
}

/** بازه‌های ورود و خروج جفت‌شده برای نمایش گرافیکی نوار تایم‌لاین روز کاری. */
export interface AttendanceInterval {
  checkIn: AttendanceEntry;
  checkOut: AttendanceEntry | null;
  /** دقیقه از ابتدای روز (۰ تا ۱۴۴۰) */
  startMinute: number;
  /** دقیقه از ابتدای روز (۰ تا ۱۴۴۰) */
  endMinute: number;
  durationSeconds: number;
  active: boolean;
}

function isoTimeToMinuteOfDay(ts: string): number | null {
  const m = ts.trim().match(/T(\d{2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function workDayIntervals(day: WorkDay | null | undefined, nowIso?: string): AttendanceInterval[] {
  if (!day || day.entries.length === 0) return [];
  const sorted = [...day.entries].sort((a, b) => a.at.localeCompare(b.at));
  const out: AttendanceInterval[] = [];
  let currentIn: AttendanceEntry | null = null;
  for (const entry of sorted) {
    if (entry.type === 'check-in') {
      if (currentIn) {
        const sm = isoTimeToMinuteOfDay(currentIn.at) ?? 0;
        out.push({ checkIn: currentIn, checkOut: null, startMinute: sm, endMinute: sm, durationSeconds: 0, active: false });
      }
      currentIn = entry;
    } else if (entry.type === 'check-out') {
      if (currentIn) {
        const s = parseLocalTimestampSeconds(currentIn.at) ?? 0;
        const e = parseLocalTimestampSeconds(entry.at) ?? s;
        const sm = isoTimeToMinuteOfDay(currentIn.at) ?? 0;
        const em = isoTimeToMinuteOfDay(entry.at) ?? sm;
        out.push({
          checkIn: currentIn,
          checkOut: entry,
          startMinute: sm,
          endMinute: Math.max(sm, em),
          durationSeconds: Math.max(0, e - s),
          active: false,
        });
        currentIn = null;
      }
    }
  }
  if (currentIn) {
    const s = parseLocalTimestampSeconds(currentIn.at) ?? 0;
    const e = nowIso ? (parseLocalTimestampSeconds(nowIso) ?? s) : s;
    const sm = isoTimeToMinuteOfDay(currentIn.at) ?? 0;
    const em = nowIso ? (isoTimeToMinuteOfDay(nowIso) ?? sm) : sm;
    out.push({
      checkIn: currentIn,
      checkOut: null,
      startMinute: sm,
      endMinute: Math.max(sm, em),
      durationSeconds: Math.max(0, e - s),
      active: Boolean(nowIso),
    });
  }
  return out;
}

/** ۷ تاریخ میلادی (YYYY-MM-DD) هفتهٔ جاری ایران از شنبه تا جمعه شامل تاریخ ورودی. */
export function currentIranWeekDates(todayIso = getTodayIsoTehran()): string[] {
  const m = todayIso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return [];
  const baseMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const weekdayIdx = getPersianWeekdayIndex(todayIso);
  const satMs = baseMs - weekdayIdx * 86_400_000;
  return WEEKDAY_ORDER.map((offset) => {
    const d = new Date(satMs + offset * 86_400_000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  });
}

export type WeeklyDayState = 'working' | 'closed' | 'incomplete' | 'on-leave' | 'absent' | 'upcoming' | 'off';

export interface WeeklyHoursDayItem {
  date: string;
  dayOfWeek: WeekdayIndex;
  weekdayLabel: string;
  weekdayShort: string;
  isToday: boolean;
  isFuture: boolean;
  plannedMinutes: number;
  workedMinutes: number;
  state: WeeklyDayState;
}

export interface WeeklyHoursSummary {
  weekStart: string;
  weekEnd: string;
  days: WeeklyHoursDayItem[];
  totalWorkedMinutes: number;
  totalPlannedWeekMinutes: number;
  plannedToDateMinutes: number;
  /** مثبت = اضافه‌کار/جلوتر از برنامه تا امروز، منفی = کسری نسبت به برنامه تا امروز */
  deltaToDateMinutes: number;
  weekProgressPct: number;
  hasSchedule: boolean;
}

export function buildWeeklyHoursSummary(
  member: { id: string; weeklySchedule?: WeeklyWorkDay[]; weeklyCapacityHours?: number | null },
  workDays: WorkDay[],
  leaveRequests: LeaveRequest[],
  todayIso = getTodayIsoTehran(),
  nowIso = nowTehranIsoSeconds(),
): WeeklyHoursSummary {
  const dates = currentIranWeekDates(todayIso);
  const schedule = member.weeklySchedule ?? [];
  const hasSchedule = schedule.some((d) => d.working && d.startTime && d.endTime);
  const byDate = new Map(workDays.filter((wd) => wd.memberId === member.id).map((wd) => [wd.date, wd]));
  const approvedLeaves = leaveRequests.filter((l) => l.memberId === member.id && l.status === 'approved');

  const days: WeeklyHoursDayItem[] = dates.map((date, idx) => {
    const dayOfWeek = idx as WeekdayIndex;
    const isToday = date === todayIso;
    const isFuture = date > todayIso;
    const shift = schedule.find((s) => s.dayOfWeek === dayOfWeek);
    const plannedMinutes = shift ? calculateDayMinutes(shift) : 0;
    const wd = byDate.get(date);
    const hasOpen = Boolean(getOpenCheckIn(wd));
    const workedSeconds = wd ? computeWorkDayDurationSeconds(wd, isToday && hasOpen ? nowIso : undefined) : 0;
    const workedMinutes = Math.floor(workedSeconds / 60);
    const onFullLeave = approvedLeaves.some((l) => l.fullDay && leaveCoversDate(l, date));

    let state: WeeklyDayState = 'off';
    if (onFullLeave && workedMinutes === 0) state = 'on-leave';
    else if (wd) {
      const st = effectiveWorkDayStatus(wd, todayIso);
      if (st === 'incomplete') state = 'incomplete';
      else if (st === 'closed') state = 'closed';
      else state = 'working';
    } else if (plannedMinutes > 0) {
      state = isFuture ? 'upcoming' : isToday ? 'upcoming' : 'absent';
    }

    return {
      date,
      dayOfWeek,
      weekdayLabel: WEEKDAY_LABELS[dayOfWeek],
      weekdayShort: WEEKDAY_SHORT[dayOfWeek],
      isToday,
      isFuture,
      plannedMinutes,
      workedMinutes,
      state,
    };
  });

  const totalWorkedMinutes = days.reduce((sum, d) => sum + d.workedMinutes, 0);
  const scheduledWeekMinutes = days.reduce((sum, d) => sum + d.plannedMinutes, 0);
  const totalPlannedWeekMinutes =
    scheduledWeekMinutes > 0
      ? scheduledWeekMinutes
      : member.weeklyCapacityHours && member.weeklyCapacityHours > 0
        ? Math.round(member.weeklyCapacityHours * 60)
        : 0;

  const plannedToDateMinutes = days
    .filter((d) => !d.isFuture && d.state !== 'on-leave')
    .reduce((sum, d) => sum + d.plannedMinutes, 0);

  const deltaToDateMinutes = plannedToDateMinutes > 0 ? totalWorkedMinutes - plannedToDateMinutes : 0;
  const weekProgressPct =
    totalPlannedWeekMinutes > 0 ? Math.min(100, Math.round((totalWorkedMinutes / totalPlannedWeekMinutes) * 100)) : 0;

  return {
    weekStart: dates[0] ?? todayIso,
    weekEnd: dates[6] ?? todayIso,
    days,
    totalWorkedMinutes,
    totalPlannedWeekMinutes,
    plannedToDateMinutes,
    deltaToDateMinutes,
    weekProgressPct,
    hasSchedule,
  };
}


export type TodayPresenceStatus = 'online' | 'offline';

export interface TodayPresenceItem {
  memberId: string;
  name: string;
  /** 'online' وقتی ورود باز دارد؛ 'offline' وقتی امروز حضور داشته و خروج زده است */
  status: TodayPresenceStatus;
  /** جمع مدت حضور امروز تا لحظهٔ محاسبه به ثانیه (شامل بازهٔ باز جاری برای افراد آنلاین) */
  totalSeconds: number;
  /** زمان آخرین ورود باز به وقت تهران (YYYY-MM-DDTHH:mm:ss) برای افراد آنلاین؛ در غیر این صورت null */
  activeCheckInAt: string | null;
}

export interface TodayPresencePayload {
  /** تاریخ امروز به وقت تهران (YYYY-MM-DD) */
  date: string;
  /** زمان سرور به وقت تهران (YYYY-MM-DDTHH:mm:ss) */
  serverNow: string;
  items: TodayPresenceItem[];
}

/** نمایش کوتاه مدت حضور به‌صورت HH:MM با ارقام فارسی (برای افراد خارج‌شده در امروز). */
export function formatDurationShort(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const totalMins = Math.floor(clamped / 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return toPersianDigits(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
}

/**
 * فهرست حضور امروز (بر مبنای تاریخ تهران) برای نمایش زنده در سایدبار:
 * - آنلاین‌ها (دارای ورود باز) با وضعیت 'online' و جمع مدت حضور تا همین لحظه
 * - خارج‌شده‌های امروز (دارای تردد امروز ولی بدون ورود باز) با وضعیت 'offline'
 */
export function buildTodayPresenceList(
  members: ReadonlyArray<{ id: string; name: string }>,
  workDays: ReadonlyArray<WorkDay>,
  now = new Date(),
): TodayPresencePayload {
  const date = getTodayIsoTehran(now);
  const serverNow = nowTehranIsoSeconds(now);
  const memberById = new Map(members.map((m) => [m.id, m]));
  const byMember = new Map<string, { item: TodayPresenceItem; updatedAt: string }>();

  for (const wd of workDays) {
    if (wd.date !== date || !wd.entries || wd.entries.length === 0) continue;
    const member = memberById.get(wd.memberId);
    if (!member) continue;

    const open = getOpenCheckIn(wd);
    const status: TodayPresenceStatus = open ? 'online' : 'offline';
    const totalSeconds = open
      ? computeWorkDayDurationSeconds(wd, serverNow)
      : computeWorkDayDurationSeconds(wd);

    const candidate: TodayPresenceItem = {
      memberId: member.id,
      name: member.name,
      status,
      totalSeconds,
      activeCheckInAt: open ? open.at : null,
    };

    const existing = byMember.get(member.id);
    if (
      !existing ||
      (existing.item.status !== 'online' && candidate.status === 'online') ||
      (existing.item.status === candidate.status && wd.updatedAt > existing.updatedAt)
    ) {
      byMember.set(member.id, { item: candidate, updatedAt: wd.updatedAt });
    }
  }

  const items = [...byMember.values()]
    .map((entry) => entry.item)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'online' ? -1 : 1;
      if (b.totalSeconds !== a.totalSeconds) return b.totalSeconds - a.totalSeconds;
      return a.name.localeCompare(b.name, 'fa');
    });

  return { date, serverNow, items };
}
