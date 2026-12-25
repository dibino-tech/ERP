/**
 * منطق خالص اعلان‌های Push (بدون وابستگی به سرور، Mongo یا web-push) تا قابل تست باشد.
 *
 * دو منبع رویداد داریم:
 *  1. diffWorkspaceEvents: مقایسهٔ نسخهٔ قبل و بعد از هر ذخیره (اقدام کاربر) → اعلان فوری.
 *  2. collectDueReminders: یادآورهای زمانی که زمان‌بند سمت سرور هر دقیقه حساب می‌کند.
 *
 * گیرنده‌ها «کلید گیرنده» هستند: شناسهٔ عضو تیم (members[].id) یا برای حساب‌های env بدون عضو، `user:<username>`.
 */
import type { ErpMeeting } from './erp-domain';
import { getPersianWeekdayIndex, isMemberEmploymentActive } from './hr-domain';
import type { AttendanceCorrectionRequest, LeaveRequest } from './hr-domain';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from './jalali';
import type { ProjectAction } from './project-domain';
import type { PortalProject, WorkspaceMember, WorkspacePayload } from './types';

export const NOTIFICATION_CATEGORIES = ['actions', 'deadlines', 'projects', 'meetings', 'hr', 'vault', 'payslips'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_CATEGORY_INFO: Record<NotificationCategory, { label: string; description: string }> = {
  actions: { label: 'اقدام‌های من', description: 'اقدام جدیدی که به شما سپرده شد، تغییر وضعیت یا مهلت اقدام‌هایتان و انجام اقدام‌ها در پروژه‌های شما' },
  deadlines: { label: 'مهلت‌ها', description: 'یادآور مهلت فردا و امروز، و اقدام عقب‌افتاده؛ مهلت مایلستون‌های پروژه‌های شما' },
  projects: { label: 'پروژه‌های فعال', description: 'سپردن پروژه به شما، تغییر وضعیت/مرحله/ددلاین نهایی و گزارش هفتگی جدید' },
  meetings: { label: 'جلسات و تقویم', description: 'دعوت به جلسه، تغییر یا لغو جلسه و یادآور ۱۵ دقیقه قبل از شروع' },
  hr: { label: 'منابع انسانی', description: 'درخواست مرخصی/اصلاح تردد (برای مدیر)، نتیجهٔ بررسی، ابطال تردد و یادآور گزارش پایان روز' },
  vault: { label: 'گاوصندوق', description: 'وقتی به یک اعتبارنامه به شما دسترسی داده می‌شود' },
  payslips: { label: 'فیش حقوقی', description: 'وقتی فیش حقوقی ماهانه شما توسط مدیر تأیید و منتشر می‌شود' },
};

export type NotificationPreferences = Record<NotificationCategory, boolean>;

export function defaultNotificationPreferences(): NotificationPreferences {
  return Object.fromEntries(NOTIFICATION_CATEGORIES.map((c) => [c, true])) as NotificationPreferences;
}

export function normalizeNotificationPreferences(raw: unknown): NotificationPreferences {
  const out = defaultNotificationPreferences();
  if (raw && typeof raw === 'object') {
    for (const c of NOTIFICATION_CATEGORIES) {
      const v = (raw as Record<string, unknown>)[c];
      if (typeof v === 'boolean') out[c] = v;
    }
  }
  return out;
}

export interface NotificationPayload {
  title: string;
  body: string;
  /** مسیر داخل اپ (همیشه با / شروع می‌شود تا در پنجرهٔ نصب‌شده باز شود). */
  url: string;
  /** اعلان‌های هم‌تگ روی هم جایگزین می‌شوند. */
  tag: string;
}

export interface NotificationEvent {
  category: NotificationCategory;
  recipients: string[];
  payload: NotificationPayload;
  /** برای یادآورهای زمانی: کلید یکتا تا هیچ یادآوری دوبار (حتی بعد از ری‌استارت) ارسال نشود. */
  dedupeKey?: string;
  urgent?: boolean;
}

export interface NotificationActor {
  /** کلید گیرندهٔ انجام‌دهنده؛ خودش از کار خودش اعلان نمی‌گیرد. */
  recipientKey: string;
  name: string;
}

/* ---------------------------------------------------------------- helpers */

function norm(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u200c\u200d\u200e\u200f]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** ارجاع به عضو (شناسه، نام کاربری یا نام) → شناسهٔ عضو؛ خالی اگر پیدا نشود. */
export function memberIdFor(ref: unknown, members: WorkspaceMember[]): string {
  const n = norm(ref);
  if (!n) return '';
  const byId = members.find((m) => norm(m.id) === n);
  if (byId) return byId.id;
  const byUser = members.find((m) => m.username && norm(m.username) === n);
  if (byUser) return byUser.id;
  const byName = members.find((m) => norm(m.name) === n);
  return byName ? byName.id : '';
}

function memberName(id: string, members: WorkspaceMember[]): string {
  return members.find((m) => m.id === id)?.name || 'یک همکار';
}

function uniq(list: string[]): string[] {
  return [...new Set(list.filter(Boolean))];
}

export const pathForProject = (id: string, tab?: string): string =>
  `/projects/${encodeURIComponent(id)}${tab ? `?tab=${tab}` : ''}`;

const ACTION_STATUS_FA: Record<ProjectAction['status'], string> = {
  open: 'باز',
  'in-progress': 'در حال انجام',
  done: 'انجام شد',
  cancelled: 'لغو شد',
};

const PROJECT_STATUS_FA: Record<PortalProject['status'], string> = {
  progress: 'در حال اجرا',
  attention: 'نیازمند توجه',
  planning: 'برنامه‌ریزی',
  done: 'تمام‌شده',
  paused: 'متوقف',
};

function dateFa(iso: string): string {
  return iso ? formatJalaliHuman(iso.slice(0, 10)) : '';
}

const isOpenAction = (a: ProjectAction) => a.status === 'open' || a.status === 'in-progress';

/** اعضای اصلی پروژه: مالک و مدیر فنی. */
function projectLeads(p: PortalProject, members: WorkspaceMember[]): string[] {
  return uniq([memberIdFor(p.owner, members), memberIdFor(p.technicalManager, members)]);
}

/** همه کسانی که پروژه برایشان مهم است: مالک، مدیر فنی و مسئولان اقدام‌های باز. */
function projectTeam(p: PortalProject, members: WorkspaceMember[]): string[] {
  return uniq([
    ...projectLeads(p, members),
    ...p.actions.filter(isOpenAction).map((a) => memberIdFor(a.assigneeId, members)),
  ]);
}

function meetingMemberIds(m: ErpMeeting, members: WorkspaceMember[]): string[] {
  return uniq(m.attendees.filter((a) => a.kind === 'member').map((a) => memberIdFor(a.memberId, members)));
}

function meetingUrl(m: ErpMeeting): string {
  return m.projectId ? pathForProject(m.projectId, 'meetings') : '/meetings';
}

function meetingWhen(m: Pick<ErpMeeting, 'date' | 'startTime'>): string {
  return [dateFa(m.date), m.startTime].filter(Boolean).join(' ساعت ');
}

/* ------------------------------------------------- workspace diff → events */

/**
 * رویدادهای اعلان ناشی از یک ذخیره. انجام‌دهنده از فهرست گیرنده‌ها حذف می‌شود.
 * @param adminRecipients کلید گیرندهٔ مدیران سامانه (برای درخواست‌های منابع انسانی)
 */
export function diffWorkspaceEvents(
  prev: WorkspacePayload,
  next: WorkspacePayload,
  actor: NotificationActor,
  adminRecipients: string[],
): NotificationEvent[] {
  const members = next.members ?? [];
  const events: NotificationEvent[] = [];
  const push = (e: NotificationEvent) => events.push(e);
  const by = actor.name ? ` · توسط ${actor.name}` : '';

  /* ---- پروژه‌ها و اقدام‌ها ---- */
  const prevProjects = new Map(prev.projects.map((p) => [p.id, p]));
  for (const p of next.projects) {
    if (p.recordStatus !== 'active') continue;
    const pp = prevProjects.get(p.id);

    if (!pp || pp.recordStatus !== 'active') {
      if (!pp) {
        push({
          category: 'projects',
          recipients: projectLeads(p, members),
          payload: { title: 'پروژهٔ جدید به شما سپرده شد', body: `${p.name}${by}`, url: pathForProject(p.id), tag: `project:${p.id}` },
        });
      }
    } else {
      const newOwner = memberIdFor(p.owner, members);
      if (newOwner && newOwner !== memberIdFor(pp.owner, members)) {
        push({ category: 'projects', recipients: [newOwner], payload: { title: 'شما مالک پروژه شدید', body: `${p.name}${by}`, url: pathForProject(p.id), tag: `project:${p.id}:owner` } });
      }
      const newTm = memberIdFor(p.technicalManager, members);
      if (newTm && newTm !== memberIdFor(pp.technicalManager, members)) {
        push({ category: 'projects', recipients: [newTm], payload: { title: 'شما مدیر فنی پروژه شدید', body: `${p.name}${by}`, url: pathForProject(p.id), tag: `project:${p.id}:tm` } });
      }
      const changes: string[] = [];
      if (p.status !== pp.status) changes.push(`وضعیت: ${PROJECT_STATUS_FA[p.status] ?? p.status}`);
      if (p.stage !== pp.stage && p.stage) changes.push(`مرحله: ${p.stage}`);
      if (p.finalDeadline !== pp.finalDeadline && p.finalDeadline) changes.push(`ددلاین نهایی: ${dateFa(p.finalDeadline)}`);
      if (changes.length > 0) {
        push({
          category: 'projects',
          recipients: projectTeam(p, members),
          payload: { title: `تغییر در پروژهٔ ${p.name}`, body: `${changes.join(' · ')}${by}`, url: pathForProject(p.id), tag: `project:${p.id}:change` },
        });
      }
    }

    const prevActions = new Map((pp?.actions ?? []).map((a) => [a.id, a]));
    const leads = projectLeads(p, members);
    for (const a of p.actions) {
      const pa = prevActions.get(a.id);
      const assignee = memberIdFor(a.assigneeId, members);
      const url = pathForProject(p.id, 'actions');
      const tag = `action:${p.id}:${a.id}`;
      const assignedNow = assignee && (!pa || memberIdFor(pa.assigneeId, members) !== assignee);
      if (assignedNow && isOpenAction(a)) {
        const due = a.deadline ? ` · مهلت ${dateFa(a.deadline)}` : '';
        push({ category: 'actions', recipients: [assignee], payload: { title: 'اقدام جدید برای شما', body: `${a.title} — ${p.name}${due}${by}`, url, tag } });
        continue;
      }
      if (!pa) continue;
      if (a.status !== pa.status) {
        push({
          category: 'actions',
          recipients: [assignee],
          payload: { title: `اقدام شما: ${ACTION_STATUS_FA[a.status] ?? a.status}`, body: `${a.title} — ${p.name}${by}`, url, tag },
        });
        if (a.status === 'done') {
          push({
            category: 'actions',
            recipients: leads.filter((id) => id !== assignee),
            payload: { title: 'اقدام انجام شد', body: `${a.title} — ${p.name} · ${assignee ? memberName(assignee, members) : actor.name}`, url, tag: `${tag}:done` },
          });
        }
      } else if (a.deadline !== pa.deadline && isOpenAction(a)) {
        push({
          category: 'actions',
          recipients: [assignee],
          payload: { title: 'مهلت اقدام تغییر کرد', body: `${a.title} — ${a.deadline ? dateFa(a.deadline) : 'بدون مهلت'}${by}`, url, tag },
        });
      }
    }

    // جلسات قدیمی داخل پروژه (حاضران به‌صورت متن/شناسه)
    const prevPm = new Set((pp?.meetings ?? []).map((m) => m.id));
    for (const m of p.meetings) {
      if (prevPm.has(m.id) || m.status !== 'scheduled') continue;
      push({
        category: 'meetings',
        recipients: uniq(m.attendees.map((x) => memberIdFor(x, members))),
        payload: { title: 'دعوت به جلسه', body: `${m.title || 'جلسه'} — ${p.name}${m.startsAt ? ` · ${dateFa(m.startsAt)}` : ''}${by}`, url: pathForProject(p.id, 'meetings'), tag: `pmeeting:${m.id}` },
      });
    }
  }

  /* ---- گزارش هفتگی (Pulse) ---- */
  const prevPulses = new Set((prev.pulses ?? []).map((x) => x.id));
  const projectsById = new Map(next.projects.map((p) => [p.id, p]));
  for (const pulse of next.pulses ?? []) {
    if (prevPulses.has(pulse.id)) continue;
    const p = projectsById.get(pulse.projectId);
    if (!p || p.recordStatus !== 'active') continue;
    push({
      category: 'projects',
      recipients: projectLeads(p, members),
      payload: { title: `گزارش هفتگی ${p.name}`, body: `${pulse.note || 'گزارش جدید ثبت شد'}${by}`.slice(0, 180), url: pathForProject(p.id), tag: `pulse:${pulse.id}` },
    });
  }

  /* ---- جلسات یکپارچه ---- */
  const today = getTodayIsoTehran();
  const prevMeetings = new Map((prev.erpMeetings ?? []).map((m) => [m.id, m]));
  const nextMeetingIds = new Set((next.erpMeetings ?? []).map((m) => m.id));
  const invitedSeries = new Set<string>();
  const sortedNext = [...(next.erpMeetings ?? [])].sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
  for (const m of sortedNext) {
    if (m.manualStatus || (m.date && m.date < today)) continue;
    const pm = prevMeetings.get(m.id);
    const attendees = meetingMemberIds(m, members);
    if (!pm) {
      const seriesKey = m.seriesId ? `series:${m.seriesId}` : `one:${m.id}`;
      if (invitedSeries.has(seriesKey)) continue;
      invitedSeries.add(seriesKey);
      const recurring = m.scheduleMode === 'recurring' ? ` · دوره‌ای (${m.recurrencePattern || 'تکرارشونده'})` : '';
      push({
        category: 'meetings',
        recipients: attendees,
        payload: { title: 'دعوت به جلسه', body: `${m.title} · ${meetingWhen(m)}${recurring}${by}`, url: meetingUrl(m), tag: `meeting:${m.seriesId || m.id}` },
      });
      continue;
    }
    const prevAttendees = new Set(meetingMemberIds(pm, members));
    const added = attendees.filter((id) => !prevAttendees.has(id));
    if (added.length > 0) {
      push({ category: 'meetings', recipients: added, payload: { title: 'دعوت به جلسه', body: `${m.title} · ${meetingWhen(m)}${by}`, url: meetingUrl(m), tag: `meeting:${m.id}` } });
    }
    const moved = m.date !== pm.date || m.startTime !== pm.startTime;
    const placeChanged = m.location !== pm.location || m.onlineUrl !== pm.onlineUrl || m.deliveryMode !== pm.deliveryMode;
    if (moved || placeChanged) {
      push({
        category: 'meetings',
        recipients: attendees.filter((id) => prevAttendees.has(id)),
        payload: {
          title: moved ? 'زمان جلسه تغییر کرد' : 'محل/لینک جلسه تغییر کرد',
          body: `${m.title} · ${meetingWhen(m)}${by}`,
          url: meetingUrl(m),
          tag: `meeting:${m.id}`,
        },
      });
    }
  }
  const cancelledSeries = new Set<string>();
  for (const pm of prev.erpMeetings ?? []) {
    if (nextMeetingIds.has(pm.id) || pm.manualStatus || (pm.date && pm.date < today)) continue;
    const seriesKey = pm.seriesId ? `series:${pm.seriesId}` : `one:${pm.id}`;
    if (cancelledSeries.has(seriesKey)) continue;
    cancelledSeries.add(seriesKey);
    push({
      category: 'meetings',
      recipients: meetingMemberIds(pm, members),
      payload: { title: 'جلسه لغو شد', body: `${pm.title} · ${meetingWhen(pm)}${by}`, url: '/meetings', tag: `meeting:${pm.seriesId || pm.id}` },
    });
  }

  /* ---- منابع انسانی ---- */
  const prevLeaves = new Map((prev.leaveRequests ?? []).map((l) => [l.id, l]));
  for (const l of next.leaveRequests ?? []) {
    const pl = prevLeaves.get(l.id);
    if (l.status === 'pending' && (!pl || pl.status !== 'pending')) {
      push({
        category: 'hr',
        recipients: adminRecipients,
        payload: { title: 'درخواست مرخصی جدید', body: `${memberName(l.memberId, members)} · ${leaveRange(l)}`, url: '/hr?tab=team', tag: `leave:${l.id}` },
      });
    } else if (pl && pl.status === 'pending' && (l.status === 'approved' || l.status === 'rejected')) {
      push({
        category: 'hr',
        recipients: [memberIdFor(l.memberId, members) || l.memberId],
        payload: {
          title: l.status === 'approved' ? 'مرخصی شما تأیید شد' : 'مرخصی شما رد شد',
          body: `${leaveRange(l)}${l.managerNote ? ` · ${l.managerNote}` : ''}`,
          url: '/hr?tab=leaves',
          tag: `leave:${l.id}`,
        },
      });
    }
  }

  const prevCorrections = new Map((prev.attendanceCorrections ?? []).map((c) => [c.id, c]));
  for (const c of next.attendanceCorrections ?? []) {
    const pc = prevCorrections.get(c.id);
    const label = correctionLabel(c);
    if (c.status === 'pending' && (!pc || pc.status !== 'pending')) {
      push({
        category: 'hr',
        recipients: adminRecipients,
        payload: { title: `درخواست ${label} جدید`, body: `${memberName(c.memberId, members)} · ${dateFa(c.date)}`, url: '/hr?tab=team', tag: `correction:${c.id}` },
      });
    } else if (pc && pc.status === 'pending' && (c.status === 'approved' || c.status === 'rejected')) {
      const approved = c.status === 'approved';
      const title = c.kind === 'cancellation'
        ? approved ? 'ابطال تردد شما تأیید شد' : 'درخواست ابطال تردد شما رد شد'
        : approved ? 'اصلاح تردد شما تأیید شد' : 'درخواست اصلاح تردد شما رد شد';
      push({
        category: 'hr',
        recipients: [memberIdFor(c.memberId, members) || c.memberId],
        payload: { title, body: `${dateFa(c.date)}${c.managerNote ? ` · ${c.managerNote}` : ''}`, url: '/hr?tab=corrections', tag: `correction:${c.id}` },
      });
    }
  }

  /* ---- گاوصندوق ---- */
  const prevGrants = new Set((prev.vaultGrants ?? []).map((g) => g.id));
  const creds = new Map((next.vaultCredentials ?? []).map((c) => [c.id, c]));
  for (const g of next.vaultGrants ?? []) {
    if (prevGrants.has(g.id)) continue;
    const cred = creds.get(g.credentialId);
    push({
      category: 'vault',
      recipients: [memberIdFor(g.memberId, members) || g.memberId],
      payload: { title: 'دسترسی جدید در گاوصندوق', body: `${cred?.title ?? 'یک اعتبارنامه'}${by}`, url: '/vault', tag: `vault:${g.credentialId}` },
    });
  }

  return finalizeEvents(events, actor.recipientKey);
}

function leaveRange(l: LeaveRequest): string {
  const from = dateFa(l.fromDate);
  const to = l.toDate && l.toDate !== l.fromDate ? ` تا ${dateFa(l.toDate)}` : '';
  const hours = !l.fullDay && l.fromTime && l.toTime ? ` (${l.fromTime}–${l.toTime})` : '';
  return `${l.leaveType ? `${l.leaveType} · ` : ''}${from}${to}${hours}`;
}

function correctionLabel(c: AttendanceCorrectionRequest): string {
  return c.kind === 'cancellation' ? 'ابطال تردد' : 'اصلاح تردد';
}

/** حذف انجام‌دهنده و رویدادهای بی‌گیرنده. */
export function finalizeEvents(events: NotificationEvent[], actorKey: string): NotificationEvent[] {
  return events
    .map((e) => ({ ...e, recipients: uniq(e.recipients).filter((r) => r !== actorKey) }))
    .filter((e) => e.recipients.length > 0);
}

/* ------------------------------------------------------ time-based reminders */

/** ایران از ۱۴۰۱ ساعت تابستانی ندارد؛ وقت تهران همیشه UTC+03:30 است. */
const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;

/** «YYYY-MM-DD» و «HH:mm» به وقت تهران → میلی‌ثانیهٔ مطلق. */
export function tehranToEpoch(date: string, time = '00:00'): number | null {
  const d = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const t = time.match(/^(\d{2}):(\d{2})/);
  if (!d || !t) return null;
  return Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2])) - TEHRAN_OFFSET_MS;
}

