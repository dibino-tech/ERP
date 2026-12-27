import { nowTehran, projectInsight } from './dashboard';
import {
  createDefaultRoles,
  DEFAULT_MEMBER_PERMISSIONS,
  findRoleById,
  findRoleByName,
  normalizeRoles,
  SYSTEM_ADMIN_ROLE_ID,
  SYSTEM_ADMIN_ROLE_NAME,
} from './roles';
import type { RoleDefinition } from './roles';
import { createDefaultModuleSettings } from './erp-domain';
import type { ErpMeeting, ModuleSettings, VaultAccessGrant, VaultCredential } from './erp-domain';
import {
  createDefaultHrSettings,
  normalizeTimeInput,
  TIME_RE,
  WEEKDAY_ORDER,
} from './hr-domain';
import type {
  AttendanceCorrectionRequest,
  HrOptionItem,
  HrSettings,
  LeaveRequest,
  WeekdayIndex,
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
import { ensureProjectOrders } from './project-order';
import { sanitizeHttpUrl, sanitizeLabelColor, sanitizePlainText } from './sanitize';
import {
  ActionSchema,
  AddressSchema,
  ErpMeetingSchema,
  MeetingAttendeeSchema,
  VaultAccessGrantSchema,
  VaultCredentialSchema,
  AttendanceCorrectionSchema,
  AttendanceEntrySchema,
  HistorySchema,
  HrOptionItemSchema,
  LeaveRequestSchema,
  LinkSchema,
  MeetingSchema,
  MilestoneSchema,
  PhaseSchema,
  PulseSchema,
  WorkDaySchema,
  WORKSPACE_LIMITS,
  repairArray,
} from './workspace-schema';
import { getTodayIsoTehran } from './jalali';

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
    roles: createDefaultRoles(),
    members: [],
    pulses: [],
    workDays: [],
    attendanceCorrections: [],
    leaveRequests: [],
    hrSettings: createDefaultHrSettings(),
    erpMeetings: [],
    vaultCredentials: [],
    vaultGrants: [],
    moduleSettings: createDefaultModuleSettings(),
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
const tm = (v: unknown): string => {
  const value = typeof v === 'string' ? normalizeTimeInput(v) : '';
  return TIME_RE.test(value) ? value : '';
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
      status: oneOf(r.status, ['planned', 'in-progress', 'delivered', 'delayed'] as const, 'planned'),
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

function normalizeWeeklySchedule(raw: unknown): WeeklyWorkDay[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const byDay = new Map<WeekdayIndex, WeeklyWorkDay>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<WeeklyWorkDay> & { enabled?: unknown };
    const day = Number(r.dayOfWeek);
    if (!Number.isInteger(day) || day < 0 || day > 6) continue;
    // سازگاری با نسخهٔ قبلی پروداکشن که به‌جای working فیلد enabled ذخیره می‌کرد.
    const working = r.working !== undefined ? Boolean(r.working) : r.enabled !== undefined && r.enabled !== false && r.enabled !== 'false';
    const startTime = working ? tm(r.startTime) : '';
    const endTime = working ? tm(r.endTime) : '';
    byDay.set(day as WeekdayIndex, {
      dayOfWeek: day as WeekdayIndex,
      working,
      startTime,
      endTime,
    });
  }
  if (byDay.size === 0) return [];
  return WEEKDAY_ORDER.map(
    (dayOfWeek) => byDay.get(dayOfWeek) ?? { dayOfWeek, working: false, startTime: '', endTime: '' },
  );
}

function ensureViewerRole(roles: RoleDefinition[]): RoleDefinition {
  const existing = findRoleById(roles, 'role-viewer') ?? findRoleByName(roles, 'فقط مشاهده');
  if (existing) return existing;
  const created: RoleDefinition = {
    id: 'role-viewer',
    name: 'فقط مشاهده',
    description: 'مشاهده بدون اجازه ویرایش (مهاجرت از داده‌های قبلی)',
    permissions: [],
  };
  roles.push(created);
  return created;
}

function resolveMemberRole(
  rec: Record<string, unknown>,
  roles: RoleDefinition[],
): { roleId: string; title: string } {
  const rawRoleId = sanitizePlainText(rec.roleId, 100);
  const rawTitle = sanitizePlainText(rec.title, 100);
  const legacyAccess = typeof rec.accessLevel === 'string' ? rec.accessLevel.trim() : '';

  if (rawRoleId) {
    const byId = findRoleById(roles, rawRoleId);
    if (byId) return { roleId: byId.id, title: byId.name };
  }

  // مهاجرت خودکار از داده‌های قدیمی (accessLevel / title) به نقش پویا
  if (legacyAccess === 'admin') {
    return { roleId: SYSTEM_ADMIN_ROLE_ID, title: SYSTEM_ADMIN_ROLE_NAME };
  }

  if (legacyAccess === 'viewer') {
    const viewer = ensureViewerRole(roles);
    return { roleId: viewer.id, title: viewer.name };
  }

  if (rawTitle) {
    const byName = findRoleByName(roles, rawTitle);
    if (byName) return { roleId: byName.id, title: byName.name };
    const slugId = `role-migrated-${roles.length + 1}`;
    const created: RoleDefinition = {
      id: slugId,
      name: rawTitle,
      description: 'نقش مهاجرت‌شده از عنوان شغلی قبلی',
      permissions: [...DEFAULT_MEMBER_PERMISSIONS],
    };
    roles.push(created);
    return { roleId: created.id, title: created.name };
  }

  return { roleId: '', title: '' };
}

function normalizeMember(raw: unknown, roles: RoleDefinition[]): WorkspaceMember | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = sanitizePlainText(rec.id, 100);
  const name = sanitizePlainText(rec.name, 100);
  if (!id || !name) return null;
  const cap =
    rec.weeklyCapacityHours === null ||
    rec.weeklyCapacityHours === undefined ||
    rec.weeklyCapacityHours === ''
      ? NaN
      : Number(rec.weeklyCapacityHours);
  const employmentStatus = sanitizePlainText(rec.employmentStatus, 60) || (rec.active === false ? 'خاتمه‌یافته' : 'فعال');
  const active = rec.active !== false && employmentStatus !== 'معلق' && employmentStatus !== 'خاتمه‌یافته';
  const hash = typeof rec.passwordHash === 'string' ? rec.passwordHash.trim() : '';
  const { roleId, title } = resolveMemberRole(rec, roles);
  const member: WorkspaceMember = {
    id,
    name,
    username: sanitizePlainText(rec.username, 100),
    active,
    roleId,
    title,
    weeklyCapacityHours: Number.isFinite(cap) && cap >= 0 && cap <= 168 ? Math.round(cap * 10) / 10 : null,
    email: sanitizePlainText(rec.email, 200),
    phone: sanitizePlainText(rec.phone, 40),
    department: sanitizePlainText(rec.department, 80),
    cooperationType: sanitizePlainText(rec.cooperationType, 60),
    employmentStatus,
    startDate: dt(rec.startDate).slice(0, 10),
    notes: sanitizePlainText(rec.notes, 2000),
    weeklySchedule: normalizeWeeklySchedule(rec.weeklySchedule),
  };
  // هش فقط از دادهٔ ذخیره‌شدهٔ معتبر می‌آید؛ مسیر API قبل از نوشتن از نسخهٔ قبلی ادغام می‌کند.
  if (hash.startsWith('scrypt')) member.passwordHash = hash;
  return member;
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

function normalizeWorkDays(value: unknown): WorkDay[] {
  const seen = new Set<string>();
  const seenKey = new Set<string>();
  return repairArray(value, WorkDaySchema, (r, i) => {
    const entries = repairArray(r.entries, AttendanceEntrySchema, (e, ei) => ({
      id: rid(e.id, 'att', ei),
      type: oneOf(e.type, ['check-in', 'check-out'] as const, 'check-in'),
      at: dt(e.at),
      source: oneOf(e.source, ['self', 'approved-correction', 'manager'] as const, 'self'),
      note: txt(e.note, 500),
    }), WORKSPACE_LIMITS.attendanceEntries);
    return {
      id: rid(r.id, 'wd', i),
      memberId: txt(r.memberId, 100),
      date: dt(r.date).slice(0, 10),
      status: oneOf(r.status, ['in-progress', 'closed', 'incomplete'] as const, 'in-progress'),
      entries,
      eodReport: txt(r.eodReport, 8000),
      eodSubmittedAt: dt(r.eodSubmittedAt),
      updatedAt: dt(r.updatedAt),
    };
  }, WORKSPACE_LIMITS.workDays).filter((wd) => {
    const key = `${wd.memberId}::${wd.date}`;
    if (seen.has(wd.id) || seenKey.has(key)) return false;
    seen.add(wd.id);
    seenKey.add(key);
    return true;
  });
}

function normalizeAttendanceCorrections(value: unknown): AttendanceCorrectionRequest[] {
  const seen = new Set<string>();
  return repairArray(value, AttendanceCorrectionSchema, (r, i) => ({
    id: rid(r.id, 'corr', i),
    memberId: txt(r.memberId, 100),
    date: dt(r.date).slice(0, 10),
    workDayId: txt(r.workDayId, 100),
    entryId: txt(r.entryId, 100),
    kind: oneOf(r.kind, ['correction', 'cancellation'] as const, 'correction'),
    targetEntryType: oneOf(r.targetEntryType, ['check-in', 'check-out', ''] as const, ''),
    targetEntryAt: dt(r.targetEntryAt),
    description: txt(r.description, 2000),
    proposedCheckIn: tm(r.proposedCheckIn),
    proposedCheckOut: tm(r.proposedCheckOut),
    status: oneOf(r.status, ['pending', 'approved', 'rejected'] as const, 'pending'),
    reviewerId: txt(r.reviewerId, 100),
    reviewedAt: dt(r.reviewedAt),
    managerNote: txt(r.managerNote, 2000),
    createdAt: dt(r.createdAt),
    updatedAt: dt(r.updatedAt),
  }), WORKSPACE_LIMITS.attendanceCorrections).filter((c) => !seen.has(c.id) && Boolean(seen.add(c.id)));
}

function normalizeLeaveRequests(value: unknown): LeaveRequest[] {
  const seen = new Set<string>();
  return repairArray(value, LeaveRequestSchema, (r, i) => {
    // دادهٔ قدیمی fullDay نداشت؛ اگر ساعت شروع و پایان داشت، مرخصی ساعتی بوده است.
    const fullDay =
      r.fullDay === undefined ? !(tm(r.fromTime) && tm(r.toTime)) : r.fullDay !== false;
    return {
      id: rid(r.id, 'leave', i),
      memberId: txt(r.memberId, 100),
      leaveType: txt(r.leaveType, 80),
      fromDate: dt(r.fromDate).slice(0, 10),
      toDate: dt(r.toDate).slice(0, 10),
      fullDay,
      fromTime: fullDay ? '' : tm(r.fromTime),
      toTime: fullDay ? '' : tm(r.toTime),
      memberNote: txt(r.memberNote, 2000),
      status: oneOf(r.status, ['draft', 'pending', 'approved', 'rejected', 'cancelled'] as const, 'pending'),
      reviewerId: txt(r.reviewerId, 100),
      reviewedAt: dt(r.reviewedAt),
      managerNote: txt(r.managerNote, 2000),
      createdAt: dt(r.createdAt),
      updatedAt: dt(r.updatedAt),
    };
  }, WORKSPACE_LIMITS.leaveRequests).filter((l) => !seen.has(l.id) && Boolean(seen.add(l.id)));
}

function normalizeHrOptionList(value: unknown, fallback: HrOptionItem[], prefix: string): HrOptionItem[] {
  if (!Array.isArray(value) || value.length === 0) return fallback;
  // سازگاری با نسخهٔ قبلی پروداکشن: فهرست‌ها آرایهٔ رشته بودند.
  value = value.map((item, i) =>
    typeof item === 'string'
      ? {
          id: fallback.find((f) => f.label === item.trim())?.id ?? `${prefix}-legacy-${i + 1}`,
          label: item,
          order: i,
          active: true,
          isDefault: false,
        }
      : item,
  );
  const seenId = new Set<string>();
  const seenLabel = new Set<string>();
  const parsed = repairArray(value, HrOptionItemSchema, (r, i) => ({
    id: rid(r.id, prefix, i),
    label: txt(r.label, 80),
    order: int(r.order, i),
    active: r.active !== false,
    isDefault: Boolean(r.isDefault),
  }), WORKSPACE_LIMITS.hrOptions).filter((item) => {
    if (seenId.has(item.id) || seenLabel.has(item.label)) return false;
    seenId.add(item.id);
    seenLabel.add(item.label);
    return true;
  });
  return parsed.length > 0 ? parsed : fallback;
}

function normalizeHrSettings(value: unknown): HrSettings {
  const defaults = createDefaultHrSettings();
  if (!value || typeof value !== 'object') return defaults;
  const raw = value as Partial<HrSettings>;
  return {
    positions: normalizeHrOptionList(raw.positions, defaults.positions, 'pos'),
    departments: normalizeHrOptionList(raw.departments, defaults.departments, 'dep'),
    cooperationTypes: normalizeHrOptionList(raw.cooperationTypes, defaults.cooperationTypes, 'coop'),
    employmentStatuses: normalizeHrOptionList(raw.employmentStatuses, defaults.employmentStatuses, 'emp'),
    leaveTypes: normalizeHrOptionList(raw.leaveTypes, defaults.leaveTypes, 'leave'),
  };
}


function normalizeErpMeetings(value: unknown): ErpMeeting[] {
  const seen = new Set<string>();
  return repairArray(
    value,
    ErpMeetingSchema,
    (r, i) => {
      const attendees = repairArray(
        r.attendees,
        MeetingAttendeeSchema,
        (a, ai) => ({
          id: rid(a.id, 'attnd', ai),
          kind: oneOf(a.kind, ['member', 'customer', 'guest'] as const, 'member'),
          memberId: txt(a.memberId, 100),
          customerId: txt(a.customerId, 100),
          guestName: txt(a.guestName, 120),
          guestDescription: txt(a.guestDescription, 300),
        }),
        WORKSPACE_LIMITS.attendees,
      );
      const recDays = Array.isArray(r.recurrenceDays)
        ? ([...new Set(r.recurrenceDays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))] as WeekdayIndex[])
        : [];
      return {
        id: rid(r.id, 'meet', i),
        title: txt(r.title, 200),
        kind: oneOf(r.kind, ['project', 'team'] as const, 'project'),
        projectId: txt(r.projectId, 100),
        scheduleMode: oneOf(r.scheduleMode, ['one-off', 'recurring'] as const, 'one-off'),
        recurrencePattern: txt(r.recurrencePattern, 60),
        recurrenceDays: recDays,
        repeatUntil: dt(r.repeatUntil).slice(0, 10),
        seriesId: txt(r.seriesId, 100),
        seriesStopped: Boolean(r.seriesStopped),
        date: dt(r.date).slice(0, 10),
        startTime: tm(r.startTime),
        endTime: tm(r.endTime),
        deliveryMode: oneOf(r.deliveryMode, ['in-person', 'online', 'call'] as const, 'online'),
        onlineUrl: sanitizeHttpUrl(r.onlineUrl),
        location: txt(r.location, 200),
        attendees,
        manualStatus: oneOf(r.manualStatus, ['', 'held', 'not-held'] as const, ''),
        outcome: txt(r.outcome, 4000),
        minutesUrl: sanitizeHttpUrl(r.minutesUrl),
        notHeldReason: txt(r.notHeldReason, 2000),
        createdBy: txt(r.createdBy, 100),
        createdAt: dt(r.createdAt),
        updatedAt: dt(r.updatedAt),
      };
    },
    WORKSPACE_LIMITS.erpMeetings,
  ).filter((m) => !seen.has(m.id) && Boolean(seen.add(m.id)));
}

