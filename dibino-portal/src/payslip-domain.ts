import {
  gregorianToJalali,
  JALALI_MONTHS,
  jalaliMonthLength,
  toLatinDigits,
  toPersianDigits,
} from './jalali';
import type { WorkspaceMember } from './types';

export type TarazBankAccount = {
  bankName?: string | null;
  cardNumber?: string | null;
  iban?: string | null;
  accountNumber?: string | null;
};

export type TarazPerson = {
  id: string;
  _id?: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  roles?: string[];
  employee?: {
    cooperationType?: string | null;
    title?: string | null;
    department?: string | null;
  } | null;
  bankAccounts?: TarazBankAccount[] | null;
};

export type TarazFixedDecreeItem = {
  decreeId?: string | null;
  title?: string | null;
  kind?: 'recurring' | 'one_time' | string | null;
  scheduledAmountMinor?: number | null;
  appliedAmountMinor?: number | null;
  overrideNote?: string | null;
};

export type TarazPayrollCoverage = {
  orderId?: string | null;
  orderCode?: string | null;
  orderTitle?: string | null;
  amountMinor?: number | null;
  description?: string | null;
};

export type TarazPayrollRecord = {
  id?: string;
  _id?: string;
  employeeId?: string;
  kind: 'monthly' | 'hourly' | 'project' | 'bonus' | string;
  fromDate?: string | null;
  toDate?: string | null;
  baseAmountMinor?: number | null;
  bonusMinor?: number | null;
  bonusDescription?: string | null;
  fixedAmountMinor?: number | null;
  fixedPeriodMonth?: string | null;
  fixedDecreeItems?: TarazFixedDecreeItem[] | null;
  fixedOverrideNote?: string | null;
  atraHours?: number | null;
  hourlyRateMinor?: number | null;
  coverages?: TarazPayrollCoverage[] | null;
  totalMinor?: number | null;
  paidMinor?: number | null;
  status?: string | null;
  paidAt?: string | null;
  createdAt?: string | null;
  deletedAt?: string | null;
  voidedAt?: string | null;
  note?: string | null;
};

export type PayslipPeriod = {
  year: number;
  month: number;
  monthName: string;
};

export type PayslipStatus = 'paid' | 'partially_paid' | 'created';

export type PayslipMonthlyItem = {
  id: string;
  baseToman: number;
  bonusToman: number;
  bonusDescription: string;
  totalToman: number;
  paidToman: number;
  status: string;
};

export type PayslipHourlyItem = {
  id: string;
  atraHours: number;
  hourlyRateToman: number;
  baseToman: number;
  bonusToman: number;
  bonusDescription: string;
  totalToman: number;
  paidToman: number;
  status: string;
};

export type PayslipBonusItem = {
  id: string;
  bonusToman: number;
  bonusDescription: string;
  totalToman: number;
  paidToman: number;
  status: string;
};

export type PayslipProjectCoverageItem = {
  orderId: string;
  orderCode: string;
  orderTitle: string;
  amountToman: number;
};

export type PayslipFixedDecreeItem = {
  id: string;
  decreeId: string;
  title: string;
  kind: 'recurring' | 'one_time';
  scheduledToman: number;
  appliedToman: number;
  overrideNote: string;
};

export type PayslipProjectItem = {
  id: string;
  coverages: PayslipProjectCoverageItem[];
  baseToman: number;
  bonusToman: number;
  bonusDescription: string;
  totalToman: number;
  paidToman: number;
  status: string;
};

export type MonthlyPayslip = {
  year: number;
  month: number;
  monthName: string;
  periodRange: string;
  totalToman: number;
  paidToman: number;
  remainingToman: number;
  status: PayslipStatus;
  lastPaidAt: string | null;
  lastPaidAtJalali: string | null;
  recordCount: number;
  groups: {
    monthly: PayslipMonthlyItem[];
    hourly: PayslipHourlyItem[];
    bonus: PayslipBonusItem[];
    project: PayslipProjectItem[];
    fixedDecrees?: PayslipFixedDecreeItem[];
  };
  summary: {
    monthlyToman: number;
    hourlyToman: number;
    bonusToman: number;
    projectToman: number;
    fixedDecreesToman?: number;
  };
};

export type MemberMatchResult = {
  person: TarazPerson;
  matchKind: 'manual' | 'phone' | 'email';
};

