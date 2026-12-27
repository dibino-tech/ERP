import { z } from 'zod';
import { ALL_PERMISSIONS } from './roles';
import { normalizeTimeInput } from './hr-domain';

/**
 * Single source of truth for the shape and limits of the workspace document.
 * Used by the server (strict validation of every PUT) and by
 * `normalizeWorkspacePayload` (tolerant repair of stored/legacy data so the UI
 * never crashes on a malformed record).
 */
export const WORKSPACE_LIMITS = {
  projects: 2000,
  customers: 5000,
  labels: 200,
  labelsPerProject: 30,
  phases: 200,
  milestones: 300,
  actions: 1000,
  meetings: 1000,
  assets: 500,
  addresses: 200,
  history: 3000,
  attendees: 100,
  members: 500,
  pulses: 5000,
  workDays: 20000,
  attendanceEntries: 30,
  attendanceCorrections: 5000,
  leaveRequests: 5000,
  hrOptions: 100,
  erpMeetings: 5000,
  vaultCredentials: 2000,
  vaultGrants: 10000,
} as const;

const str = (max: number) => z.string().max(max, { message: `حداکثر ${max} نویسه مجاز است.` });
const id = z.string().min(1, { message: 'شناسه الزامی است.' }).max(100);
const title = z.string().trim().min(1, { message: 'عنوان الزامی است.' }).max(200);
/** '' or YYYY-MM-DD or a full ISO timestamp. */
const dateLike = z
  .string()
  .max(40)
  .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(v), {
    message: 'قالب تاریخ معتبر نیست.',
  });
const hhmm = z
  .string()
  .max(10)
  .refine((v) => v === '' || /^([01]\d|2[0-3]):([0-5]\d)$/.test(normalizeTimeInput(v)), {
    message: 'قالب ساعت باید HH:mm باشد.',
  });