function parseStartsAt(value: string): number | null {
  const v = value.trim();
  if (!/[T ]\d{2}:\d{2}/.test(v)) return null; // فقط تاریخ، بدون ساعت → یادآور ۱۵ دقیقه‌ای ندارد
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(v)) {
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? ms : null;
  }
  const m = v.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  return m ? tehranToEpoch(m[1]!, m[2]!) : null;
}

function addDays(iso: string, days: number): string {
  const ms = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) + days * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** ساعت ارسال یادآورهای روزانهٔ مهلت (وقت تهران). */
export const DEADLINE_REMINDER_TIME = '09:00';
export const MEETING_REMINDER_MINUTES = 15;
export const EOD_FALLBACK_TIME = '17:30';
/** یادآوری که پنجره‌اش (مثلاً به‌خاطر خاموشی سرور) گذشته باشد دیگر ارسال نمی‌شود. */
const DAILY_WINDOW_MS = 6 * 60 * 60 * 1000;
const EOD_WINDOW_MS = 4 * 60 * 60 * 1000;

const inWindow = (now: number, start: number | null, windowMs: number) => start !== null && now >= start && now < start + windowMs;

/**
 * یادآورهایی که «الان» باید ارسال شوند. هر کدام dedupeKey دارد؛ لایهٔ ارسال آن را در Mongo ثبت می‌کند
 * تا با تیک‌های بعدی یا ری‌استارت دوباره ارسال نشود.
 */