function normalizeVaultCredentials(value: unknown): VaultCredential[] {
  const seen = new Set<string>();
  return repairArray(
    value,
    VaultCredentialSchema,
    (r, i) => {
      const cipher = typeof r.secretCiphertext === 'string' ? r.secretCiphertext.slice(0, 8000) : '';
      return {
        id: rid(r.id, 'cred', i),
        title: txt(r.title, 200),
        kind: txt(r.kind, 80) || 'ورود وب',
        url: sanitizeHttpUrl(r.url),
        username: txt(r.username, 300),
        secretCiphertext: cipher,
        hasSecret: Boolean(cipher || r.hasSecret),
        note: txt(r.note, 2000),
        projectId: txt(r.projectId, 100),
        status: oneOf(r.status, ['active', 'archived', 'needs-rotation'] as const, 'active'),
        createdBy: txt(r.createdBy, 100),
        createdAt: dt(r.createdAt),
        updatedAt: dt(r.updatedAt),
      };
    },
    WORKSPACE_LIMITS.vaultCredentials,
  ).filter((c) => !seen.has(c.id) && Boolean(seen.add(c.id)));
}

function normalizeVaultGrants(value: unknown): VaultAccessGrant[] {
  const seen = new Set<string>();
  const seenPair = new Set<string>();
  return repairArray(
    value,
    VaultAccessGrantSchema,
    (r, i) => ({
      id: rid(r.id, 'vgrant', i),
      credentialId: txt(r.credentialId, 100),
      memberId: txt(r.memberId, 100),
      grantedAt: dt(r.grantedAt),
      grantedBy: txt(r.grantedBy, 100),
    }),
    WORKSPACE_LIMITS.vaultGrants,
  ).filter((g) => {
    const pair = `${g.credentialId}::${g.memberId}`;
    if (seen.has(g.id) || seenPair.has(pair)) return false;
    seen.add(g.id);
    seenPair.add(pair);
    return true;
  });
}

