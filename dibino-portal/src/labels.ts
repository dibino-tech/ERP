import type {
  ActionStatus,
  AgreementStatus,
  AssetKind,
  MeetingStatus,
  MilestoneStatus,
  ProjectDocumentStatus,
  ProjectStage,
} from './project-domain';

export type Option<T extends string = string> = { value: T; label: string };

export const STAGE_LABELS: Record<ProjectStage, string> = {
  prd: 'PRD',
  pricing: 'قیمت‌دهی',
  order: 'ثبت سفارش',
  'in-progress': 'در حال توسعه',
  handover: 'در حال تحویل',
  support: 'پشتیبانی',
  paused: 'متوقف',
  'awaiting-payment': 'در انتظار تسویه',
  completed: 'انجام‌شده',
};

/** برچسب مرحلهٔ خالی. */
export const STAGE_UNKNOWN_LABEL = 'نامشخص';

export function stageLabel(stage: ProjectStage | '' | undefined | null): string {
  return stage && stage in STAGE_LABELS ? STAGE_LABELS[stage as ProjectStage] : STAGE_UNKNOWN_LABEL;
}

/** گزینه‌های فیلتر مرحله، شامل «نامشخص» (value=none). */
export function stageFilterOptions(): Option[] {
  return [...(Object.keys(STAGE_LABELS) as ProjectStage[]).map((value) => ({ value, label: STAGE_LABELS[value] })), { value: 'none', label: STAGE_UNKNOWN_LABEL }];
}

/** گزینه‌های سلامت دستی پروژه (خالی = محاسبهٔ خودکار). */
export const MANUAL_HEALTH_LABELS = {
  green: 'سبز (سالم)',
  yellow: 'زرد (در خطر)',
  red: 'قرمز (بحرانی)',
} as const;

/** پیشنهادهای وضعیت سفارش (مطابق شیت تراز)؛ متن آزاد هم مجاز است. */
export const ORDER_STATUS_SUGGESTIONS = ['در حال اجرا', 'در انتظار تسویه', 'محاسبه قیمت'] as const;

export function orderStatusOptions(current?: string): Option[] {
  const base: Option[] = ORDER_STATUS_SUGGESTIONS.map((v) => ({ value: v, label: v }));
  if (current && !base.some((o) => o.value === current)) base.push({ value: current, label: current });
  return base;
}

/** پیشنهادهای ستون «منشأ» اقدام (متن آزاد می‌ماند). «تماس مشتری» برای ثبت نکتهٔ مشتری به‌شکل اقدام است. */
export const ACTION_ORIGIN_SUGGESTIONS = ['جلسه', 'تماس مشتری', 'پیام مشتری', 'PRD', 'سریع'] as const;

export const ACTION_STATUS_LABELS: Record<ActionStatus, string> = {
  open: 'باز',
  'in-progress': 'در حال انجام',
  done: 'انجام‌شده',
  cancelled: 'لغوشده',
};

export const MEETING_STATUS_LABELS: Record<MeetingStatus, string> = {
  scheduled: 'برنامه‌ریزی‌شده',
  held: 'برگزارشده',
  'not-held': 'برگزارنشده',
  cancelled: 'لغوشده',
};

export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  planned: 'برنامه‌ریزی‌شده',
  'in-progress': 'در حال انجام',
  delivered: 'تحویل‌شده',
  delayed: 'تأخیر',
};

export const PRD_STATUS_LABELS: Record<ProjectDocumentStatus, string> = {
  undefined: 'تعریف‌نشده',
  drafting: 'در حال نگارش',
  'awaiting-approval': 'در انتظار تأیید',
  approved: 'تأییدشده',
};

export const AGREEMENT_STATUS_LABELS: Record<AgreementStatus, string> = {
  none: 'ندارد',
  sent: 'ارسال‌شده',
  signed: 'امضاشده',
};

export const ASSET_KIND_LABELS: Record<AssetKind, string> = {
  document: 'سند',
  'drive-file': 'فایل Drive',
  website: 'سایت',
  design: 'طرح',
  other: 'دیگر',
};

/** نقش‌های کاری قابل انتخاب در فرم اعضا. مقدار قدیمی خارج از فهرست دست‌نخورده نمایش داده می‌شود. */
export const MEMBER_ROLES = ['مدیر', 'مدیر پروژه', 'مدیر فنی', 'برنامه‌نویس', 'طراح UI/UX', 'تحلیلگر', 'تست و کنترل کیفیت', 'پشتیبانی', 'سئو و محتوا', 'فروش و ارتباط با مشتری'] as const;

export function memberRoleOptions(current: string[] = []): Option[] {
  const base: Option[] = MEMBER_ROLES.map((r) => ({ value: r, label: r }));
  const extra = [...new Set(current.map((x) => x.trim()).filter((x) => x && !(MEMBER_ROLES as readonly string[]).includes(x)))];
  return [...base, ...extra.map((x) => ({ value: x, label: x }))];
}

/** سطح دسترسی در فرم اعضا؛ خالی یعنی همان نقش حساب ورود. */
export const ACCESS_LEVEL_OPTIONS: Option[] = [
  { value: 'admin', label: 'مدیر سامانه' },
  { value: 'editor', label: 'ویرایشگر' },
  { value: 'viewer', label: 'فقط مشاهده' },
];

/** بخش‌های رسمی (مطابق شیت پورتفوی). مقدار قدیمی مثل «داخلی» دست‌نخورده نمایش داده می‌شود. */
export const DEPARTMENTS = ['برنامه‌نویسی', 'سایت', 'سئو'] as const;

export function departmentOptions(current?: string): Option[] {
  const base: Option[] = DEPARTMENTS.map((d) => ({ value: d, label: d }));
  if (current && !DEPARTMENTS.includes(current as (typeof DEPARTMENTS)[number])) {
    base.push({ value: current, label: `${current} (قدیمی)` });
  }
  return base;
}

export const LABEL_COLORS: Record<string, string> = {
  orange: '#e87532',
  red: '#d24b3e',
  brown: '#8a5a3b',
  sand: '#b8873f',
  green: '#2f9a6a',
  blue: '#3b78c4',
  copper: '#bd6037',
};

export const LABEL_COLOR_NAMES: Record<string, string> = {
  orange: 'نارنجی',
  red: 'قرمز',
  brown: 'قهوه‌ای',
  sand: 'شنی',
  green: 'سبز',
  blue: 'آبی',
  copper: 'مسی',
};

export const toOptions = <T extends string>(map: Record<T, string>): Option<T>[] =>
  (Object.keys(map) as T[]).map((value) => ({ value, label: map[value] }));

/** نوع پروژه فقط اگر پیشوند کد DB یا CTR باشد. */
export function projectKind(code: string): 'development' | 'support' | null {
  const prefix = code.trim().toUpperCase().split('-')[0];
  if (prefix === 'DB') return 'development';
  if (prefix === 'CTR') return 'support';
  return null;
}

export const PROJECT_KIND_LABELS = { development: 'توسعه', support: 'پشتیبانی' } as const;

/** برچسب یکدست وضعیت سفارش در تراز؛ مقدار خالی همیشه «تراز: ثبت نشده» نمایش داده می‌شود. */
export const TARAZ_EMPTY_LABEL = 'ثبت نشده';
export function tarazLabel(orderStatus?: string | null): string {
  return `تراز: ${orderStatus?.trim() || TARAZ_EMPTY_LABEL}`;
}
