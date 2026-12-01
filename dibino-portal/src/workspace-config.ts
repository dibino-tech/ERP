import { nowTehran, projectInsight } from './dashboard';
import { createDefaultHrSettings } from './hr-domain';
import type {
  AttendanceCorrectionRequest,
  AttendanceEntry,
  HrSettings,
  LeaveRequest,
  WeeklyWorkDay,
  WorkDay,
} from './hr-domain';
import type {
  CustomerRecord,
  ManualHealth,
  PortalProject,
  WeeklyPulse,
  WorkspaceMember,
  WorkspacePayload,
  WorkspaceSettings,
} from './types';
import { isHttpUrl } from './project-domain';
import type { ProjectPriorityRatings, ProjectStage } from './project-domain';
import { sanitizeHttpUrl, sanitizeLabelColor, sanitizePlainText } from './sanitize';
import {
  ActionSchema,
  AddressSchema,
  AttendanceCorrectionSchema,
  AttendanceEntrySchema,
  HistorySchema,
  LeaveRequestSchema,
  LinkSchema,
  MeetingSchema,
  MilestoneSchema,
  PhaseSchema,
  PulseSchema,
  WeeklyWorkDaySchema,
  WorkDaySchema,
  WORKSPACE_LIMITS,
  repairArray,
} from './workspace-schema';
import { getTodayIsoTehran } from './jalali';
import { ensureProjectOrders } from './project-order';

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  workspaceName: 'اتاق کار تیم',
  workspaceSubtitle: 'فضای کاری پروژه‌ها',
  workspaceBadge: 'پ',
  codePrefix: 'PRJ',
  footerLabel: 'پورتال مدیریت پروژه‌ها',
  driveHint: 'فایل‌ها فقط با لینک امن ذخیره می‌شوند',
};

const VALID_STAGES = new Set<ProjectStage>([
  'prd',
  'pricing',
  'order',
  'in-progress',
  'handover',
  'support',
  'paused',
  'awaiting-payment',
  'completed',
]);

export function stageToStatus(stage: ProjectStage | ''): PortalProject['status'] {
  if (stage === 'completed') return 'done';
  if (stage === 'paused') return 'paused';
  if (stage === '' || stage === 'prd' || stage === 'pricing' || stage === 'order') return 'planning';
  return 'progress';
}

/** پروژه‌های با پیشوند کد CTR قرارداد پشتیبانی‌اند. */
export const isSupportCode = (code: unknown): boolean => String(code ?? '').trim().toUpperCase().split('-')[0] === 'CTR';

/**
 * مرحلهٔ پروژه هنگام خواندن/ذخیره:
 * - مقدار معتبر دست‌نخورده می‌ماند و رشتهٔ خالی یعنی «نامشخص» (عمداً خالی).
 * - اگر مرحله داده نشده یا نامعتبر باشد: کد CTR «پشتیبانی» می‌گیرد و بقیه خالی می‌مانند.
 *   (دیگر بی‌صدا «در حال توسعه» نمی‌گذاریم.)
 */
export function resolveStage(raw: unknown, code: unknown): ProjectStage | '' {
  if (raw === '') return '';
  if (typeof raw === 'string' && VALID_STAGES.has(raw as ProjectStage)) return raw as ProjectStage;
  return isSupportCode(code) ? 'support' : '';
}

const MANUAL_HEALTH = ['', 'green', 'yellow', 'red'] as const;

export function createEmptyWorkspace(): WorkspacePayload {
  return {
    projects: [],
    customers: [],
    members: [],
    pulses: [],
    workDays: [],
    leaveRequests: [],
    attendanceCorrections: [],
    hrSettings: createDefaultHrSettings(),
    labels: [],
    tabColors: { actions: 'orange', meetings: 'copper' },
    settings: { ...DEFAULT_WORKSPACE_SETTINGS },
    updatedAt: new Date().toISOString(),
    revision: 0,
  };
}

/**
 * «نیازمند توجه» با همان منطق داشبورد (projectInsight): سلامت در خطر/بحرانی (دستی یا محاسبه‌شده)،
 * اقدام معوق، مایلستون معوق یا ددلاین نهایی گذشته. پروژهٔ متوقف/تکمیل‌شده/بایگانی حساب نمی‌شود.
 */
