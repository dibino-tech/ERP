'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Calendar,
  Clock,
  CreditCard,
  FolderKanban,
  Gift,
  Layers,
  Link2,
  Printer,
  ReceiptText,
  UserRound,
  Wallet,
} from 'lucide-react';
import { toPersianDigits } from '../../jalali';
import {
  cooperationTypeLabel,
  formatCardNumber,
  formatIban,
  formatToman,
  type MonthlyPayslip,
  type PayslipPeriod,
  type PayslipStatus,
} from '../../payslip-domain';
import { Button, cx } from '../primitives';

type PayslipMemberInfo = {
  id: string;
  name: string;
  title: string;
  department: string;
  cooperationType: string;
};

type PayslipBankInfo = {
  bankName: string;
  cardNumber: string;
  iban: string;
};

type AdminMemberOption = {
  id: string;
  name: string;
  title: string;
  department: string;
};

export type PayslipApiResponse = {
  connected: boolean;
  matched: boolean;
  isAdmin: boolean;
  member: PayslipMemberInfo | null;
  tarazPerson: {
    id: string;
    name: string;
    cooperationType: string;
    bankAccount: PayslipBankInfo | null;
  } | null;
  availablePeriods: PayslipPeriod[];
  selectedPeriod: PayslipPeriod | null;
  payslip: MonthlyPayslip | null;
  members?: AdminMemberOption[];
  error?: string;
};

function StatusPill({ status }: { status: PayslipStatus }) {
  const styles: Record<PayslipStatus, { label: string; cls: string }> = {
    paid: {
      label: 'پرداخت‌شده',
      cls: 'bg-[#E8F7EE] text-[#15803D] border-[#BDE8CD]',
    },
    partially_paid: {
      label: 'پرداخت جزئی',
      cls: 'bg-[#FFF4E0] text-[#B45309] border-[#F2D299]',
    },
    created: {
      label: 'ثبت‌شده',
      cls: 'bg-[#EEEAFC] text-[#3A1FA6] border-[#D9D0FA]',
    },
  };
  const item = styles[status] ?? styles.created;
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold',
        item.cls,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {item.label}
    </span>
  );
}

function Amount({
  value,
  size = 'md',
  inverted = false,
}: {
  value: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  inverted?: boolean;
}) {
  const numCls = {
    sm: 'text-sm font-bold',
    md: 'text-base font-bold',
    lg: 'text-xl font-extrabold',
    xl: 'text-2xl sm:text-[26px] font-extrabold',
  }[size];
  const unitCls = inverted
    ? 'text-xs font-medium text-white/80'
    : 'text-[11px] font-medium text-muted';
  return (
    <span className="inline-flex items-baseline gap-1 tabular-nums">
      <span className={numCls}>{formatToman(value)}</span>
      <span className={unitCls}>تومان</span>
    </span>
  );
}