function normalizeModuleSettings(value: unknown): ModuleSettings {
  const defaults = createDefaultModuleSettings();
  if (!value || typeof value !== 'object') return defaults;
  const raw = value as Partial<ModuleSettings>;
  return {
    projectDepartments: normalizeHrOptionList(raw.projectDepartments, defaults.projectDepartments, 'pdep'),
    projectStages: normalizeHrOptionList(raw.projectStages, defaults.projectStages, 'pstg'),
    projectHealthOptions: normalizeHrOptionList(raw.projectHealthOptions, defaults.projectHealthOptions, 'phlt'),
    tarazOrderStatuses: normalizeHrOptionList(raw.tarazOrderStatuses, defaults.tarazOrderStatuses, 'ptarz'),
    assetKinds: normalizeHrOptionList(raw.assetKinds, defaults.assetKinds, 'passet'),
    meetingRecurrencePatterns: normalizeHrOptionList(raw.meetingRecurrencePatterns, defaults.meetingRecurrencePatterns, 'mrec'),
    vaultCredentialKinds: normalizeHrOptionList(raw.vaultCredentialKinds, defaults.vaultCredentialKinds, 'vkind'),
  };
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

  const roles = normalizeRoles(raw.roles);
  const seenMembers = new Set<string>();
  const members = Array.isArray(raw.members)
    ? raw.members
        .slice(0, WORKSPACE_LIMITS.members)
        .map((m) => normalizeMember(m, roles))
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
    roles,
    members,
    pulses: normalizePulses(raw.pulses),
    workDays: normalizeWorkDays(raw.workDays),
    attendanceCorrections: normalizeAttendanceCorrections(raw.attendanceCorrections),
    leaveRequests: normalizeLeaveRequests(raw.leaveRequests),
    hrSettings: normalizeHrSettings(raw.hrSettings),
    erpMeetings: normalizeErpMeetings(raw.erpMeetings),
    vaultCredentials: normalizeVaultCredentials(raw.vaultCredentials),
    vaultGrants: normalizeVaultGrants(raw.vaultGrants),
    moduleSettings: normalizeModuleSettings(raw.moduleSettings),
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
    if (same(before, item)) continue;
    if (!theirs) {
      conflicts.push(`${kind}:${item.id}`);
      continue;
    }
    if (same(before, theirs)) result.set(item.id, item);
    else if (!same(theirs, item)) conflicts.push(`${kind}:${item.id}`);
  }
  for (const before of base) {
    if (localMap.has(before.id)) continue;
    const theirs = result.get(before.id);
    if (theirs && same(before, theirs)) result.delete(before.id);
    else if (theirs) conflicts.push(`${kind}:${before.id}`);
  }
  return order.filter((key, i) => order.indexOf(key) === i && result.has(key)).map((key) => result.get(key) as T);
}