export function needsAttention(project: PortalProject, todayIso = getTodayIsoTehran()): boolean {
  if (project.recordStatus === 'archived') return false;
  const now = nowTehran();
  return projectInsight(project, { today: todayIso, now: now.slice(0, 10) === todayIso ? now : `${todayIso}T12:00` }).attention;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;
const txt = (v: unknown, max: number): string => sanitizePlainText(typeof v === 'number' ? String(v) : typeof v === 'string' ? v : '', max);
const dt = (v: unknown): string => {
  const value = typeof v === 'string' ? v.trim() : '';
  return DATE_RE.test(value) ? value : '';
};
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const int = (v: unknown, fallback: number): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
};
const rid = (v: unknown, prefix: string, index: number): string => txt(v, 100) || `${prefix}-${index + 1}`;

function repairNested(rec: Partial<PortalProject>) {
  return {
    phases: repairArray(rec.phases, PhaseSchema, (r, i) => ({
      id: rid(r.id, 'phase', i),
      title: txt(r.title, 200),
      description: txt(r.description, 4000),
      status: oneOf(r.status, ['planned', 'active', 'completed'] as const, 'planned'),
      order: int(r.order, i),
    }), WORKSPACE_LIMITS.phases),
    milestoneDetails: repairArray(rec.milestoneDetails, MilestoneSchema, (r, i) => ({
      id: rid(r.id, 'milestone', i),
      title: txt(r.title, 200),
      output: txt(r.output, 4000),
      customerDeadline: dt(r.customerDeadline),
      developerDeadline: dt(r.developerDeadline),
      actualDeliveryDate: dt(r.actualDeliveryDate),
      status: oneOf(r.status, ['planned', 'in-progress', 'delivered'] as const, 'planned'),
      note: txt(r.note, 4000),
      order: int(r.order, i),
      createdAt: dt(r.createdAt),
      updatedAt: dt(r.updatedAt),
    }), WORKSPACE_LIMITS.milestones),
    actions: repairArray(rec.actions, ActionSchema, (r, i) => ({
      id: rid(r.id, 'action', i),
      title: txt(r.title, 200),
      origin: txt(r.origin, 200),
      assigneeId: txt(r.assigneeId, 100),
      createdAt: dt(r.createdAt),
      deadline: dt(r.deadline),
      completedAt: dt(r.completedAt),
      status: oneOf(r.status, ['open', 'in-progress', 'done', 'cancelled'] as const, 'open'),
      description: txt(r.description, 4000),
    }), WORKSPACE_LIMITS.actions),
    meetings: repairArray(rec.meetings, MeetingSchema, (r, i) => ({
      id: rid(r.id, 'meeting', i),
      title: txt(r.title, 200),
      startsAt: dt(r.startsAt),
      onlineUrl: sanitizeHttpUrl(r.onlineUrl),
      attendees: Array.isArray(r.attendees)
        ? r.attendees.map((a) => txt(a, 100)).filter(Boolean).slice(0, WORKSPACE_LIMITS.attendees)
        : [],
      status: oneOf(r.status, ['scheduled', 'held', 'not-held', 'cancelled'] as const, 'scheduled'),
      outcome: txt(r.outcome, 4000),
      minutesUrl: sanitizeHttpUrl(r.minutesUrl),
      notHeldReason: txt(r.notHeldReason, 1000),
    }), WORKSPACE_LIMITS.meetings),
    assets: repairArray(rec.assets, LinkSchema, (r, i) => ({
      id: rid(r.id, 'asset', i),
      title: txt(r.title, 200),
      url: sanitizeHttpUrl(r.url),
      kind: oneOf(r.kind, ['document', 'drive-file', 'website', 'design', 'other'] as const, 'other'),
      createdAt: dt(r.createdAt),
      description: txt(r.description, 2000),
    }), WORKSPACE_LIMITS.assets),
    addresses: repairArray(rec.addresses, AddressSchema, (r, i) => ({
      id: rid(r.id, 'address', i),
      title: txt(r.title, 200),
      url: sanitizeHttpUrl(r.url),
      credentialId: txt(r.credentialId, 200),
      note: txt(r.note, 2000),
    }), WORKSPACE_LIMITS.addresses),
    history: repairArray(rec.history, HistorySchema, (r, i) => ({
      id: rid(r.id, 'event', i),
      at: dt(r.at),
      title: txt(r.title, 200),
      actor: txt(r.actor, 100),
      description: txt(r.description, 2000),
      source: oneOf(r.source, ['system', 'manual'] as const, 'system'),
    }), WORKSPACE_LIMITS.history),
  };
}