export function PayslipView() {
  const [data, setData] = useState<PayslipApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);

  const fetchPayslip = useCallback(
    async (opts?: { memberId?: string; year?: number | null; month?: number | null }) => {
      setLoading(true);
      setError('');
      try {
        const qs = new URLSearchParams();
        if (opts?.memberId) qs.set('memberId', opts.memberId);
        if (opts?.year && opts?.month) {
          qs.set('year', String(opts.year));
          qs.set('month', String(opts.month));
        }
        const query = qs.toString();
        const res = await fetch(`/api/payslips${query ? `?${query}` : ''}`, {
          cache: 'no-store',
        });
        const payload = (await res.json()) as PayslipApiResponse;
        if (!res.ok) {
          setError(payload.error || 'دریافت فیش حقوقی ناموفق بود.');
          return;
        }
        setData(payload);
        if (payload.member?.id && !opts?.memberId) {
          setSelectedMemberId(payload.member.id);
        }
        if (payload.selectedPeriod) {
          setSelectedYear(payload.selectedPeriod.year);
          setSelectedMonth(payload.selectedPeriod.month);
        } else {
          setSelectedYear(null);
          setSelectedMonth(null);
        }
      } catch {
        setError('خطا در ارتباط با سرور برای دریافت فیش حقوقی.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void fetchPayslip();
  }, [fetchPayslip]);

  // Distinct available years (only years where this user has payslips)
  const availableYears = useMemo(() => {
    const set = new Set<number>();
    for (const p of data?.availablePeriods ?? []) set.add(p.year);
    return Array.from(set).sort((a, b) => b - a);
  }, [data?.availablePeriods]);

  // Available months for the currently selected year (only months where this user has payslips)
  const availableMonthsForYear = useMemo(() => {
    if (!selectedYear) return [];
    return (data?.availablePeriods ?? [])
      .filter((p) => p.year === selectedYear)
      .sort((a, b) => b.month - a.month);
  }, [data?.availablePeriods, selectedYear]);

  function handleYearChange(year: number) {
    setSelectedYear(year);
    const months = (data?.availablePeriods ?? [])
      .filter((p) => p.year === year)
      .sort((a, b) => b.month - a.month);
    const nextMonth = months[0]?.month ?? null;
    setSelectedMonth(nextMonth);
    if (nextMonth) {
      void fetchPayslip({ memberId: selectedMemberId || undefined, year, month: nextMonth });
    }
  }

  function handleMonthChange(month: number) {
    setSelectedMonth(month);
    if (selectedYear) {
      void fetchPayslip({
        memberId: selectedMemberId || undefined,
        year: selectedYear,
        month,
      });
    }
  }

  function handleMemberChange(memberId: string) {
    setSelectedMemberId(memberId);
    setSelectedYear(null);
    setSelectedMonth(null);
    void fetchPayslip({ memberId });
  }

  const payslip = data?.payslip ?? null;
  const bank = data?.tarazPerson?.bankAccount ?? null;
  const hasBank = Boolean(bank && (bank.bankName || bank.cardNumber || bank.iban));

  const presentGroupCount = payslip
    ? [
        payslip.groups.monthly.length > 0,
        payslip.groups.hourly.length > 0,
        payslip.groups.bonus.length > 0,
        payslip.groups.project.length > 0,
      ].filter(Boolean).length
    : 0;

  return (
    <div className="payslip-print-root flex flex-col gap-5">
      {/* A4 Print Header (only visible in print/PDF) */}
      {payslip ? (
        <div className="hidden items-center justify-between border-b-2 border-[#3A1FA6] pb-3 print:flex">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/dibino-logo-light.png" alt="دیبینو" className="h-7 w-auto" />
            <span className="h-5 w-px bg-slate-300" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/loop-wordmark.svg" alt="Loop" className="h-6 w-auto" />
          </div>
          <div className="text-left">
            <div className="text-base font-extrabold text-[#14102B]">
              فیش حقوقی · {payslip.monthName} {toPersianDigits(payslip.year)}
            </div>
            <div className="text-xs text-[#6E6A85]">دوره: {payslip.periodRange}</div>
          </div>
        </div>
      ) : null}

      {/* Top Controls Bar (hidden in print) */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between print:hidden">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
            <ReceiptText className="size-5" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-fg">فیش حقوقی</h1>
            <p className="text-xs text-muted">منابع انسانی · فیش‌های ماهانهٔ شما (مبالغ به تومان)</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Admin-only member selector */}
          {data?.isAdmin && data.members && data.members.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <label htmlFor="payslip-member" className="sr-only">
                انتخاب همکار
              </label>
              <select
                id="payslip-member"
                className="field min-w-[165px] text-xs font-semibold"
                value={selectedMemberId}
                onChange={(e) => handleMemberChange(e.target.value)}
                disabled={loading}
              >
                {data.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.title ? ` · ${m.title}` : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {/* Year selector (only years with payslips) */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="payslip-year" className="sr-only">
              انتخاب سال
            </label>
            <select
              id="payslip-year"
              className="field min-w-[104px] text-xs font-semibold"
              value={selectedYear ?? ''}
              onChange={(e) => handleYearChange(Number(e.target.value))}
              disabled={loading || availableYears.length === 0}
            >
              {availableYears.length === 0 ? (
                <option value="">سال</option>
              ) : (
                availableYears.map((y) => (
                  <option key={y} value={y}>
                    سال {toPersianDigits(y)}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Month selector (only months in selected year with payslips) */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="payslip-month" className="sr-only">
              انتخاب ماه
            </label>
            <select
              id="payslip-month"
              className="field min-w-[120px] text-xs font-semibold"
              value={selectedMonth ?? ''}
              onChange={(e) => handleMonthChange(Number(e.target.value))}
              disabled={loading || availableMonthsForYear.length === 0}
            >
              {availableMonthsForYear.length === 0 ? (
                <option value="">ماه</option>
              ) : (
                availableMonthsForYear.map((p) => (
                  <option key={`${p.year}-${p.month}`} value={p.month}>
                    {p.monthName}
                  </option>
                ))
              )}
            </select>
          </div>

          <Button
            variant="secondary"
            icon={Printer}
            disabled={!payslip || loading}
            onClick={() => window.print()}
          >
            چاپ / ذخیره PDF
          </Button>
        </div>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 print:hidden">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Loading skeleton */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card h-28 animate-pulse p-5">
              <div className="h-3 w-24 rounded bg-surface-2" />
              <div className="mt-4 h-7 w-36 rounded bg-surface-2" />
            </div>
          ))}
        </div>
      ) : !data?.connected ? (
        <div className="card flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
            <Link2 className="size-7" />
          </span>
          <h2 className="text-base font-bold text-fg">اتصال سامانه تراز هنوز برقرار نشده است</h2>
          <p className="max-w-md text-sm text-muted">
            برای مشاهده فیش‌های حقوقی، مدیر سامانه باید ابتدا از بخش تنظیمات، اتصال OAuth تراز را
            فعال کند.
          </p>
          {data?.isAdmin ? (
            <Link
              href="/settings?tab=taraz"
              className="mt-1 inline-flex items-center gap-2 rounded-xl bg-accent bg-brand px-4 py-2.5 text-sm font-semibold text-on-accent"
            >
              <Link2 className="size-4" />
              رفتن به تنظیمات اتصال تراز
            </Link>
          ) : null}
        </div>
      ) : !data.matched ? (
        <div className="card flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-amber-50 text-amber-600">
            <UserRound className="size-7" />
          </span>
          <h2 className="text-base font-bold text-fg">
            حساب شما هنوز با پرسنل تراز تطبیق داده نشده است
          </h2>
          <p className="max-w-md text-sm text-muted">
            تطبیق به‌صورت خودکار از طریق شماره موبایل یا ایمیل انجام می‌شود. لطفاً از مدیر سامانه
            بخواهید اطلاعات تماس یا نگاشت دستی شما را در تنظیمات تراز بررسی کند.
          </p>
          {data.isAdmin ? (
            <Link
              href="/settings?tab=taraz"
              className="mt-1 inline-flex items-center gap-2 rounded-xl bg-accent bg-brand px-4 py-2.5 text-sm font-semibold text-on-accent"
            >
              مدیریت نگاشت پرسنل در تنظیمات
            </Link>
          ) : null}
        </div>
      ) : !payslip ? (
        <div className="card flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-surface-2 text-muted">
            <ReceiptText className="size-7" />
          </span>
          <h2 className="text-base font-bold text-fg">هنوز فیش حقوقی برای شما ثبت نشده است.</h2>
          <p className="max-w-md text-sm text-muted">
            به محض ثبت اولین رکورد حقوق و دستمزد در تراز، فیش ماهانه شما در این صفحه قابل مشاهده و
            چاپ خواهد بود.
          </p>
        </div>
      ) : (
        <>
          {/* KPI Strip (Option B: 4 cards) */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4 print:grid-cols-4 print:gap-2.5">
            {/* 1. Primary Gradient KPI: Total Payable */}
            <div
              className="payslip-card rounded-[20px] p-5 text-white shadow-sm"
              style={{ background: 'linear-gradient(135deg, #3A1FA6 0%, #7B4DFF 100%)' }}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-white/80">
                <span>جمع کل قابل پرداخت</span>
                <Wallet className="size-4 text-white/80" />
              </div>
              <div className="mt-3">
                <Amount value={payslip.totalToman} size="xl" inverted />
              </div>
              <div className="mt-2 text-[11px] text-white/80">
                {payslip.monthName} {toPersianDigits(payslip.year)} · {toPersianDigits(payslip.recordCount)}{' '}
                رکورد
              </div>
            </div>

            {/* 2. Paid */}
            <div className="payslip-card card p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-muted">
                <span>پرداخت‌شده</span>
                <CreditCard className="size-4 text-emerald-600" />
              </div>
              <div className="mt-3 text-fg">
                <Amount value={payslip.paidToman} size="xl" />
              </div>
              <div className="mt-2 text-[11px] text-muted">
                {payslip.lastPaidAtJalali
                  ? `آخرین واریز: ${payslip.lastPaidAtJalali}`
                  : 'بدون پرداخت ثبت‌شده'}
              </div>
            </div>

            {/* 3. Remaining (Amber highlight when > 0) */}
            <div
              className={cx(
                'payslip-card rounded-[20px] border p-5',
                payslip.remainingToman > 0
                  ? 'border-[#F2D299] bg-[#FFF7E8] text-[#B45309]'
                  : 'card text-fg',
              )}
            >
              <div
                className={cx(
                  'flex items-center justify-between text-xs font-semibold',
                  payslip.remainingToman > 0 ? 'text-[#B45309]' : 'text-muted',
                )}
              >
                <span>مانده قابل پرداخت</span>
                <Calendar className="size-4 opacity-75" />
              </div>
              <div className="mt-3">
                <Amount value={payslip.remainingToman} size="xl" />
              </div>
              <div
                className={cx(
                  'mt-2 text-[11px]',
                  payslip.remainingToman > 0 ? 'text-[#B45309]/85' : 'text-emerald-700 font-medium',
                )}
              >
                {payslip.remainingToman > 0 ? 'در انتظار تسویه' : 'تسویه شده'}
              </div>
            </div>

            {/* 4. Payment Status */}
            <div className="payslip-card card flex flex-col justify-between p-5">
              <div className="text-xs font-semibold text-muted">وضعیت پرداخت</div>
              <div className="mt-2.5">
                <StatusPill status={payslip.status} />
              </div>
              <div className="mt-2 text-[11px] text-muted">
                تاریخ پرداخت: <b className="text-fg">{payslip.lastPaidAtJalali || '—'}</b>
              </div>
            </div>
          </div>

          {/* 2-Column Option B Grid: Main Cards + Sidebar (320px) */}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px] print:grid-cols-[minmax(0,1fr)_235px] print:gap-3.5">
            {/* Main Column: Modular Record Cards */}
            <div
              className={cx(
                'grid grid-cols-1 gap-4',
                presentGroupCount > 1 ? 'md:grid-cols-2' : 'md:grid-cols-1',
              )}
            >
              {/* Monthly Card */}
              {payslip.groups.monthly.length > 0 ? (
                <section
                  className={cx(
                    'payslip-card card flex flex-col justify-between p-5',
                    presentGroupCount === 1 ? 'md:col-span-2' : '',
                  )}
                >
                  <div>
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-9 place-items-center rounded-xl bg-[#EEEAFC] text-[#3A1FA6]">
                          <Briefcase className="size-4" />
                        </span>
                        <div>
                          <h2 className="text-sm font-extrabold text-fg">حقوق ماهانه</h2>
                          <p className="text-[11px] text-muted">دوره {payslip.periodRange}</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {payslip.groups.monthly.map((item) => (
                        <div key={item.id} className="space-y-2">
                          <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm">
                            <span className="text-muted">مبلغ پایه ماهانه</span>
                            <Amount value={item.baseToman} size="sm" />
                          </div>
                          {item.bonusToman > 0 ? (
                            <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm">
                              <span className="text-muted">
                                {item.bonusDescription ? `پاداش (${item.bonusDescription})` : 'پاداش'}
                              </span>
                              <Amount value={item.bonusToman} size="sm" />
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                    <span className="text-xs font-bold text-muted">جمع حقوق ماهانه</span>
                    <Amount value={payslip.summary.monthlyToman} size="md" />
                  </div>
                </section>
              ) : null}

              {/* Hourly (Atra) Card */}
              {payslip.groups.hourly.length > 0 ? (
                <section
                  className={cx(
                    'payslip-card card flex flex-col justify-between p-5',
                    presentGroupCount === 1 ? 'md:col-span-2' : '',
                  )}
                >
                  <div>
                    <div className="mb-4 flex items-center gap-2.5">
                      <span className="grid size-9 place-items-center rounded-xl bg-sky-50 text-sky-700">
                        <Clock className="size-4" />
                      </span>
                      <div>
                        <h2 className="text-sm font-extrabold text-fg">کارکرد ساعتی آترا</h2>
                        <p className="text-[11px] text-muted">محاسبه بر اساس ساعات ثبت‌شده در آترا</p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {payslip.groups.hourly.map((item) => (
                        <div key={item.id} className="space-y-2.5">
                          {item.atraHours > 0 ? (
                            <div className="grid grid-cols-2 gap-2.5">
                              <div className="rounded-xl border border-line bg-surface-2/60 p-3">
                                <div className="text-[11px] text-muted">ساعت کارکرد آترا</div>
                                <div className="mt-1 text-base font-extrabold tabular-nums text-fg">
                                  {toPersianDigits(String(item.atraHours).replace('.', '٫'))}{' '}
                                  <span className="text-xs font-medium text-muted">ساعت</span>
                                </div>
                              </div>
                              <div className="rounded-xl border border-line bg-surface-2/60 p-3">
                                <div className="text-[11px] text-muted">نرخ هر ساعت</div>
                                <div className="mt-1 text-fg">
                                  <Amount value={item.hourlyRateToman} size="md" />
                                </div>
                              </div>
                            </div>
                          ) : null}

                          <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm">
                            <span className="text-muted">مبلغ کارکرد ساعتی</span>
                            <Amount value={item.baseToman} size="sm" />
                          </div>

                          {item.bonusToman > 0 ? (
                            <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm">
                              <span className="text-muted">
                                {item.bonusDescription ? `پاداش (${item.bonusDescription})` : 'پاداش'}
                              </span>
                              <Amount value={item.bonusToman} size="sm" />
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                    <span className="text-xs font-bold text-muted">جمع کارکرد ساعتی</span>
                    <Amount value={payslip.summary.hourlyToman} size="md" />
                  </div>
                </section>
              ) : null}

              {/* Bonus Card (comes before Project in Option B so full-width Project is last) */}
              {payslip.groups.bonus.length > 0 ? (
                <section
                  className={cx(
                    'payslip-card card flex flex-col justify-between p-5',
                    presentGroupCount === 1 ? 'md:col-span-2' : '',
                  )}
                >
                  <div>
                    <div className="mb-4 flex items-center gap-2.5">
                      <span className="grid size-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                        <Gift className="size-4" />
                      </span>
                      <div>
                        <h2 className="text-sm font-extrabold text-fg">پاداش جداگانه</h2>
                        <p className="text-[11px] text-muted">پاداش‌های ثبت‌شده در این ماه</p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {payslip.groups.bonus.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm"
                        >
                          <span className="text-fg">{item.bonusDescription || 'پاداش'}</span>
                          <Amount value={item.bonusToman} size="sm" />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                    <span className="text-xs font-bold text-muted">جمع پاداش</span>
                    <Amount value={payslip.summary.bonusToman} size="md" />
                  </div>
                </section>
              ) : null}

              {/* Project Share Card (full-width in Option B) */}
              {payslip.groups.project.length > 0 ? (
                <section className="payslip-card card flex flex-col justify-between p-5 md:col-span-2">
                  <div>
                    <div className="mb-4 flex items-center gap-2.5">
                      <span className="grid size-9 place-items-center rounded-xl bg-violet-50 text-violet-700">
                        <FolderKanban className="size-4" />
                      </span>
                      <div>
                        <h2 className="text-sm font-extrabold text-fg">سهم پروژه‌ها</h2>
                        <p className="text-[11px] text-muted">ریز سفارش‌ها و سهم پروژه‌ای این دوره</p>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {payslip.groups.project.map((item) => (
                        <div key={item.id} className="space-y-2">
                          {item.coverages.length > 0 ? (
                            item.coverages.map((cov, idx) => (
                              <div
                                key={`${item.id}-${cov.orderId || idx}`}
                                className="flex flex-col gap-1.5 rounded-xl bg-surface-2/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="flex flex-wrap items-center gap-2 text-sm">
                                  {cov.orderCode ? (
                                    <span
                                      dir="ltr"
                                      className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[#3A1FA6] ring-1 ring-line"
                                    >
                                      {cov.orderCode}
                                    </span>
                                  ) : null}
                                  <span className="font-medium text-fg">
                                    {cov.orderTitle || cov.orderCode || `سفارش ${cov.orderId}`}
                                  </span>
                                </div>
                                <Amount value={cov.amountToman} size="sm" />
                              </div>
                            ))
                          ) : (
                            <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3.5 py-2.5 text-sm">
                              <span className="text-muted">مبلغ پروژه‌ها</span>
                              <Amount value={item.baseToman} size="sm" />
                            </div>
                          )}

                          {item.bonusToman > 0 ? (
                            <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3.5 py-2.5 text-sm">
                              <span className="text-muted">
                                {item.bonusDescription
                                  ? `پاداش پروژه (${item.bonusDescription})`
                                  : 'پاداش پروژه'}
                              </span>
                              <Amount value={item.bonusToman} size="sm" />
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                    <span className="text-xs font-bold text-muted">جمع سهم پروژه‌ها</span>
                    <Amount value={payslip.summary.projectToman} size="md" />
                  </div>
                </section>
              ) : null}
            </div>

            {/* Sidebar Column (320px on desktop) */}
            <aside className="flex flex-col gap-4">
              {/* 1. Employee Details Card */}
              <div className="payslip-card card p-5">
                <div className="mb-3.5 flex items-center gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#EEEAFC] text-base font-extrabold text-[#3A1FA6]">
                    {(data.member?.name || data.tarazPerson?.name || '؟').slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-extrabold text-fg">
                      {data.member?.name || data.tarazPerson?.name}
                    </div>
                    {data.member?.title ? (
                      <div className="truncate text-xs text-muted">{data.member.title}</div>
                    ) : null}
                  </div>
                </div>
                <dl className="space-y-2 border-t border-line pt-3 text-xs">
                  {data.member?.department ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">دپارتمان</dt>
                      <dd className="font-semibold text-fg">{data.member.department}</dd>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted">نوع همکاری</dt>
                    <dd className="font-semibold text-fg">
                      {cooperationTypeLabel(
                        data.tarazPerson?.cooperationType || data.member?.cooperationType,
                      )}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted">دوره</dt>
                    <dd className="font-semibold text-fg">{payslip.periodRange}</dd>
                  </div>
                </dl>
              </div>

              {/* 2. Bank Transfer Card (only rendered if bank details exist) */}
              {hasBank && bank ? (
                <div className="payslip-card card p-5">
                  <div className="mb-3 flex items-center gap-2 text-xs font-extrabold text-fg">
                    <Building2 className="size-4 text-[#3A1FA6]" />
                    <span>اطلاعات واریز بانکی</span>
                  </div>
                  <dl className="space-y-2.5 text-xs">
                    {bank.bankName ? (
                      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between print:flex-col print:items-start">
                        <dt className="text-muted">بانک</dt>
                        <dd className="font-semibold text-fg">{bank.bankName}</dd>
                      </div>
                    ) : null}
                    {bank.cardNumber ? (
                      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between print:flex-col print:items-start">
                        <dt className="text-muted">شماره کارت</dt>
                        <dd className="font-mono font-semibold text-fg">
                          <span dir="ltr" className="whitespace-nowrap [unicode-bidi:isolate]">
                            {formatCardNumber(bank.cardNumber)}
                          </span>
                        </dd>
                      </div>
                    ) : null}
                    {bank.iban ? (
                      <div className="flex flex-col gap-0.5 print:flex-col print:items-start">
                        <dt className="text-muted">شماره شبا</dt>
                        <dd className="font-mono text-[11px] font-semibold text-fg">
                          <span dir="ltr" className="whitespace-nowrap [unicode-bidi:isolate]">
                            {formatIban(bank.iban)}
                          </span>
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              ) : null}

              {/* 3. Items Summary Card */}
              <div className="payslip-card card p-5">
                <div className="mb-3 flex items-center gap-2 text-xs font-extrabold text-fg">
                  <Layers className="size-4 text-[#3A1FA6]" />
                  <span>خلاصه اقلام</span>
                </div>
                <dl className="space-y-2 text-xs">
                  {payslip.summary.monthlyToman > 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">حقوق ماهانه</dt>
                      <dd>
                        <Amount value={payslip.summary.monthlyToman} size="sm" />
                      </dd>
                    </div>
                  ) : null}
                  {payslip.summary.hourlyToman > 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">کارکرد ساعتی آترا</dt>
                      <dd>
                        <Amount value={payslip.summary.hourlyToman} size="sm" />
                      </dd>
                    </div>
                  ) : null}
                  {payslip.summary.bonusToman > 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">پاداش جداگانه</dt>
                      <dd>
                        <Amount value={payslip.summary.bonusToman} size="sm" />
                      </dd>
                    </div>
                  ) : null}
                  {payslip.summary.projectToman > 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">سهم پروژه‌ها</dt>
                      <dd>
                        <Amount value={payslip.summary.projectToman} size="sm" />
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
                    <dt className="font-extrabold text-fg">جمع کل ماه</dt>
                    <dd className="text-[#3A1FA6]">
                      <Amount value={payslip.totalToman} size="md" />
                    </dd>
                  </div>
                </dl>
              </div>
            </aside>
          </div>

          <p className="text-center text-[11px] text-muted">
            این فیش به‌صورت خودکار از سامانه مالی تراز دیبینو دریافت شده و صرفاً جهت اطلاع‌رسانی همکار است.
          </p>
        </>
      )}
    </div>
  );
}