export function collectDueReminders(ws: WorkspacePayload, now: Date = new Date()): NotificationEvent[] {
  const t = now.getTime();
  const members = ws.members ?? [];
  const today = getTodayIsoTehran(now);
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);
  const events: NotificationEvent[] = [];
  const dailyStart = tehranToEpoch(today, DEADLINE_REMINDER_TIME);
  const dailyDue = inWindow(t, dailyStart, DAILY_WINDOW_MS);

  for (const p of ws.projects) {
    if (p.recordStatus !== 'active' || p.status === 'done' || p.status === 'paused') continue;
    if (dailyDue) {
      for (const a of p.actions) {
        if (!isOpenAction(a) || !a.deadline) continue;
        const assignee = memberIdFor(a.assigneeId, members);
        if (!assignee) continue;
        const d = a.deadline.slice(0, 10);
        const url = pathForProject(p.id, 'actions');
        const tag = `action:${p.id}:${a.id}`;
        if (d === tomorrow) {
          events.push({ category: 'deadlines', recipients: [assignee], dedupeKey: `due-tomorrow:${p.id}:${a.id}:${d}`, payload: { title: 'مهلت اقدام فردا است', body: `${a.title} — ${p.name}`, url, tag } });
        } else if (d === today) {
          events.push({ category: 'deadlines', recipients: [assignee], dedupeKey: `due-today:${p.id}:${a.id}:${d}`, payload: { title: 'مهلت اقدام امروز است', body: `${a.title} — ${p.name}`, url, tag } });
        } else if (d === yesterday) {
          events.push({ category: 'deadlines', recipients: [assignee], dedupeKey: `overdue:${p.id}:${a.id}:${d}`, payload: { title: 'اقدام عقب افتاد', body: `${a.title} — ${p.name} · مهلت ${dateFa(d)} گذشت`, url, tag }, urgent: true });
        }
      }
      for (const ms of p.milestoneDetails) {
        if (ms.status === 'delivered') continue;
        const d = (ms.developerDeadline || ms.customerDeadline).slice(0, 10);
        if (d !== tomorrow) continue;
        events.push({
          category: 'deadlines',
          recipients: projectLeads(p, members),
          dedupeKey: `milestone-tomorrow:${p.id}:${ms.id}:${d}`,
          payload: { title: 'مهلت مایلستون فردا است', body: `${ms.title} — ${p.name}`, url: pathForProject(p.id, 'milestones'), tag: `milestone:${p.id}:${ms.id}` },
        });
      }
    }
    // جلسات داخل پروژه
    for (const m of p.meetings) {
      if (m.status !== 'scheduled' || !m.startsAt) continue;
      const start = parseStartsAt(m.startsAt);
      if (!inWindow(t, start === null ? null : start - MEETING_REMINDER_MINUTES * 60000, MEETING_REMINDER_MINUTES * 60000)) continue;
      events.push({
        category: 'meetings',
        recipients: uniq(m.attendees.map((x) => memberIdFor(x, members))),
        dedupeKey: `pmeeting-soon:${p.id}:${m.id}:${m.startsAt}`,
        urgent: true,
        payload: { title: `جلسه تا ${MEETING_REMINDER_MINUTES} دقیقهٔ دیگر`, body: `${m.title || 'جلسه'} — ${p.name}`, url: pathForProject(p.id, 'meetings'), tag: `pmeeting:${m.id}` },
      });
    }
  }

  // جلسات یکپارچه: ۱۵ دقیقه قبل از شروع
  for (const m of ws.erpMeetings ?? []) {
    if (m.manualStatus || m.seriesStopped) continue;
    const start = tehranToEpoch(m.date, m.startTime);
    if (!inWindow(t, start === null ? null : start - MEETING_REMINDER_MINUTES * 60000, MEETING_REMINDER_MINUTES * 60000)) continue;
    const place = m.deliveryMode === 'online' ? 'آنلاین' : m.location;
    events.push({
      category: 'meetings',
      recipients: uniq([...meetingMemberIds(m, members), memberIdFor(m.createdBy, members)]),
      dedupeKey: `meeting-soon:${m.id}:${m.date}T${m.startTime}`,
      urgent: true,
      payload: { title: `جلسه ساعت ${toPersianDigits(m.startTime)}`, body: `${m.title}${place ? ` · ${place}` : ''}`, url: meetingUrl(m), tag: `meeting:${m.id}` },
    });
  }

  // یادآور گزارش پایان روز: کسی که امروز ورود زده ولی گزارش پایان روز نفرستاده، در پایان ساعت کاری‌اش
  const weekday = getPersianWeekdayIndex(today);
  for (const wd of ws.workDays ?? []) {
    if (wd.date !== today || wd.entries.length === 0 || wd.status === 'closed' || wd.eodSubmittedAt || wd.eodReport.trim()) continue;
    const member = members.find((m) => m.id === wd.memberId);
    if (!member || !isMemberEmploymentActive(member)) continue;
    const day = member.weeklySchedule?.find((d) => d.dayOfWeek === weekday);
    const end = day?.working && day.endTime ? day.endTime : EOD_FALLBACK_TIME;
    if (!inWindow(t, tehranToEpoch(today, end), EOD_WINDOW_MS)) continue;
    events.push({
      category: 'hr',
      recipients: [member.id],
      dedupeKey: `eod:${member.id}:${today}`,
      payload: { title: 'گزارش پایان روز', body: 'ساعت کاری امروز تمام شد؛ خروج و گزارش پایان روز را ثبت کنید.', url: '/hr?tab=my-day', tag: `eod:${today}` },
    });
  }

  return events.filter((e) => e.recipients.length > 0);
}

export function buildPayslipPublishedEvent(input: {
  memberId: string;
  year: number;
  month: number;
  monthName: string;
}): NotificationEvent {
  const yearFa = toPersianDigits(input.year);
  return {
    category: 'payslips',
    recipients: [input.memberId],
    urgent: true,
    payload: {
      title: `فیش حقوقی ${input.monthName} ${yearFa} منتشر شد`,
      body: `فیش حقوقی شما برای ${input.monthName} ${yearFa} توسط مدیر تأیید و در لوپ منتشر شد.`,
      url: `/payslips?year=${input.year}&month=${input.month}`,
      tag: `payslip-${input.memberId}-${input.year}-${String(input.month).padStart(2, '0')}`,
    },
  };
}