/** تبدیل ریال تراز (*Minor) به تومان */
/** Round work hours to at most 2 decimal places. */
export function roundHours(hours?: number | null): number {
  const n = Number(hours ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100) / 100;
}

/** Format work hours in Persian digits with at most 2 decimal places (no trailing .00). */
export function formatHoursPersian(hours?: number | null): string {
  const rounded = roundHours(hours);
  const str = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return toPersianDigits(str.replace('.', '٫'));
}

export function rialToToman(amountMinor: number | null | undefined): number {
  if (typeof amountMinor !== 'number' || !Number.isFinite(amountMinor)) return 0;
  return Math.round(amountMinor / 10);
}

/** نرمال‌سازی شماره موبایل ایرانی به فرم 09xxxxxxxxx */
export function normalizeIranPhone(raw?: string | null): string {
  if (!raw) return '';
  const digits = toLatinDigits(raw).replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('0098') && digits.length === 14) return '0' + digits.slice(4);
  if (digits.startsWith('98') && digits.length === 12) return '0' + digits.slice(2);
  if (digits.startsWith('9') && digits.length === 10) return '0' + digits;
  if (digits.startsWith('09') && digits.length === 11) return digits;
  return digits;
}

export function normalizeEmail(raw?: string | null): string {
  return (raw ?? '').trim().toLowerCase();
}

export function getTarazPersonId(person: TarazPerson): string {
  return String(person.id || person._id || '');
}

export function matchMemberToTarazPerson(
  member: Pick<WorkspaceMember, 'id' | 'email' | 'phone'>,
  tarazEmployees: TarazPerson[],
  manualMappings: Record<string, string> = {},
): MemberMatchResult | null {
  const manualId = manualMappings[member.id]?.trim();
  if (manualId) {
    const manual = tarazEmployees.find((p) => getTarazPersonId(p) === manualId);
    if (manual) return { person: manual, matchKind: 'manual' };
  }

  const mPhone = normalizeIranPhone(member.phone);
  if (mPhone) {
    const byPhone = tarazEmployees.find((p) => {
      const p1 = normalizeIranPhone(p.phone);
      const p2 = normalizeIranPhone(p.mobile);
      return (p1 && p1 === mPhone) || (p2 && p2 === mPhone);
    });
    if (byPhone) return { person: byPhone, matchKind: 'phone' };
  }

  const mEmail = normalizeEmail(member.email);
  if (mEmail) {
    const byEmail = tarazEmployees.find((p) => normalizeEmail(p.email) === mEmail);
    if (byEmail) return { person: byEmail, matchKind: 'email' };
  }

  return null;
}

/**
 * کنترل دسترسی فیش حقوقی:
 * - کاربر عادی فقط می‌تواند فیش خودش را ببیند (اگر memberId دیگری بخواهد، forbidden برمی‌گردد).
 * - مدیر در صورت ارسال memberId می‌تواند فیش آن همکار را ببیند و در غیر این صورت فیش خودش را می‌بیند.
 */
export function resolveTargetMemberForPayslip(input: {
  isAdmin: boolean;
  requestedMemberId?: string | null;
  currentMember: WorkspaceMember | null;
  members: WorkspaceMember[];
}): { member: WorkspaceMember | null; forbidden: boolean } {
  const reqId = input.requestedMemberId?.trim() || '';
  if (!input.isAdmin) {
    if (reqId && reqId !== input.currentMember?.id) {
      return { member: null, forbidden: true };
    }
    return { member: input.currentMember, forbidden: false };
  }
  if (reqId) {
    const found = input.members.find((m) => m.id === reqId) ?? null;
    return { member: found, forbidden: false };
  }
  return { member: input.currentMember, forbidden: false };
}

function parseIsoDateToGregorian(raw?: string | null): [number, number, number] | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const direct = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (direct) {
    return [Number(direct[1]), Number(direct[2]), Number(direct[3])];
  }
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Tehran',
  }).formatToParts(dt);
  const y = Number(parts.find((p) => p.type === 'year')?.value);
  const m = Number(parts.find((p) => p.type === 'month')?.value);
  const d = Number(parts.find((p) => p.type === 'day')?.value);
  if (!y || !m || !d) return null;
  return [y, m, d];
}

