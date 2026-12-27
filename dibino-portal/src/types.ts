import type {
  PermissionKey,
  RoleDefinition,
} from './roles';
import type {
  ErpMeeting,
  ModuleSettings,
  VaultAccessGrant,
  VaultCredential,
} from './erp-domain';
import type {
  AttendanceCorrectionRequest,
  HrSettings,
  LeaveRequest,
  WeeklyWorkDay,
  WorkDay,
} from './hr-domain';
import type {
  ProjectAction,
  ProjectAddress,
  ProjectHistoryEvent,
  ProjectKeyDocument,
  ProjectLink,
  ProjectMeeting,
  ProjectMilestone,
  ProjectPhase,
  ProjectPriorityRatings,
  ProjectStage,
} from './project-domain';

export type ProjectStatus = 'progress' | 'attention' | 'planning' | 'done' | 'paused';

export type UserRole = 'admin' | 'editor' | 'viewer';

export interface AuthUser {
  username: string;
  displayName: string;
  /** نقش سیستمی/سازگاری نشست (از حساب ورود یا مشتق از نقش پویا). */
  role: UserRole;
  /** شناسهٔ نقش مؤثر کاربر در workspace.roles. */
  roleId?: string;
  /** عنوان نمایشی نقش (مثلاً «مدیر»، «مدیر پروژه»، «برنامه‌نویس»). */
  roleLabel: string;
  /** فهرست مجوزهای مؤثر کاربر بر اساس نقش. */
  permissions?: PermissionKey[];
  /** اختیاری: شناسهٔ عضو تیم در workspace.members (از PORTAL_USERS_JSON). */
  memberId?: string;
}

/** عضو تیم؛ مالک، مدیر فنی و مسئول اقدام به این شناسه (یا نام قدیمی) اشاره می‌کنند. */
export interface WorkspaceMember {
  id: string;
  name: string;
  /** نام کاربری ورود؛ اگر در PORTAL_USERS_JSON memberId نباشد، با همین تطبیق داده می‌شود. */
  username: string;
  active: boolean;
  /** شناسهٔ نقش عضو در workspace.roles (منبع واحد تعیین دسترسی و عنوان نقش). */
  roleId: string;
  /** عنوان نمایشی نقش عضو (همگام‌سازی‌شده از workspace.roles برای نمایش، جستجو و فیش حقوقی). */
  title: string;
  /** ظرفیت هفتگی به ساعت؛ null یعنی ثبت نشده. */
  weeklyCapacityHours: number | null;
  email: string;
  phone: string;
  /** هش scrypt رمز ورود؛ فقط سمت سرور ذخیره می‌شود و به کلاینت برنمی‌گردد. */
  passwordHash?: string;
  /** فقط هنگام ارسال برای تعیین/تغییر رمز؛ هرگز ذخیره نمی‌شود. */
  password?: string;
  /** بخش سازمانی همکار (از تنظیمات منابع انسانی). */
  department: string;
  /** نوع همکاری: پروژه‌ای، پارت‌تایم، فول‌تایم (از تنظیمات منابع انسانی). */
  cooperationType: string;
  /** وضعیت همکاری: فعال، معلق، خاتمه‌یافته (از تنظیمات منابع انسانی). */
  employmentStatus: string;
  /** تاریخ شروع همکاری (YYYY-MM-DD). */
  startDate: string;
  /** یادداشت غیرمحرمانهٔ پروندهٔ همکار. */
  notes: string;
  /** الگوی ساعت کاری هفتگی همکار (شنبه تا جمعه). */
  weeklySchedule: WeeklyWorkDay[];
}

/** سلامت دستی پروژه؛ خالی یعنی «محاسبهٔ خودکار». */
export type ManualHealth = '' | 'green' | 'yellow' | 'red';

/** گزارش کوتاه هفتگی (Pulse) برای یک پروژه. */
export interface WeeklyPulse {
  id: string;
  /** شروع هفته (YYYY-MM-DD، شنبه). */
  weekStart: string;
  projectId: string;
  health: Exclude<ManualHealth, ''>;
  note: string;
  /** شناسهٔ عضو یا نام نویسنده. */
  author: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone?: string;
  representative?: string;
  notes?: string;
  status: 'active' | 'archived';
}

