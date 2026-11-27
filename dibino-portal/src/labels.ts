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
};

export const PHASE_STATUS_LABELS = { planned: 'برنامه‌ریزی‌شده', active: 'فعال', completed: 'تکمیل‌شده' } as const;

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