export function formatJalaliLongDate(raw?: string | null): string | null {
  const g = parseIsoDateToGregorian(raw);
  if (!g) return null;
  const [jy, jm, jd] = gregorianToJalali(g[0], g[1], g[2]);
  const monthName = JALALI_MONTHS[jm - 1] ?? '';
  return toPersianDigits(`${jd} ${monthName} ${jy}`);
}

export function resolveRecordJalaliPeriod(record: TarazPayrollRecord): PayslipPeriod | null {
  const g = parseIsoDateToGregorian(record.fromDate) ?? parseIsoDateToGregorian(record.createdAt);
  if (!g) return null;
  const [jy, jm] = gregorianToJalali(g[0], g[1], g[2]);
  return {
    year: jy,
    month: jm,
    monthName: JALALI_MONTHS[jm - 1] ?? '',
  };
}

export function isActivePayrollRecord(record: TarazPayrollRecord): boolean {
  if (record.deletedAt || record.voidedAt) return false;
  const st = (record.status ?? '').toLowerCase();
  if (st === 'void' || st === 'voided' || st === 'deleted' || st === 'cancelled') return false;
  return true;
}

export type OrderLookup = Record<string, { code?: string; title?: string }>;

export function buildMonthlyPayslips(
  records: TarazPayrollRecord[],
  orders: OrderLookup = {},
): {
  availablePeriods: PayslipPeriod[];
  byPeriodKey: Map<string, MonthlyPayslip>;
} {
  const active = records.filter(isActivePayrollRecord);
  const grouped = new Map<string, { period: PayslipPeriod; items: TarazPayrollRecord[] }>();

  for (const rec of active) {
    const period = resolveRecordJalaliPeriod(rec);
    if (!period) continue;
    const key = `${period.year}-${String(period.month).padStart(2, '0')}`;
    const bucket = grouped.get(key);
    if (bucket) {
      bucket.items.push(rec);
    } else {
      grouped.set(key, { period, items: [rec] });
    }
  }

  const availablePeriods = Array.from(grouped.values())
    .map((g) => g.period)
    .sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month));

  const byPeriodKey = new Map<string, MonthlyPayslip>();

  for (const [key, { period, items }] of grouped.entries()) {
    const monthly: PayslipMonthlyItem[] = [];
    const hourly: PayslipHourlyItem[] = [];
    const bonus: PayslipBonusItem[] = [];
    const project: PayslipProjectItem[] = [];
    const fixedDecrees: PayslipFixedDecreeItem[] = [];

    let totalMinor = 0;
    let paidMinor = 0;
    let latestPaidTs = 0;
    let lastPaidAt: string | null = null;
    let minDay = 31;
    let maxDay = 1;
    let hasExplicitRange = false;

    for (const rec of items) {
      const id = String(rec.id || rec._id || '');
      const recBaseMinor = Number(rec.baseAmountMinor ?? 0) || 0;
      const recBonusMinor = Number(rec.bonusMinor ?? 0) || 0;
      const recFixedMinor = Number(rec.fixedAmountMinor ?? 0) || 0;
      const recTotalMinor =
        typeof rec.totalMinor === 'number' && Number.isFinite(rec.totalMinor)
          ? rec.totalMinor
          : recBaseMinor + recBonusMinor;
      const recPaidMinor = Number(rec.paidMinor ?? 0) || 0;

      totalMinor += recTotalMinor;
      paidMinor += recPaidMinor;

      if (rec.paidAt) {
        const ts = Date.parse(rec.paidAt);
        if (!Number.isNaN(ts) && ts >= latestPaidTs) {
          latestPaidTs = ts;
          lastPaidAt = rec.paidAt;
        }
      }

      const gFrom = parseIsoDateToGregorian(rec.fromDate);
      const gTo = parseIsoDateToGregorian(rec.toDate);
      if (gFrom) {
        const [jy, jm, jd] = gregorianToJalali(gFrom[0], gFrom[1], gFrom[2]);
        if (jy === period.year && jm === period.month) {
          minDay = Math.min(minDay, jd);
          maxDay = Math.max(maxDay, jd);
          hasExplicitRange = true;
        }
      }
      if (gTo) {
        const [jy, jm, jd] = gregorianToJalali(gTo[0], gTo[1], gTo[2]);
        if (jy === period.year && jm === period.month) {
          minDay = Math.min(minDay, jd);
          maxDay = Math.max(maxDay, jd);
          hasExplicitRange = true;
        }
      }

      const baseToman = rialToToman(recBaseMinor);
      const bonusToman = rialToToman(recBonusMinor);
      const fixedToman = rialToToman(recFixedMinor);
      const totalToman = Math.max(0, rialToToman(recTotalMinor) - fixedToman);
      const paidToman = rialToToman(recPaidMinor);
      const bonusDescription = (rec.bonusDescription ?? rec.note ?? '').trim();
      const status = (rec.status ?? 'created').toLowerCase();

      if (Array.isArray(rec.fixedDecreeItems) && rec.fixedDecreeItems.length > 0) {
        for (const item of rec.fixedDecreeItems) {
          const appliedToman = rialToToman(item.appliedAmountMinor);
          const scheduledToman = rialToToman(item.scheduledAmountMinor);
          const overrideNote = String(item.overrideNote ?? rec.fixedOverrideNote ?? '').trim();
          if (appliedToman > 0 || overrideNote) {
            fixedDecrees.push({
              id: `${id}-${item.decreeId || fixedDecrees.length}`,
              decreeId: String(item.decreeId ?? ''),
              title: String(item.title ?? 'حکم ثابت').trim() || 'حکم ثابت',
              kind: item.kind === 'one_time' ? 'one_time' : 'recurring',
              scheduledToman,
              appliedToman,
              overrideNote,
            });
          }
        }
      } else if (recFixedMinor > 0) {
        fixedDecrees.push({
          id: `${id}-fixed`,
          decreeId: '',
          title: 'حکم ثابت ماهانه',
          kind: 'recurring',
          scheduledToman: rialToToman(recFixedMinor),
          appliedToman: rialToToman(recFixedMinor),
          overrideNote: String(rec.fixedOverrideNote ?? '').trim(),
        });
      }

      if (rec.kind === 'monthly') {
        monthly.push({
          id,
          baseToman,
          bonusToman,
          bonusDescription,
          totalToman,
          paidToman,
          status,
        });
      } else if (rec.kind === 'hourly') {
        const hours = roundHours(rec.atraHours);
        const rateToman =
          typeof rec.hourlyRateMinor === 'number' && rec.hourlyRateMinor > 0
            ? rialToToman(rec.hourlyRateMinor)
            : hours > 0
              ? Math.round(baseToman / hours)
              : 0;
        hourly.push({
          id,
          atraHours: hours,
          hourlyRateToman: rateToman,
          baseToman,
          bonusToman,
          bonusDescription,
          totalToman,
          paidToman,
          status,
        });
      } else if (rec.kind === 'project') {
        const coverages: PayslipProjectCoverageItem[] = (rec.coverages ?? []).map((cov) => {
          const orderId = String(cov.orderId ?? '');
          const lookup = orderId ? orders[orderId] : undefined;
          return {
            orderId,
            orderCode: (cov.orderCode || lookup?.code || '').trim(),
            orderTitle: (cov.orderTitle || lookup?.title || cov.description || '').trim(),
            amountToman: rialToToman(cov.amountMinor),
          };
        });
        project.push({
          id,
          coverages,
          baseToman,
          bonusToman,
          bonusDescription,
          totalToman,
          paidToman,
          status,
        });
      } else {
        // bonus or fallback
        bonus.push({
          id,
          bonusToman: bonusToman || totalToman,
          bonusDescription: bonusDescription || 'پاداش',
          totalToman,
          paidToman,
          status,
        });
      }
    }

    const totalToman = rialToToman(totalMinor);
    const paidToman = rialToToman(paidMinor);
    const remainingToman = Math.max(0, totalToman - paidToman);

    let status: PayslipStatus = 'created';
    if (paidToman > 0 && remainingToman === 0) {
      status = 'paid';
    } else if (paidToman > 0 && remainingToman > 0) {
      status = 'partially_paid';
    }

    const monthLen = jalaliMonthLength(period.year, period.month);
    const startDay = hasExplicitRange ? minDay : 1;
    const endDay = hasExplicitRange ? Math.max(maxDay, startDay) : monthLen;
    const periodRange = toPersianDigits(
      `${startDay} تا ${endDay} ${period.monthName} ${period.year}`,
    );

    const summary = {
      monthlyToman: monthly.reduce((s, r) => s + r.totalToman, 0),
      hourlyToman: hourly.reduce((s, r) => s + r.totalToman, 0),
      bonusToman: bonus.reduce((s, r) => s + r.totalToman, 0),
      projectToman: project.reduce((s, r) => s + r.totalToman, 0),
      fixedDecreesToman: fixedDecrees.reduce((s, r) => s + r.appliedToman, 0),
    };

    byPeriodKey.set(key, {
      year: period.year,
      month: period.month,
      monthName: period.monthName,
      periodRange,
      totalToman,
      paidToman,
      remainingToman,
      status,
      lastPaidAt,
      lastPaidAtJalali: formatJalaliLongDate(lastPaidAt),
      recordCount: items.length,
      groups: { monthly, hourly, bonus, project, fixedDecrees },
      summary,
    });
  }

  return { availablePeriods, byPeriodKey };
}