const httpUrl = z
  .string()
  .max(2048)
  .refine(
    (v) => {
      if (v === '') return true;
      try {
        const u = new URL(v);
        return u.protocol === 'http:' || u.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'فقط نشانی http یا https مجاز است.' },
  );
const rating = z.number().int().min(1).max(5).nullable();

export const StageValueSchema = z.enum([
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
/** مرحله می‌تواند خالی («نامشخص») باشد. */
export const StageSchema = z.union([StageValueSchema, z.literal('')]);
export const HealthSchema = z.enum(['green', 'yellow', 'red']);

export const MilestoneSchema = z.object({
  id,
  title,
  output: str(4000),
  customerDeadline: dateLike,
  developerDeadline: dateLike,
  actualDeliveryDate: dateLike,
  status: z.enum(['planned', 'in-progress', 'delivered', 'delayed']),
  note: str(4000),
  order: z.number().int().min(0).max(100000),
  createdAt: dateLike,
  updatedAt: dateLike,
});

export const PhaseSchema = z.object({
  id,
  title,
  description: str(4000),
  status: z.enum(['planned', 'active', 'completed']),
  order: z.number().int().min(0).max(100000),
});

export const ActionSchema = z.object({
  id,
  title,
  origin: str(200),
  assigneeId: str(100),
  createdAt: dateLike,
  deadline: dateLike,
  completedAt: dateLike,
  status: z.enum(['open', 'in-progress', 'done', 'cancelled']),
  description: str(4000),
});

export const MeetingSchema = z.object({
  id,
  title,
  startsAt: dateLike,
  onlineUrl: httpUrl,
  attendees: z.array(str(100)).max(WORKSPACE_LIMITS.attendees),
  status: z.enum(['scheduled', 'held', 'not-held', 'cancelled']),
  outcome: str(4000),
  minutesUrl: httpUrl,
  notHeldReason: str(1000),
});

export const LinkSchema = z.object({
  id,
  title,
  url: httpUrl.refine((v) => v !== '', { message: 'لینک الزامی است.' }),
  kind: z.enum(['document', 'drive-file', 'website', 'design', 'other']),
  createdAt: dateLike,
  description: str(2000),
});

export const AddressSchema = z.object({
  id,
  title,
  url: httpUrl.refine((v) => v !== '', { message: 'نشانی الزامی است.' }),
  credentialId: str(200),
  note: str(2000),
});

export const HistorySchema = z.object({
  id,
  at: dateLike,
  title,
  actor: str(100),
  description: str(2000),
  source: z.enum(['system', 'manual']),
});

export const ProjectSchema = z.object({
  id,
  code: str(60),
  name: z.string().trim().min(1, { message: 'نام پروژه الزامی است.' }).max(160),
  client: str(140),
  customerId: str(100),
  team: str(80),
  department: str(80),
  owner: str(100),
  technicalManager: str(100),
  stage: StageSchema.optional(),
  manualHealth: z.union([HealthSchema, z.literal('')]).optional(),
  orderStatus: str(120).optional(),
  status: z.enum(['progress', 'attention', 'planning', 'done', 'paused']).optional(),
  progress: z.number().min(0).max(100).optional(),
  registeredAt: dateLike,
  finalDeadline: dateLike,
  labels: z.array(str(50)).max(WORKSPACE_LIMITS.labelsPerProject),
  initials: str(4),
  tone: z.number().int().min(1).max(14),
  desc: str(2000),
  notes: str(2000),
  logoUrl: httpUrl,
  ratings: z.object({ urgency: rating, value: rating, risk: rating, dependency: rating }),
  keyDocuments: z.object({
    prdUrl: httpUrl,
    prdStatus: z.enum(['undefined', 'drafting', 'awaiting-approval', 'approved']),
    agreementUrl: str(2048),
    agreementStatus: z.enum(['none', 'sent', 'signed']),
    driveFolderUrl: httpUrl,
  }),
  phases: z.array(PhaseSchema).max(WORKSPACE_LIMITS.phases),
  milestoneDetails: z.array(MilestoneSchema).max(WORKSPACE_LIMITS.milestones),
  actions: z.array(ActionSchema).max(WORKSPACE_LIMITS.actions),
  meetings: z.array(MeetingSchema).max(WORKSPACE_LIMITS.meetings),
  assets: z.array(LinkSchema).max(WORKSPACE_LIMITS.assets),
  addresses: z.array(AddressSchema).max(WORKSPACE_LIMITS.addresses),
  history: z.array(HistorySchema).max(WORKSPACE_LIMITS.history),
  order: z.number().int().min(0).max(1000000),
  defaultOrder: z.number().int().min(0).max(1000000),
  recordStatus: z.enum(['active', 'archived']),
  createdAt: dateLike,
  updatedAt: dateLike,
});

export const CustomerSchema = z.object({
  id,
  name: z.string().trim().min(1, { message: 'نام مشتری الزامی است.' }).max(140),
  phone: str(40).optional(),
  representative: str(100).optional(),
  notes: str(1000).optional(),
  status: z.enum(['active', 'archived']),
});

export const WeeklyWorkDaySchema = z.object({
  dayOfWeek: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
  working: z.boolean(),
  startTime: hhmm,
  endTime: hhmm,
});

export const AttendanceEntrySchema = z.object({
  id,
  type: z.enum(['check-in', 'check-out']),
  at: dateLike.refine((v) => v !== '', { message: 'زمان تردد الزامی است.' }),
  source: z.enum(['self', 'approved-correction', 'manager']),
  note: str(500),
});

export const WorkDaySchema = z.object({
  id,
  memberId: id,
  date: dateLike.refine((v) => v !== '', { message: 'تاریخ روز کاری الزامی است.' }),
  status: z.enum(['in-progress', 'closed', 'incomplete']),
  entries: z.array(AttendanceEntrySchema).max(WORKSPACE_LIMITS.attendanceEntries),
  eodReport: str(8000),
  eodSubmittedAt: dateLike,
  updatedAt: dateLike,
});

export const AttendanceCorrectionSchema = z.object({
  id,
  memberId: id,
  date: dateLike.refine((v) => v !== '', { message: 'تاریخ مورد نظر الزامی است.' }),
  workDayId: str(100),
  entryId: str(100),
  kind: z.enum(['correction', 'cancellation']).optional(),
  targetEntryType: z.enum(['check-in', 'check-out', '']).optional(),
  targetEntryAt: dateLike.optional(),
  description: z.string().trim().min(1, { message: 'شرح اصلاح الزامی است.' }).max(2000),
  proposedCheckIn: hhmm,
  proposedCheckOut: hhmm,
  status: z.enum(['pending', 'approved', 'rejected']),
  reviewerId: str(100),
  reviewedAt: dateLike,
  managerNote: str(2000),
  createdAt: dateLike,
  updatedAt: dateLike,
});

export const LeaveRequestSchema = z.object({
  id,
  memberId: id,
  leaveType: z.string().trim().min(1, { message: 'نوع مرخصی الزامی است.' }).max(80),
  fromDate: dateLike.refine((v) => v !== '', { message: 'تاریخ شروع الزامی است.' }),
  toDate: dateLike.refine((v) => v !== '', { message: 'تاریخ پایان الزامی است.' }),
  fullDay: z.boolean(),
  fromTime: hhmm,
  toTime: hhmm,
  memberNote: str(2000),
  status: z.enum(['draft', 'pending', 'approved', 'rejected', 'cancelled']),
  reviewerId: str(100),
  reviewedAt: dateLike,
  managerNote: str(2000),
  createdAt: dateLike,
  updatedAt: dateLike,
});

export const HrOptionItemSchema = z.object({
  id,
  label: z.string().trim().min(1, { message: 'عنوان گزینه الزامی است.' }).max(80),
  order: z.number().int().min(0).max(1000),
  active: z.boolean(),
  isDefault: z.boolean(),
});

export const HrSettingsSchema = z.object({
  positions: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  departments: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  cooperationTypes: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  employmentStatuses: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  leaveTypes: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
});


export const MeetingAttendeeSchema = z.object({
  id,
  kind: z.enum(['member', 'customer', 'guest']),
  memberId: str(100),
  customerId: str(100),
  guestName: str(120),
  guestDescription: str(300),
});

export const ErpMeetingSchema = z.object({
  id,
  title,
  kind: z.enum(['project', 'team']),
  projectId: str(100),
  scheduleMode: z.enum(['one-off', 'recurring']),
  recurrencePattern: str(60),
  recurrenceDays: z
    .array(z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]))
    .max(7),
  repeatUntil: dateLike,
  seriesId: str(100),
  seriesStopped: z.boolean(),
  date: dateLike.refine((v) => v !== '', { message: 'تاریخ جلسه الزامی است.' }),
  startTime: hhmm.refine((v) => v !== '', { message: 'ساعت شروع جلسه الزامی است.' }),
  endTime: hhmm,
  deliveryMode: z.enum(['in-person', 'online', 'call']),
  onlineUrl: httpUrl,
  location: str(200),
  attendees: z.array(MeetingAttendeeSchema).max(WORKSPACE_LIMITS.attendees),
  manualStatus: z.enum(['', 'held', 'not-held']),
  outcome: str(4000),
  minutesUrl: httpUrl,
  notHeldReason: str(2000),
  createdBy: str(100),
  createdAt: dateLike,
  updatedAt: dateLike,
});

export const VaultCredentialSchema = z.object({
  id,
  title,
  kind: z.string().trim().min(1, { message: 'نوع اعتبارنامه الزامی است.' }).max(80),
  url: httpUrl,
  username: str(300),
  secretCiphertext: str(8000),
  hasSecret: z.boolean(),
  note: str(2000),
  projectId: str(100),
  status: z.enum(['active', 'archived', 'needs-rotation']),
  createdBy: str(100),
  createdAt: dateLike,
  updatedAt: dateLike,
});

export const VaultAccessGrantSchema = z.object({
  id,
  credentialId: id,
  memberId: id,
  grantedAt: dateLike,
  grantedBy: str(100),
});

export const ModuleSettingsSchema = z.object({
  projectDepartments: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  projectStages: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  projectHealthOptions: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  tarazOrderStatuses: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  assetKinds: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  meetingRecurrencePatterns: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
  vaultCredentialKinds: z.array(HrOptionItemSchema).max(WORKSPACE_LIMITS.hrOptions),
});

export const MemberSchema = z.object({
  id,
  name: z.string().trim().min(1, { message: 'نام عضو الزامی است.' }).max(100),
  username: str(100),
  active: z.boolean(),
  title: str(100).optional(),
  weeklyCapacityHours: z
    .number()
    .min(0, { message: 'ظرفیت نمی‌تواند منفی باشد.' })
    .max(168, { message: 'ظرفیت هفتگی حداکثر ۱۶۸ ساعت است.' })
    .nullable()
    .optional(),
  email: str(200).optional(),
  phone: str(40).optional(),
  roleId: str(100).optional(),
  department: str(80).optional(),
  cooperationType: str(60).optional(),
  employmentStatus: str(60).optional(),
  startDate: dateLike.optional(),
  notes: str(2000).optional(),
  weeklySchedule: z.array(WeeklyWorkDaySchema).max(7).optional(),
});

export const PulseSchema = z.object({
  id,
  weekStart: dateLike.refine((v) => v !== '', { message: 'هفته الزامی است.' }),
  projectId: id,
  health: HealthSchema,
  note: str(1000),
  author: str(100),
  createdAt: dateLike,
  updatedAt: dateLike,
});

const color = z.enum(['orange', 'red', 'brown', 'sand', 'green', 'blue', 'copper']);

export const PermissionKeySchema = z.enum(ALL_PERMISSIONS);

export const RoleDefinitionSchema = z.object({
  id,
  name: z.string().trim().min(1, { message: 'نام نقش الزامی است.' }).max(100),
  description: str(300).optional(),
  permissions: z.array(PermissionKeySchema).max(ALL_PERMISSIONS.length),
  isSystemAdmin: z.boolean().optional(),
});

export const WorkspaceSchema = z.object({
  projects: z.array(ProjectSchema).max(WORKSPACE_LIMITS.projects),
  customers: z.array(CustomerSchema).max(WORKSPACE_LIMITS.customers),
  roles: z.array(RoleDefinitionSchema).max(100).optional(),
  members: z.array(MemberSchema).max(WORKSPACE_LIMITS.members).optional(),
  pulses: z.array(PulseSchema).max(WORKSPACE_LIMITS.pulses).optional(),
  workDays: z.array(WorkDaySchema).max(WORKSPACE_LIMITS.workDays).optional(),
  attendanceCorrections: z.array(AttendanceCorrectionSchema).max(WORKSPACE_LIMITS.attendanceCorrections).optional(),
  leaveRequests: z.array(LeaveRequestSchema).max(WORKSPACE_LIMITS.leaveRequests).optional(),
  hrSettings: HrSettingsSchema.optional(),
  erpMeetings: z.array(ErpMeetingSchema).max(WORKSPACE_LIMITS.erpMeetings).optional(),
  vaultCredentials: z.array(VaultCredentialSchema).max(WORKSPACE_LIMITS.vaultCredentials).optional(),
  vaultGrants: z.array(VaultAccessGrantSchema).max(WORKSPACE_LIMITS.vaultGrants).optional(),
  moduleSettings: ModuleSettingsSchema.optional(),
  labels: z
    .array(z.object({ name: z.string().trim().min(1).max(50), color }))
    .max(WORKSPACE_LIMITS.labels),
  tabColors: z.object({ actions: color, meetings: color }),
  settings: z.object({
    workspaceName: z.string().trim().min(1).max(80),
    workspaceSubtitle: str(80),
    workspaceBadge: str(4),
    codePrefix: z.string().max(10).regex(/^[A-Za-z0-9]*$/),
    footerLabel: str(100),
    driveHint: str(120),
  }),
  updatedAt: z.string().max(40).optional(),
  revision: z.number().int().min(0).optional(),
});

export interface ValidationIssue {
  path: string;
  message: string;
}

/** Strict validation used by the API before anything is written. */
export function validateWorkspace(input: unknown): { ok: true } | { ok: false; issues: ValidationIssue[] } {
  const result = WorkspaceSchema.safeParse(input);
  if (result.success) return { ok: true };
  return {
    ok: false,
    issues: result.error.issues.slice(0, 20).map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  };
}

/** Tolerant helper: keep only array items that pass `schema` after `repair`. */
export function repairArray<T>(
  value: unknown,
  schema: z.ZodType<T>,
  repair: (raw: Record<string, unknown>, index: number) => unknown,
  max: number,
): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  value.slice(0, max).forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const parsed = schema.safeParse(repair(raw as Record<string, unknown>, index));
    if (parsed.success) out.push(parsed.data);
  });
  return out;
}