function parseRating(value: unknown): number | null {
  const num = Number(value);
  return Number.isInteger(num) && num >= 1 && num <= 5 ? num : null;
}

function normalizeCustomer(raw: unknown): CustomerRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<CustomerRecord>;
  const id = sanitizePlainText(rec.id, 100);
  const name = sanitizePlainText(rec.name, 140);
  if (!id || !name) return null;
  return {
    id,
    name,
    phone: sanitizePlainText(rec.phone, 40),
    representative: sanitizePlainText(rec.representative, 100),
    notes: sanitizePlainText(rec.notes, 1000),
    status: rec.status === 'archived' ? 'archived' : 'active',
  };
}

function normalizeMember(raw: unknown): WorkspaceMember | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<WorkspaceMember> & { passwordHash?: unknown };
  const id = sanitizePlainText(rec.id, 100);
  const name = sanitizePlainText(rec.name, 100);
  if (!id || !name) return null;
  const cap = rec.weeklyCapacityHours === null || rec.weeklyCapacityHours === undefined || (rec.weeklyCapacityHours as unknown) === '' ? NaN : Number(rec.weeklyCapacityHours);
  const hash = typeof rec.passwordHash === 'string' ? rec.passwordHash.trim() : '';
  const employmentStatus = sanitizePlainText(rec.employmentStatus, 100) || 'فعال';
  const weeklySchedule = repairArray(
    rec.weeklySchedule,
    WeeklyWorkDaySchema,
    (r, i) => ({
      dayOfWeek: Math.min(6, Math.max(0, int(r.dayOfWeek, i))),
      enabled: r.enabled !== false && r.enabled !== 'false',
      startTime: txt(r.startTime, 8),
      endTime: txt(r.endTime, 8),
    }),
    WORKSPACE_LIMITS.weeklyScheduleDays,
  ) as WeeklyWorkDay[];
  const member: WorkspaceMember = {
    id,
    name,
    username: sanitizePlainText(rec.username, 100),
    active: rec.active === false || employmentStatus === 'معلق' || employmentStatus === 'خاتمه‌یافته' ? false : true,
    title: sanitizePlainText(rec.title, 100),
    weeklyCapacityHours: Number.isFinite(cap) && cap >= 0 && cap <= 168 ? Math.round(cap * 10) / 10 : null,
    email: sanitizePlainText(rec.email, 200),
    phone: sanitizePlainText(rec.phone, 40),
    accessLevel: rec.accessLevel === 'admin' || rec.accessLevel === 'editor' || rec.accessLevel === 'viewer' ? rec.accessLevel : '',
    department: sanitizePlainText(rec.department, 100),
    cooperationType: sanitizePlainText(rec.cooperationType, 100),
    employmentStatus,
    startDate: dt(rec.startDate).slice(0, 10),
    notes: sanitizePlainText(rec.notes, 2000),
    weeklySchedule,
  };
  // اگر active صراحتاً false باشد، حفظ می‌شود حتی با وضعیت «فعال».
  if (rec.active === false) member.active = false;
  else if (employmentStatus === 'معلق' || employmentStatus === 'خاتمه‌یافته') member.active = false;
  else if (rec.active === true || rec.active === undefined) member.active = true;
  // هش فقط از دادهٔ ذخیره‌شدهٔ معتبر می‌آید؛ مسیر API قبل از نوشتن از نسخهٔ قبلی ادغام می‌کند.
  if (hash.startsWith('scrypt')) member.passwordHash = hash;
  return member;
}

function normalizeStringList(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value.slice(0, maxItems)) {
    const label = sanitizePlainText(item, maxLen);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push(label);
  }
  return out;
}