export function formatToman(amount: number): string {
  const formatted = Math.round(amount).toLocaleString('en-US').replace(/,/g, '٬');
  return toPersianDigits(formatted);
}

export function formatCardNumber(raw?: string | null): string {
  if (!raw) return '';
  const digits = toLatinDigits(raw).replace(/\D+/g, '');
  if (!digits) return raw.trim();
  return digits.replace(/(.{4})(?=.)/g, '$1 ');
}

export function formatIban(raw?: string | null): string {
  if (!raw) return '';
  const clean = toLatinDigits(raw).replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  if (clean.startsWith('IR') && clean.length === 26) {
    return `IR ${clean.slice(2).replace(/(.{4})(?=.)/g, '$1 ')}`;
  }
  return clean.replace(/(.{4})(?=.)/g, '$1 ');
}

export function cooperationTypeLabel(raw?: string | null): string {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'monthly') return 'ماهانه';
  if (v === 'hourly') return 'ساعتی';
  if (v === 'project') return 'پروژه‌ای';
  return raw?.trim() || '—';
}

export type PayslipPublicationStatus = 'published' | 'draft' | 'unpublished';

export type PayslipPeriodWithStatus = PayslipPeriod & {
  publicationStatus?: PayslipPublicationStatus;
};

export type PayslipSnapshotMember = {
  id: string;
  name: string;
  title: string;
  department: string;
  cooperationType: string;
};