export interface WorkspaceLabel {
  name: string;
  color: string;
}

export interface TabColors {
  actions: string;
  meetings: string;
}

export interface WorkspaceSettings {
  workspaceName: string;
  workspaceSubtitle: string;
  workspaceBadge: string;
  codePrefix: string;
  footerLabel: string;
  driveHint: string;
}

export interface PortalProject {
  id: string;
  code: string;
  name: string;
  client: string;
  customerId: string;
  team: string;
  department: string;
  owner: string;
  technicalManager: string;
  /** خالی یعنی «نامشخص». */
  stage: ProjectStage | '';
  /** سلامت دستی؛ اگر خالی باشد داشبورد سلامت محاسبه‌شده را نشان می‌دهد. */
  manualHealth: ManualHealth;
  /** وضعیت سفارش (مثلاً در تراز): «در حال اجرا»، «در انتظار تسویه»، «محاسبه قیمت» یا متن آزاد. */
  orderStatus: string;
  status: ProjectStatus;
  progress: number;
  registeredAt: string;
  finalDeadline: string;
  labels: string[];
  initials: string;
  tone: number;
  desc: string;
  notes: string;
  logoUrl: string;
  ratings: ProjectPriorityRatings;
  keyDocuments: ProjectKeyDocument;
  phases: ProjectPhase[];
  milestoneDetails: ProjectMilestone[];
  actions: ProjectAction[];
  meetings: ProjectMeeting[];
  assets: ProjectLink[];
  addresses: ProjectAddress[];
  history: ProjectHistoryEvent[];
  order: number;
  defaultOrder: number;
  recordStatus: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface WorkspacePayload {
  projects: PortalProject[];
  customers: CustomerRecord[];
  /** نقش‌های پویا و مجوزهای هر نقش. */
  roles: RoleDefinition[];
  /** اعضای تیم. دادهٔ قدیمی بدون این فیلد با آرایهٔ خالی خوانده می‌شود. */
  members: WorkspaceMember[];
  /** پالس‌های هفتگی. دادهٔ قدیمی بدون این فیلد با آرایهٔ خالی خوانده می‌شود. */
  pulses: WeeklyPulse[];
  /** روزهای کاری و حضور و غیاب. دادهٔ قدیمی بدون این فیلد با آرایهٔ خالی خوانده می‌شود. */
  workDays: WorkDay[];
  /** درخواست‌های اصلاح تردد. دادهٔ قدیمی بدون این فیلد با آرایهٔ خالی خوانده می‌شود. */
  attendanceCorrections: AttendanceCorrectionRequest[];
  /** درخواست‌های مرخصی. دادهٔ قدیمی بدون این فیلد با آرایهٔ خالی خوانده می‌شود. */
  leaveRequests: LeaveRequest[];
  /** تنظیمات ماژول منابع انسانی (سمت‌ها، بخش‌ها، نوع همکاری، وضعیت، انواع مرخصی). */
  hrSettings: HrSettings;
  /** جلسات یکپارچهٔ تیمی و پروژه‌ای (بخش ۱۲ PRD). */
  erpMeetings: ErpMeeting[];
  /** اعتبارنامه‌های گاوصندوق (بخش ۱۳ PRD؛ مقدار رمز در ارسال به کلاینت حذف می‌شود). */
  vaultCredentials: VaultCredential[];
  /** تخصیص دسترسی نفر‌به‌نفر گاوصندوق (بخش ۱۳.۳ PRD). */
  vaultGrants: VaultAccessGrant[];
  /** تنظیمات ماژولار پروژه‌ها، جلسات و گاوصندوق (بخش ۱۴ PRD). */
  moduleSettings: ModuleSettings;
  labels: WorkspaceLabel[];
  tabColors: TabColors;
  settings: WorkspaceSettings;
  updatedAt: string;
  /** شمارندهٔ نسخه برای جلوگیری از بازنویسی همزمان (optimistic concurrency). */
  revision: number;
}