function normalizeHrSettings(raw: unknown): HrSettings {
  const defaults = createDefaultHrSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const rec = raw as Partial<HrSettings>;
  const orDefault = (list: string[], fallback: string[]) => (list.length ? list : fallback);
  return {
    positions: orDefault(normalizeStringList(rec.positions, WORKSPACE_LIMITS.hrGroupItems, 100), defaults.positions),
    departments: orDefault(normalizeStringList(rec.departments, WORKSPACE_LIMITS.hrGroupItems, 100), defaults.departments),
    cooperationTypes: orDefault(
      normalizeStringList(rec.cooperationTypes, WORKSPACE_LIMITS.hrGroupItems, 100),
      defaults.cooperationTypes,
    ),
    employmentStatuses: orDefault(
      normalizeStringList(rec.employmentStatuses, WORKSPACE_LIMITS.hrGroupItems, 100),
      defaults.employmentStatuses,
    ),
    leaveTypes: orDefault(normalizeStringList(rec.leaveTypes, WORKSPACE_LIMITS.hrGroupItems, 100), defaults.leaveTypes),
  };
}

function normalizeWorkDays(value: unknown): WorkDay[] {
  const seen = new Set<string>();
  return repairArray(
    value,
    WorkDaySchema,
    (r, i) => ({
      id: rid(r.id, 'wd', i),
      memberId: txt(r.memberId, 100),
      date: dt(r.date).slice(0, 10),
      status: oneOf(r.status, ['open', 'closed', 'incomplete'] as const, 'open'),
      entries: repairArray(
        r.entries,
        AttendanceEntrySchema,
        (e, j) => ({
          id: rid(e.id, 'ent', j),
          type: oneOf(e.type, ['check-in', 'check-out'] as const, 'check-in'),
          at: dt(e.at) || String(e.at ?? ''),
        }),
        WORKSPACE_LIMITS.attendanceEntries,
      ) as AttendanceEntry[],
      eodReport: txt(r.eodReport, 8000),
    }),
    WORKSPACE_LIMITS.workDays,
  ).filter((w) => !seen.has(w.id) && Boolean(seen.add(w.id)));
}

function normalizeLeaveRequests(value: unknown): LeaveRequest[] {
  const seen = new Set<string>();
  return repairArray(
    value,
    LeaveRequestSchema,
    (r, i) => ({
      id: rid(r.id, 'leave', i),
      memberId: txt(r.memberId, 100),
      leaveType: txt(r.leaveType, 100),
      fromDate: dt(r.fromDate).slice(0, 10),
      toDate: dt(r.toDate).slice(0, 10),
      fromTime: txt(r.fromTime, 8),
      toTime: txt(r.toTime, 8),
      status: oneOf(r.status, ['draft', 'pending', 'approved', 'rejected', 'cancelled'] as const, 'draft'),
      memberNote: txt(r.memberNote, 4000),
      managerNote: txt(r.managerNote, 4000),
      reviewerId: txt(r.reviewerId, 100),
      reviewedAt: dt(r.reviewedAt),
      createdAt: dt(r.createdAt),
      updatedAt: dt(r.updatedAt),
    }),
    WORKSPACE_LIMITS.leaveRequests,
  ).filter((x) => !seen.has(x.id) && Boolean(seen.add(x.id)));
}

function normalizeAttendanceCorrections(value: unknown): AttendanceCorrectionRequest[] {
  const seen = new Set<string>();
  return repairArray(
    value,
    AttendanceCorrectionSchema,
    (r, i) => ({
      id: rid(r.id, 'corr', i),
      memberId: txt(r.memberId, 100),
      date: dt(r.date).slice(0, 10),
      workDayId: txt(r.workDayId, 100),
      entryId: txt(r.entryId, 100),
      proposedCheckIn: txt(r.proposedCheckIn, 40),
      proposedCheckOut: txt(r.proposedCheckOut, 40),
      description: txt(r.description, 4000),
      status: oneOf(r.status, ['pending', 'approved', 'rejected'] as const, 'pending'),
      managerNote: txt(r.managerNote, 4000),
      reviewerId: txt(r.reviewerId, 100),
      reviewedAt: dt(r.reviewedAt),
      createdAt: dt(r.createdAt),
      updatedAt: dt(r.updatedAt),
    }),
    WORKSPACE_LIMITS.attendanceCorrections,
  ).filter((x) => !seen.has(x.id) && Boolean(seen.add(x.id)));
}