export type PayslipSnapshotTarazPerson = {
  id: string;
  name: string;
  cooperationType: string;
  bankAccount: {
    bankName: string;
    cardNumber: string;
    iban: string;
  } | null;
};

export type PayslipPublishedSnapshot = {
  payslip: MonthlyPayslip;
  member: PayslipSnapshotMember;
  tarazPerson: PayslipSnapshotTarazPerson;
};

export type PayslipPublicationRecord = {
  workspaceId: string;
  memberId: string;
  year: number;
  month: number;
  status: 'draft' | 'published';
  adminNote: string;
  publishedAt: Date | string | null;
  publishedBy: string | null;
  publishedSnapshot: PayslipPublishedSnapshot | null;
  notifiedAt: Date | string | null;
  updatedAt: Date | string;
  updatedBy: string;
  /** اختیاری؛ اسناد قدیمی بدون رسید همچنان معتبرند */
  hasReceipt?: boolean;
  receiptFileName?: string | null;
  receiptContentType?: string | null;
};

export type PayslipPublicationView = {
  status: PayslipPublicationStatus;
  adminNote: string;
  publishedAt: string | null;
  publishedAtJalali: string | null;
  publishedBy: string | null;
  notifiedAt: string | null;
  hasTarazChanges: boolean;
  hasReceipt: boolean;
  receiptFileName: string | null;
  receiptContentType: string | null;
};

export const MAX_PAYSLIP_RECEIPT_BYTES = 5 * 1024 * 1024;
export const PAYSLIP_RECEIPT_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;
export type PayslipReceiptContentType = (typeof PAYSLIP_RECEIPT_CONTENT_TYPES)[number];

export function detectPayslipReceiptContentType(
  bytes: Uint8Array,
): PayslipReceiptContentType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return 'application/pdf';
  }
  return null;
}