/**
 * ادغام سه‌طرفه در سطح موجودیت (پروژه، مشتری، عضو، پالس، منابع انسانی، برچسب، تنظیمات).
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
      roles: normalizeRoles(mergeById(base.roles ?? [], local.roles ?? [], remote.roles ?? [], conflicts, 'role')),
      members: mergeById(base.members ?? [], local.members ?? [], remote.members ?? [], conflicts, 'member'),
      pulses: mergeById(base.pulses ?? [], local.pulses ?? [], remote.pulses ?? [], conflicts, 'pulse'),
      workDays: mergeById(base.workDays ?? [], local.workDays ?? [], remote.workDays ?? [], conflicts, 'workDay'),
      attendanceCorrections: mergeById(
        base.attendanceCorrections ?? [],
        local.attendanceCorrections ?? [],
        remote.attendanceCorrections ?? [],
        conflicts,
        'attendanceCorrection',
      ),
      leaveRequests: mergeById(
        base.leaveRequests ?? [],
        local.leaveRequests ?? [],
        remote.leaveRequests ?? [],
        conflicts,
        'leaveRequest',
      ),
      hrSettings: pick(base.hrSettings, local.hrSettings, remote.hrSettings, 'hrSettings'),
      erpMeetings: mergeById(base.erpMeetings ?? [], local.erpMeetings ?? [], remote.erpMeetings ?? [], conflicts, 'erpMeeting'),
      vaultCredentials: mergeById(base.vaultCredentials ?? [], local.vaultCredentials ?? [], remote.vaultCredentials ?? [], conflicts, 'vaultCredential'),
      vaultGrants: mergeById(base.vaultGrants ?? [], local.vaultGrants ?? [], remote.vaultGrants ?? [], conflicts, 'vaultGrant'),
      moduleSettings: pick(base.moduleSettings, local.moduleSettings, remote.moduleSettings, 'moduleSettings'),
      labels,
      tabColors: pick(base.tabColors, local.tabColors, remote.tabColors, 'tabColors'),
      settings: pick(base.settings, local.settings, remote.settings, 'settings'),
      revision: remote.revision,
    },
    conflicts,
  };
}