function normalizePulses(value: unknown): WeeklyPulse[] {
  const seen = new Set<string>();
  return repairArray(value, PulseSchema, (r, i) => ({
    id: rid(r.id, 'pulse', i),
    weekStart: dt(r.weekStart).slice(0, 10),
    projectId: txt(r.projectId, 100),
    health: oneOf(r.health, ['green', 'yellow', 'red'] as const, 'green'),
    note: txt(r.note, 1000),
    author: txt(r.author, 100),
    createdAt: dt(r.createdAt),
    updatedAt: dt(r.updatedAt),
  }), WORKSPACE_LIMITS.pulses).filter((p) => !seen.has(p.id) && Boolean(seen.add(p.id)));
}

/** قرارداد: لینک http(s) (نرمال‌شده) یا متن آزاد مثل نام فایل. */
function agreementValue(v: unknown): string {
  const raw = typeof v === 'string' ? v.trim() : '';
  if (!raw) return '';
  return isHttpUrl(raw) ? sanitizeHttpUrl(raw) : sanitizePlainText(raw, 2048);
}

function normalizeProject(raw: unknown, index: number): PortalProject | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<PortalProject>;
  const id = sanitizePlainText(rec.id, 100);
  const name = sanitizePlainText(rec.name, 160);
  if (!id || !name) return null;

  const stage = resolveStage(rec.stage, rec.code || id);
  const ratingsRaw = (rec.ratings ?? {}) as Partial<ProjectPriorityRatings>;
  const ratings: ProjectPriorityRatings = {
    urgency: parseRating(ratingsRaw.urgency),
    value: parseRating(ratingsRaw.value),
    risk: parseRating(ratingsRaw.risk),
    dependency: parseRating(ratingsRaw.dependency),
  };

  const docs: Partial<PortalProject['keyDocuments']> = rec.keyDocuments ?? {
    prdUrl: '',
    prdStatus: 'undefined',
    agreementUrl: '',
    agreementStatus: 'none',
    driveFolderUrl: '',
  };

  const nested = repairNested(rec);
  const milestoneDetails = nested.milestoneDetails;
  const progress = milestoneDetails.length
    ? Math.round(
        (milestoneDetails.filter((m) => m.status === 'delivered').length / milestoneDetails.length) *
          100,
      )
    : Math.min(100, Math.max(0, Number(rec.progress || 0)));

  const nowIso = new Date().toISOString();
  const toneRaw = Number(rec.tone);
  const tone = Number.isInteger(toneRaw) && toneRaw >= 1 && toneRaw <= 14 ? toneRaw : (index % 14) + 1;

  return {
    id,
    code: sanitizePlainText(rec.code || id, 60),
    name,
    client: sanitizePlainText(rec.client, 140),
    customerId: sanitizePlainText(rec.customerId, 100),
    team: sanitizePlainText(rec.team || rec.department || 'داخلی', 80),
    department: sanitizePlainText(rec.department || rec.team || 'داخلی', 80),
    owner: sanitizePlainText(rec.owner, 100),
    technicalManager: sanitizePlainText(rec.technicalManager, 100),
    stage,
    manualHealth: oneOf(rec.manualHealth, MANUAL_HEALTH, '' as ManualHealth),
    orderStatus: sanitizePlainText(rec.orderStatus, 120),
    status: stageToStatus(stage),
    progress,
    registeredAt: dt(rec.registeredAt),
    finalDeadline: dt(rec.finalDeadline),
    labels: Array.isArray(rec.labels)
      ? rec.labels
          .map((l) => sanitizePlainText(l, 50))
          .filter(Boolean)
          .slice(0, WORKSPACE_LIMITS.labelsPerProject)
      : [],
    initials: sanitizePlainText(rec.initials || name.slice(0, 1), 4),
    tone,
    desc: sanitizePlainText(rec.desc || rec.notes, 2000),
    notes: sanitizePlainText(rec.notes || rec.desc, 2000),
    logoUrl: sanitizeHttpUrl(rec.logoUrl),
    ratings,
    keyDocuments: {
      prdUrl: sanitizeHttpUrl(docs.prdUrl),
      prdStatus: oneOf(docs.prdStatus, ['undefined', 'drafting', 'awaiting-approval', 'approved'] as const, 'undefined'),
      agreementUrl: agreementValue(docs.agreementUrl),
      agreementStatus: oneOf(docs.agreementStatus, ['none', 'sent', 'signed'] as const, 'none'),
      driveFolderUrl: sanitizeHttpUrl(docs.driveFolderUrl),
    },
    phases: nested.phases,
    milestoneDetails,
    actions: nested.actions,
    meetings: nested.meetings,
    assets: nested.assets,
    addresses: nested.addresses,
    history: nested.history,
    order: int(rec.order, index),
    defaultOrder: int(rec.defaultOrder, index),
    recordStatus: rec.recordStatus === 'archived' ? 'archived' : 'active',
    createdAt: dt(rec.createdAt) || nowIso,
    updatedAt: dt(rec.updatedAt) || nowIso,
  };
}