export function sanitizePayslipReceiptFileName(
  raw: unknown,
  contentType: PayslipReceiptContentType,
): string {
  const fallbackExt =
    contentType === 'image/jpeg'
      ? 'jpg'
      : contentType === 'image/png'
        ? 'png'
        : contentType === 'image/webp'
          ? 'webp'
          : 'pdf';
  const base = typeof raw === 'string' ? raw : '';
  const cleaned = base
    .replace(/[/\\?%*:|"<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  if (!cleaned) return `receipt.${fallbackExt}`;
  const lower = cleaned.toLowerCase();
  const hasExt =
    (contentType === 'image/jpeg' && (lower.endsWith('.jpg') || lower.endsWith('.jpeg'))) ||
    (contentType === 'image/png' && lower.endsWith('.png')) ||
    (contentType === 'image/webp' && lower.endsWith('.webp')) ||
    (contentType === 'application/pdf' && lower.endsWith('.pdf'));
  return hasExt ? cleaned : `${cleaned}.${fallbackExt}`;
}

export function validatePayslipReceiptUpload(input: {
  bytes: Uint8Array;
  fileName?: string | null;
  declaredType?: string | null;
}):
  | { ok: true; contentType: PayslipReceiptContentType; fileName: string; size: number }
  | { ok: false; error: string } {
  const size = input.bytes.byteLength;
  if (size <= 0) {
    return { ok: false, error: 'فایل رسید خالی است.' };
  }
  if (size > MAX_PAYSLIP_RECEIPT_BYTES) {
    return { ok: false, error: 'حجم فایل رسید نباید بیشتر از ۵ مگابایت باشد.' };
  }
  const contentType = detectPayslipReceiptContentType(input.bytes);
  if (!contentType) {
    return { ok: false, error: 'فقط تصویر JPEG، PNG، WebP یا فایل PDF مجاز است.' };
  }
  const declared = (input.declaredType ?? '').trim().toLowerCase();
  if (
    declared &&
    declared !== 'application/octet-stream' &&
    declared !== contentType &&
    !(contentType === 'image/jpeg' && declared === 'image/jpg')
  ) {
    return { ok: false, error: 'نوع فایل رسید با محتوای آن هم‌خوانی ندارد.' };
  }
  return {
    ok: true,
    contentType,
    fileName: sanitizePayslipReceiptFileName(input.fileName, contentType),
    size,
  };
}

export function payslipReceiptMetadataFromRecord(
  pub: Pick<PayslipPublicationRecord, 'hasReceipt' | 'receiptFileName' | 'receiptContentType'> | null,
): { hasReceipt: boolean; receiptFileName: string | null; receiptContentType: string | null } {
  const fileName = typeof pub?.receiptFileName === 'string' ? pub.receiptFileName.trim() : '';
  const contentType =
    typeof pub?.receiptContentType === 'string' ? pub.receiptContentType.trim() : '';
  const hasReceipt = Boolean(pub?.hasReceipt && fileName);
  return {
    hasReceipt,
    receiptFileName: hasReceipt ? fileName : null,
    receiptContentType: hasReceipt ? contentType || null : null,
  };
}

export function resolvePayslipReceiptAccess(input: {
  isAdmin: boolean;
  targetForbidden: boolean;
  targetMemberId: string | null;
  currentMemberId: string | null;
  publicationStatus: PayslipPublicationStatus | null;
  hasReceipt: boolean;
}): { ok: true } | { ok: false; status: 403 | 404; error: string } {
  if (input.targetForbidden) {
    return { ok: false, status: 403, error: 'شما فقط مجاز به مشاهده رسید فیش خودتان هستید.' };
  }
  if (!input.targetMemberId) {
    return { ok: false, status: 404, error: 'رسید فیش حقوقی یافت نشد.' };
  }
  if (!input.isAdmin && input.currentMemberId !== input.targetMemberId) {
    return { ok: false, status: 403, error: 'شما فقط مجاز به مشاهده رسید فیش خودتان هستید.' };
  }
  if (!input.hasReceipt) {
    return { ok: false, status: 404, error: 'رسید فیش حقوقی یافت نشد.' };
  }
  if (!input.isAdmin && input.publicationStatus !== 'published') {
    return { ok: false, status: 404, error: 'رسید فیش حقوقی یافت نشد.' };
  }
  return { ok: true };
}

export function canShowPayslipReceiptDownload(input: {
  isAdmin: boolean;
  hasReceipt: boolean;
  publicationStatus: PayslipPublicationStatus | null | undefined;
}): boolean {
  if (!input.hasReceipt) return false;
  if (input.isAdmin) return true;
  return input.publicationStatus === 'published';
}

export const MAX_ADMIN_NOTE_LENGTH = 2000;

export function sanitizeAdminNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n/g, '\n').trim().slice(0, MAX_ADMIN_NOTE_LENGTH);
}

export function payslipPeriodKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function jalaliMonthName(month: number): string {
  return JALALI_MONTHS[month - 1] ?? String(month);
}

export function havePayslipNumbersChanged(
  published: MonthlyPayslip | null | undefined,
  live: MonthlyPayslip | null | undefined,
): boolean {
  if (!published || !live) return false;
  if (
    published.totalToman !== live.totalToman ||
    published.paidToman !== live.paidToman ||
    published.remainingToman !== live.remainingToman ||
    published.status !== live.status ||
    published.recordCount !== live.recordCount
  ) {
    return true;
  }
  return (
    JSON.stringify(published.summary) !== JSON.stringify(live.summary) ||
    JSON.stringify(published.groups) !== JSON.stringify(live.groups)
  );
}

/** دوره‌های قابل مشاهده برای کارمند: فقط ماه‌های منتشرشده همان کاربر، جدیدترین اول */
export function buildEmployeePublishedPeriods(
  publications: PayslipPublicationRecord[],
): PayslipPeriodWithStatus[] {
  return publications
    .filter((p) => p.status === 'published' && Boolean(p.publishedSnapshot?.payslip))
    .map((p) => ({
      year: p.year,
      month: p.month,
      monthName: p.publishedSnapshot?.payslip.monthName || jalaliMonthName(p.month),
      publicationStatus: 'published' as const,
    }))
    .sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month));
}

/** ترکیب دوره‌های زنده تراز با وضعیت انتشار در لوپ برای نمایش مدیر */
export function mergeAdminPeriodsWithPublications(
  tarazPeriods: PayslipPeriod[],
  publications: PayslipPublicationRecord[],
): PayslipPeriodWithStatus[] {
  const pubMap = new Map<string, PayslipPublicationRecord>();
  for (const pub of publications) {
    pubMap.set(payslipPeriodKey(pub.year, pub.month), pub);
  }

  const outMap = new Map<string, PayslipPeriodWithStatus>();
  for (const period of tarazPeriods) {
    const key = payslipPeriodKey(period.year, period.month);
    const pub = pubMap.get(key);
    outMap.set(key, {
      ...period,
      publicationStatus: pub ? pub.status : 'unpublished',
    });
  }

  for (const pub of publications) {
    if (pub.status !== 'published' || !pub.publishedSnapshot?.payslip) continue;
    const key = payslipPeriodKey(pub.year, pub.month);
    if (!outMap.has(key)) {
      outMap.set(key, {
        year: pub.year,
        month: pub.month,
        monthName: pub.publishedSnapshot.payslip.monthName || jalaliMonthName(pub.month),
        publicationStatus: 'published',
      });
    }
  }

  return Array.from(outMap.values()).sort((a, b) =>
    b.year !== a.year ? b.year - a.year : b.month - a.month,
  );
}

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function buildPayslipPublicationView(
  pub: PayslipPublicationRecord | null,
  livePayslip?: MonthlyPayslip | null,
): PayslipPublicationView {
  if (!pub) {
    return {
      status: 'unpublished',
      adminNote: '',
      publishedAt: null,
      publishedAtJalali: null,
      publishedBy: null,
      notifiedAt: null,
      hasTarazChanges: false,
      hasReceipt: false,
      receiptFileName: null,
      receiptContentType: null,
    };
  }
  const publishedAt = toIsoOrNull(pub.publishedAt);
  const receipt = payslipReceiptMetadataFromRecord(pub);
  return {
    status: pub.status,
    adminNote: pub.adminNote ?? '',
    publishedAt,
    publishedAtJalali: formatJalaliLongDate(publishedAt),
    publishedBy: pub.publishedBy ?? null,
    notifiedAt: toIsoOrNull(pub.notifiedAt),
    hasTarazChanges:
      pub.status === 'published' && Boolean(livePayslip)
        ? havePayslipNumbersChanged(pub.publishedSnapshot?.payslip, livePayslip)
        : false,
    hasReceipt: receipt.hasReceipt,
    receiptFileName: receipt.receiptFileName,
    receiptContentType: receipt.receiptContentType,
  };
}