export function normalizeWorkspacePayload(input: unknown): WorkspacePayload {
  const base = createEmptyWorkspace();
  if (!input || typeof input !== 'object') return base;
  const raw = input as Partial<WorkspacePayload>;

  const settingsRaw = raw.settings ?? ({} as Partial<WorkspaceSettings>);
  const settings: WorkspaceSettings = {
    workspaceName: sanitizePlainText(settingsRaw.workspaceName, 80) || base.settings.workspaceName,
    workspaceSubtitle:
      sanitizePlainText(settingsRaw.workspaceSubtitle, 80) || base.settings.workspaceSubtitle,
    workspaceBadge: sanitizePlainText(settingsRaw.workspaceBadge, 4) || base.settings.workspaceBadge,
    codePrefix:
      sanitizePlainText(settingsRaw.codePrefix, 10)
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase() || base.settings.codePrefix,
    footerLabel: sanitizePlainText(settingsRaw.footerLabel, 100) || base.settings.footerLabel,
    driveHint: sanitizePlainText(settingsRaw.driveHint, 120) || base.settings.driveHint,
  };

  const labels = Array.isArray(raw.labels)
    ? raw.labels
        .slice(0, WORKSPACE_LIMITS.labels)
        .filter(
          (item): item is { name: string; color: string } =>
            Boolean(item && typeof item.name === 'string'),
        )
        .map((item) => ({
          name: sanitizePlainText(item.name, 50),
          color: sanitizeLabelColor(item.color),
        }))
        .filter((item) => item.name.length > 0)
    : [];

  const customers = Array.isArray(raw.customers)
    ? raw.customers.slice(0, WORKSPACE_LIMITS.customers).map(normalizeCustomer).filter((c): c is CustomerRecord => c !== null)
    : [];

  const seenMembers = new Set<string>();
  const members = Array.isArray(raw.members)
    ? raw.members
        .slice(0, WORKSPACE_LIMITS.members)
        .map(normalizeMember)
        .filter((m): m is WorkspaceMember => m !== null && !seenMembers.has(m.id) && Boolean(seenMembers.add(m.id)))
    : [];

  const projects = ensureProjectOrders(
    Array.isArray(raw.projects)
      ? raw.projects
          .slice(0, WORKSPACE_LIMITS.projects)
          .map((p, idx) => normalizeProject(p, idx))
          .filter((p): p is PortalProject => p !== null)
      : [],
  );

  return {
    projects,
    customers,
    members,
    pulses: normalizePulses(raw.pulses),
    workDays: normalizeWorkDays(raw.workDays),
    leaveRequests: normalizeLeaveRequests(raw.leaveRequests),
    attendanceCorrections: normalizeAttendanceCorrections(raw.attendanceCorrections),
    hrSettings: normalizeHrSettings(raw.hrSettings),
    labels,
    tabColors: {
      actions: sanitizeLabelColor(raw.tabColors?.actions ?? 'orange'),
      meetings: sanitizeLabelColor(raw.tabColors?.meetings ?? 'copper'),
    },
    settings,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 40) : new Date().toISOString(),
    revision: int(raw.revision, 0),
  };
}

type Keyed = { id: string };
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function mergeById<T extends Keyed>(base: T[], local: T[], remote: T[], conflicts: string[], kind: string): T[] {
  const baseMap = new Map(base.map((x) => [x.id, x]));
  const localMap = new Map(local.map((x) => [x.id, x]));
  const result = new Map(remote.map((x) => [x.id, x]));
  const order = remote.map((x) => x.id);
  for (const item of local) {
    const before = baseMap.get(item.id);
    const theirs = result.get(item.id);
    if (!before) {
      if (!theirs) {
        result.set(item.id, item);
        order.push(item.id);
      }
      continue;
    }
    if (same(before, item)) continue; // تغییر محلی ندارد
    if (!theirs) {
      conflicts.push(`${kind}:${item.id}`); // دیگری حذفش کرده و ما ویرایشش کرده‌ایم
      continue;
    }
    if (same(before, theirs)) result.set(item.id, item);
    else if (!same(theirs, item)) conflicts.push(`${kind}:${item.id}`);
  }
  for (const before of base) {
    if (localMap.has(before.id)) continue; // ما حذف نکرده‌ایم
    const theirs = result.get(before.id);
    if (theirs && same(before, theirs)) result.delete(before.id);
    else if (theirs) conflicts.push(`${kind}:${before.id}`);
  }
  return order.filter((key, i) => order.indexOf(key) === i && result.has(key)).map((key) => result.get(key) as T);
}

/**
 * ادغام سه‌طرفه در سطح موجودیت (پروژه، مشتری، برچسب، تنظیمات).
 * base = نسخه‌ای که کاربر از سرور گرفته بود، local = نسخهٔ ویرایش‌شدهٔ کاربر،
 * remote = نسخهٔ فعلی سرور. تغییراتی که هر دو طرف روی یک موجودیت داده‌اند
 * «تعارض» برگردانده می‌شوند و نسخهٔ سرور برای آن موجودیت حفظ می‌شود.
 */
export function mergeWorkspaces(
  base: WorkspacePayload,
  local: WorkspacePayload,
  remote: WorkspacePayload,
): { merged: WorkspacePayload; conflicts: string[] } {
  const conflicts: string[] = [];
  const labelKey = (l: { name: string; color: string }) => ({ ...l, id: l.name });
  const labels = mergeById(
    base.labels.map(labelKey),
    local.labels.map(labelKey),
    remote.labels.map(labelKey),
    conflicts,
    'label',
  ).map(({ name, color }) => ({ name, color }));
  const pick = <T>(b: T, l: T, r: T, key: string): T => {
    if (same(b, l)) return r;
    if (same(b, r) || same(l, r)) return l;
    conflicts.push(key);
    return r;
  };
  return {
    merged: {
      ...remote,
      projects: mergeById(base.projects, local.projects, remote.projects, conflicts, 'project'),
      customers: mergeById(base.customers, local.customers, remote.customers, conflicts, 'customer'),
      members: mergeById(base.members ?? [], local.members ?? [], remote.members ?? [], conflicts, 'member'),
      pulses: mergeById(base.pulses ?? [], local.pulses ?? [], remote.pulses ?? [], conflicts, 'pulse'),
      workDays: mergeById(base.workDays ?? [], local.workDays ?? [], remote.workDays ?? [], conflicts, 'workDay'),
      leaveRequests: mergeById(base.leaveRequests ?? [], local.leaveRequests ?? [], remote.leaveRequests ?? [], conflicts, 'leave'),
      attendanceCorrections: mergeById(
        base.attendanceCorrections ?? [],
        local.attendanceCorrections ?? [],
        remote.attendanceCorrections ?? [],
        conflicts,
        'correction',
      ),
      labels,
      tabColors: pick(base.tabColors, local.tabColors, remote.tabColors, 'tabColors'),
      settings: pick(base.settings, local.settings, remote.settings, 'settings'),
      hrSettings: pick(base.hrSettings, local.hrSettings, remote.hrSettings, 'hrSettings'),
      revision: remote.revision,
    },
    conflicts,
  };
}
