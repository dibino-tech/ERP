'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  BellRing,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  CreditCard,
  EyeOff,
  FolderKanban,
  Gift,
  Layers,
  Link2,
  LoaderCircle,
  MessageSquareText,
  Paperclip,
  Printer,
  ReceiptText,
  RefreshCw,
  Save,
  Send,
  Trash2,
  Upload,
  UserRound,
  Wallet,
} from 'lucide-react';
import { toPersianDigits } from '../../jalali';
import { formatHoursPersian } from '../../payslip-domain';
import {
  canShowPayslipReceiptDownload,
  cooperationTypeLabel,
  formatCardNumber,
  formatIban,
  formatToman,
  MAX_ADMIN_NOTE_LENGTH,
  MAX_PAYSLIP_RECEIPT_BYTES,
  type MonthlyPayslip,
  type PayslipPeriodWithStatus,
  type PayslipPublicationView,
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
  availablePeriods: PayslipPeriodWithStatus[];
  selectedPeriod: PayslipPeriodWithStatus | null;
  payslip: MonthlyPayslip | null;
  publication?: PayslipPublicationView | null;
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

function publicationFileName(publication: PayslipPublicationView | null | undefined): string {
  return publication?.receiptFileName?.trim() || 'payslip-receipt';
}

function Amount({
  value,
  size = 'md',
  inverted = false,
  kpi = false,
}: {
  value: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  inverted?: boolean;
  kpi?: boolean;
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
      <span className={cx(numCls, kpi && 'payslip-print-kpi-amount')}>{formatToman(value)}</span>
      <span className={unitCls}>تومان</span>
    </span>
  );
}

export function PayslipView() {
  const searchParams = useSearchParams();
  const initialYearParam = Number(searchParams.get('year') || '') || null;
  const initialMonthParam = Number(searchParams.get('month') || '') || null;
  const initialMemberParam = searchParams.get('memberId') || '';

  const [data, setData] = useState<PayslipApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedMemberId, setSelectedMemberId] = useState<string>(initialMemberParam);
  const [selectedYear, setSelectedYear] = useState<number | null>(initialYearParam);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(initialMonthParam);

  // Admin publication / note editor state
  const [noteDraft, setNoteDraft] = useState('');
  const [actionBusy, setActionBusy] = useState<'' | 'save' | 'publish' | 'unpublish' | 'receipt' | 'receipt-delete' | 'download'>('');
  const [actionMessage, setActionMessage] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [receiptError, setReceiptError] = useState('');
  const [printBusy, setPrintBusy] = useState(false);

  const fetchPayslip = useCallback(
    async (opts?: { memberId?: string; year?: number | null; month?: number | null }) => {
      setLoading(true);
      setError('');
      setActionMessage(null);
      setReceiptError('');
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
        setNoteDraft(payload.publication?.adminNote ?? '');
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
    // Initial load from URL params; fetchPayslip updates local view state.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-only payslip fetch
    void fetchPayslip({
      memberId: initialMemberParam || undefined,
      year: initialYearParam,
      month: initialMonthParam,
    });
    // Only run on initial mount with URL params
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPayslip]);

  // Distinct available years (only years where this user has payslips)
  const availableYears = useMemo(() => {
    const set = new Set<number>();
    for (const p of data?.availablePeriods ?? []) set.add(p.year);
    return Array.from(set).sort((a, b) => b - a);
  }, [data?.availablePeriods]);

  // Available months for the currently selected year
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

  async function handleSaveDraftNote() {
    if (!data?.isAdmin || !data.member || !data.selectedPeriod) return;
    setActionBusy('save');
    setActionMessage(null);
    try {
      const res = await fetch('/api/payslips/publication', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: data.member.id,
          year: data.selectedPeriod.year,
          month: data.selectedPeriod.month,
          adminNote: noteDraft,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        publication?: PayslipPublicationView;
        error?: string;
      };
      if (!res.ok || !json.publication) {
        setActionMessage({ kind: 'err', text: json.error || 'ذخیره توضیحات ناموفق بود.' });
        return;
      }
      const nextPub = json.publication;
      setNoteDraft(nextPub.adminNote);
      setData((prev) =>
        prev
          ? {
              ...prev,
              publication: nextPub,
              availablePeriods: prev.availablePeriods.map((p) =>
                p.year === prev.selectedPeriod?.year && p.month === prev.selectedPeriod?.month
                  ? { ...p, publicationStatus: nextPub.status }
                  : p,
              ),
            }
          : prev,
      );
      setActionMessage({ kind: 'ok', text: 'توضیحات مدیر ذخیره شد.' });
    } catch {
      setActionMessage({ kind: 'err', text: 'خطا در ارتباط با سرور هنگام ذخیره توضیحات.' });
    } finally {
      setActionBusy('');
    }
  }

  async function handlePublish(action: 'publish' | 'unpublish') {
    if (!data?.isAdmin || !data.member || !data.selectedPeriod) return;
    setActionBusy(action);
    setActionMessage(null);
    try {
      const res = await fetch('/api/payslips/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: data.member.id,
          year: data.selectedPeriod.year,
          month: data.selectedPeriod.month,
          adminNote: noteDraft,
          action,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        publication?: PayslipPublicationView;
        notificationSent?: boolean;
        notificationDetails?: { message?: string };
        error?: string;
      };
      if (!res.ok || !json.publication) {
        setActionMessage({
          kind: 'err',
          text: json.error || (action === 'publish' ? 'انتشار فیش ناموفق بود.' : 'لغو انتشار ناموفق بود.'),
        });
        return;
      }
      const nextPub = json.publication;
      setNoteDraft(nextPub.adminNote);
      setData((prev) =>
        prev
          ? {
              ...prev,
              publication: nextPub,
              availablePeriods: prev.availablePeriods.map((p) =>
                p.year === prev.selectedPeriod?.year && p.month === prev.selectedPeriod?.month
                  ? { ...p, publicationStatus: nextPub.status }
                  : p,
              ),
            }
          : prev,
      );
      if (action === 'publish') {
        setActionMessage({
          kind: 'ok',
          text: json.notificationDetails?.message || 'فیش حقوقی با موفقیت منتشر شد.',
        });
      } else {
        setActionMessage({
          kind: 'ok',
          text: 'انتشار فیش لغو شد و دیگر برای همکار نمایش داده نمی‌شود.',
        });
      }
    } catch {
      setActionMessage({ kind: 'err', text: 'خطا در ارتباط با سرور.' });
    } finally {
      setActionBusy('');
    }
  }

  function receiptQuery(inline = false): string | null {
    if (!data?.member || !data.selectedPeriod) return null;
    const qs = new URLSearchParams({
      memberId: data.member.id,
      year: String(data.selectedPeriod.year),
      month: String(data.selectedPeriod.month),
    });
    if (inline) qs.set('inline', '1');
    return `/api/payslips/receipt?${qs.toString()}`;
  }

  async function handleReceiptFileChange(file: File | null) {
    if (!file || !data?.isAdmin || !data.member || !data.selectedPeriod) return;
    setReceiptError('');
    if (file.size > MAX_PAYSLIP_RECEIPT_BYTES) {
      setReceiptError('حجم فایل رسید نباید بیشتر از ۵ مگابایت باشد.');
      return;
    }
    setActionBusy('receipt');
    setActionMessage(null);
    try {
      const form = new FormData();
      form.set('memberId', data.member.id);
      form.set('year', String(data.selectedPeriod.year));
      form.set('month', String(data.selectedPeriod.month));
      form.set('file', file);
      const res = await fetch('/api/payslips/receipt', { method: 'POST', body: form });
      const json = (await res.json()) as {
        ok?: boolean;
        publication?: PayslipPublicationView;
        error?: string;
      };
      if (!res.ok || !json.publication) {
        setReceiptError(json.error || 'آپلود رسید ناموفق بود.');
        return;
      }
      const nextPub = json.publication;
      setData((prev) =>
        prev
          ? {
              ...prev,
              publication: nextPub,
              availablePeriods: prev.availablePeriods.map((p) =>
                p.year === prev.selectedPeriod?.year && p.month === prev.selectedPeriod?.month
                  ? { ...p, publicationStatus: nextPub.status }
                  : p,
              ),
            }
          : prev,
      );
      setActionMessage({ kind: 'ok', text: 'رسید این ماه ذخیره شد.' });
    } catch {
      setReceiptError('خطا در ارتباط با سرور هنگام آپلود رسید.');
    } finally {
      setActionBusy('');
    }
  }

  async function handleDeleteReceipt() {
    if (!data?.isAdmin || !data.member || !data.selectedPeriod) return;
    const qs = receiptQuery();
    if (!qs) return;
    setActionBusy('receipt-delete');
    setActionMessage(null);
    setReceiptError('');
    try {
      const res = await fetch(qs, { method: 'DELETE' });
      const json = (await res.json()) as {
        ok?: boolean;
        publication?: PayslipPublicationView;
        error?: string;
      };
      if (!res.ok) {
        setReceiptError(json.error || 'حذف رسید ناموفق بود.');
        return;
      }
      const nextPub = json.publication ?? null;
      setData((prev) => (prev ? { ...prev, publication: nextPub } : prev));
      setActionMessage({ kind: 'ok', text: 'رسید این ماه حذف شد.' });
    } catch {
      setReceiptError('خطا در ارتباط با سرور هنگام حذف رسید.');
    } finally {
      setActionBusy('');
    }
  }

  async function handleDownloadReceipt() {
    const qs = receiptQuery();
    if (!qs) return;
    setActionBusy('download');
    try {
      const res = await fetch(qs, { cache: 'no-store' });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error || 'دانلود رسید ناموفق بود.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = publicationFileName(data?.publication);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('خطا در ارتباط با سرور هنگام دانلود رسید.');
    } finally {
      setActionBusy('');
    }
  }

  async function handlePrintPayslip() {
    setPrintBusy(true);
    try {
      if (data?.publication?.hasReceipt) {
        const qs = receiptQuery(true);
        if (qs) {
          await fetch(qs, { cache: 'no-store' }).catch(() => undefined);
        }
        const img = document.querySelector<HTMLImageElement>('[data-testid="payslip-print-receipt-image"]');
        if (img && !img.complete) {
          await new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          });
        }
      }
      window.print();
    } finally {
      setPrintBusy(false);
    }
  }

  const payslip = data?.payslip ?? null;
  const publication = data?.publication ?? null;
  const bank = data?.tarazPerson?.bankAccount ?? null;
  const hasBank = Boolean(bank && (bank.bankName || bank.cardNumber || bank.iban));
  const showReceiptDownload = canShowPayslipReceiptDownload({
    isAdmin: Boolean(data?.isAdmin),
    hasReceipt: Boolean(publication?.hasReceipt),
    publicationStatus: publication?.status,
  });
  const receiptPreviewUrl = publication?.hasReceipt ? receiptQuery(true) : null;
  const receiptIsPdf = (publication?.receiptContentType || '').includes('pdf');

  // Admin sees live preview of what they type in the note box; employee sees published adminNote
  const displayedAdminNote = (data?.isAdmin ? noteDraft : publication?.adminNote ?? '').trim();


  return (
    <div className="payslip-print-root flex flex-col gap-5">
      {/* A4 Print Header (only visible in print/PDF, identical on mobile & desktop) */}
      {payslip ? (
        <div className="payslip-print-header hidden items-center justify-between border-b-2 border-[#3A1FA6] px-1 pb-3 print:flex">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/dibino-logo-light.png" alt="دیبینو" className="h-7 w-auto" />
            <span className="h-5 w-px bg-slate-300" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/loop-wordmark.svg" alt="Loop" className="h-6 w-auto" />
          </div>
          <div className="text-left">
            <div className="text-sm font-extrabold text-[#14102b]">
              فیش حقوقی — {payslip.monthName} {toPersianDigits(payslip.year)}
            </div>
            <div className="text-[11px] text-slate-600">
              {data?.member?.name || data?.tarazPerson?.name || ''}
              {data?.member?.title ? ` · ${data.member.title}` : ''}
            </div>
          </div>
        </div>
      ) : null}

      {/* Top Page Header & Controls (hidden in print) */}
      <div
        className="payslip-no-print flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between print:hidden"
        data-print-hide="1"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#3A1FA6]/10 text-[#3A1FA6]">
            <ReceiptText className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-fg sm:text-xl">فیش حقوقی</h1>
            <p className="text-xs text-muted">
              {payslip
                ? `دوره ${payslip.monthName} ${toPersianDigits(payslip.year)} (${payslip.periodRange})`
                : data?.isAdmin
                  ? 'بررسی، افزودن توضیحات و انتشار فیش حقوقی اعضای تیم'
                  : 'مشاهده و چاپ فیش‌های حقوقی منتشرشده شما'}
            </p>
          </div>
        </div>

        {/* Selectors & Print button */}
        <div className="flex flex-wrap items-center gap-2.5">
          {data?.isAdmin && data.members && data.members.length > 0 ? (
            <label className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs">
              <UserRound className="size-3.5 text-muted" />
              <span className="text-muted">همکار:</span>
              <select
                value={selectedMemberId || data.member?.id || ''}
                onChange={(e) => handleMemberChange(e.target.value)}
                className="bg-transparent font-bold text-fg outline-none"
                aria-label="انتخاب همکار"
                data-testid="payslip-member-select"
              >
                {data.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {availableYears.length > 0 ? (
            <>
              <label className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs">
                <Calendar className="size-3.5 text-muted" />
                <span className="text-muted">سال:</span>
                <select
                  value={selectedYear ?? ''}
                  onChange={(e) => handleYearChange(Number(e.target.value))}
                  className="bg-transparent font-bold text-fg outline-none"
                  aria-label="انتخاب سال"
                  data-testid="payslip-year-select"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {toPersianDigits(y)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs">
                <span className="text-muted">ماه:</span>
                <select
                  value={selectedMonth ?? ''}
                  onChange={(e) => handleMonthChange(Number(e.target.value))}
                  className="bg-transparent font-bold text-fg outline-none"
                  aria-label="انتخاب ماه"
                  data-testid="payslip-month-select"
                >
                  {availableMonthsForYear.map((p) => (
                    <option key={`${p.year}-${p.month}`} value={p.month}>
                      {p.monthName}
                      {data?.isAdmin
                        ? p.publicationStatus === 'published'
                          ? ' ✓ منتشرشده'
                          : p.publicationStatus === 'draft'
                            ? ' (پیش‌نویس)'
                            : ' (در انتظار تأیید)'
                        : ''}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : null}

          {payslip ? (
            <Button
              type="button"
              variant="primary"
              disabled={printBusy}
              onClick={() => void handlePrintPayslip()}
              className="gap-2 rounded-xl bg-[#3A1FA6] text-white hover:bg-[#311a8f]"
              data-testid="payslip-print-btn"
            >
              {printBusy ? <LoaderCircle className="size-4 animate-spin" /> : <Printer className="size-4" />}
              چاپ / دانلود PDF
            </Button>
          ) : null}

          {payslip && showReceiptDownload ? (
            <Button
              type="button"
              variant="secondary"
              disabled={actionBusy === 'download'}
              onClick={() => void handleDownloadReceipt()}
              className="gap-2 rounded-xl"
              data-testid="payslip-receipt-download-btn"
            >
              {actionBusy === 'download' ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Download className="size-4" />
              )}
              دانلود رسید
            </Button>
          ) : null}
        </div>
      </div>

      {/* Admin Approval, Manager Note & Publish Control Panel (hidden in print & for employees) */}
      {data?.isAdmin && payslip && data.selectedPeriod ? (
        <section
          className="payslip-no-print card border-accent/30 bg-surface p-4 sm:p-5 print:hidden"
          data-print-hide="1"
          data-testid="payslip-admin-panel"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-fg">وضعیت صدور و انتشار فیش:</span>
              {publication?.status === 'published' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BDE8CD] bg-[#E8F7EE] px-3 py-1 text-xs font-bold text-[#15803D]">
                  <CheckCircle2 className="size-3.5" />
                  منتشرشده{publication.publishedAtJalali ? ` در ${publication.publishedAtJalali}` : ''}
                </span>
              ) : publication?.status === 'draft' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F2D299] bg-[#FFF4E0] px-3 py-1 text-xs font-bold text-[#B45309]">
                  <Clock className="size-3.5" />
                  پیش‌نویس (منتشر نشده برای همکار)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F2D299] bg-[#FFF4E0] px-3 py-1 text-xs font-bold text-[#B45309]">
                  <Clock className="size-3.5" />
                  در انتظار تأیید و انتشار مدیر
                </span>
              )}

              {publication?.hasTarazChanges ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                  <RefreshCw className="size-3" />
                  ارقام تراز پس از انتشار تغییر کرده است
                </span>
              ) : null}
            </div>

            <div className="text-[11px] text-muted">
              تراز فقط منبع اطلاعات است؛ تا زمانی که فیش را منتشر نکنید برای همکار نمایش داده نمی‌شود.
            </div>
          </div>

          <div className="mt-3.5">
            <label className="block">
              <span className="mb-1.5 flex items-center justify-between text-xs font-bold text-fg">
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquareText className="size-3.5 text-[#3A1FA6]" />
                  توضیحات مدیر (نمایش در فیش حقوقی همکار)
                </span>
                <span className="text-[11px] font-normal text-muted">
                  {toPersianDigits(noteDraft.length)} / {toPersianDigits(MAX_ADMIN_NOTE_LENGTH)}
                </span>
              </span>
              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value.slice(0, MAX_ADMIN_NOTE_LENGTH))}
                rows={2}
                placeholder="مثلاً توضیح پاداش، کسر یا اضافه، زمان تسویه یا پیام برای همکار قبل از انتشار فیش…"
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-fg placeholder:text-muted/70 focus:border-[#3A1FA6] focus:outline-none"
                data-testid="payslip-admin-note-input"
              />
            </label>
          </div>

          <div className="mt-3.5">
            <label className="block" htmlFor="payslip-receipt-file">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-fg">
                <Paperclip className="size-3.5 text-[#3A1FA6]" />
                رسید این ماه (اختیاری)
              </span>
              <input
                id="payslip-receipt-file"
                name="payslip-receipt-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                disabled={Boolean(actionBusy)}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  void handleReceiptFileChange(file);
                }}
                className="block w-full text-xs text-fg file:me-3 file:rounded-lg file:border-0 file:bg-[#EEEAFC] file:px-3 file:py-2 file:text-xs file:font-bold file:text-[#3A1FA6]"
                data-testid="payslip-receipt-input"
              />
            </label>
            <p className="mt-1.5 text-[11px] text-muted">
              JPEG، PNG، WebP یا PDF تا ۵ مگابایت. نبودن رسید مانع انتشار نمی‌شود. رسید پیش از انتشار فقط برای مدیر دیده می‌شود.
            </p>
            {publication?.hasReceipt ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-fg">
                  <Upload className="size-3.5 text-[#3A1FA6]" />
                  {publication.receiptFileName || 'رسید ذخیره‌شده'}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={Boolean(actionBusy)}
                  onClick={() => void handleDeleteReceipt()}
                  className="gap-1.5 rounded-xl text-red-700 hover:bg-red-50"
                  data-testid="payslip-receipt-delete-btn"
                >
                  {actionBusy === 'receipt-delete' ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  حذف رسید
                </Button>
              </div>
            ) : null}
            {receiptError ? (
              <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
                {receiptError}
              </p>
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={Boolean(actionBusy)}
                onClick={() => void handleSaveDraftNote()}
                className="gap-1.5 rounded-xl"
                data-testid="payslip-save-draft-btn"
              >
                {actionBusy === 'save' ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                ذخیره پیش‌نویس توضیحات
              </Button>

              {publication?.status === 'published' ? (
                <>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={Boolean(actionBusy)}
                    onClick={() => void handlePublish('publish')}
                    className="gap-1.5 rounded-xl bg-[#3A1FA6] text-white hover:bg-[#311a8f]"
                    data-testid="payslip-republish-btn"
                  >
                    {actionBusy === 'publish' ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <RefreshCw className="size-4" />
                    )}
                    به‌روزرسانی و انتشار مجدد
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={Boolean(actionBusy)}
                    onClick={() => void handlePublish('unpublish')}
                    className="gap-1.5 rounded-xl text-red-700 hover:bg-red-50"
                    data-testid="payslip-unpublish-btn"
                  >
                    {actionBusy === 'unpublish' ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <EyeOff className="size-4" />
                    )}
                    لغو انتشار
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  disabled={Boolean(actionBusy)}
                  onClick={() => void handlePublish('publish')}
                  className="gap-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
                  data-testid="payslip-publish-btn"
                >
                  {actionBusy === 'publish' ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  تأیید و انتشار فیش + ارسال اعلان
                </Button>
              )}
            </div>

            {publication?.notifiedAt ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <BellRing className="size-3.5" />
                اعلان انتشار برای همکار ارسال شده است
              </span>
            ) : null}
          </div>

          {actionMessage ? (
            <div
              className={cx(
                'mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold',
                actionMessage.kind === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800',
              )}
              role="status"
            >
              {actionMessage.kind === 'ok' ? (
                <CheckCircle2 className="size-4 shrink-0" />
              ) : (
                <AlertCircle className="size-4 shrink-0" />
              )}
              <span>{actionMessage.text}</span>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Error */}
      {error ? (
        <div
          className="payslip-no-print flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 print:hidden"
          data-print-hide="1"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Loading skeleton */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="card h-28 animate-pulse bg-surface-2/60" />
          ))}
        </div>
      ) : !data ? null : !data.connected ? (
        <div className="card flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-[#3A1FA6]/10 text-[#3A1FA6]">
            <Link2 className="size-7" />
          </span>
          <h2 className="text-base font-bold text-fg">اتصال تراز هنوز برقرار نشده است</h2>
          <p className="max-w-md text-sm text-muted">
            برای مشاهده و صدور فیش حقوقی، مدیر سامانه ابتدا باید اتصال لوپ به تراز را از بخش تنظیمات
            برقرار کند.
          </p>
          {data.isAdmin ? (
            <Link
              href="/settings?tab=taraz"
              className="mt-1 inline-flex items-center gap-2 rounded-xl bg-accent bg-brand px-4 py-2.5 text-sm font-semibold text-on-accent"
            >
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
            {data.isAdmin && data.member
              ? `حساب «${data.member.name}» هنوز با پرسنل تراز تطبیق داده نشده است`
              : 'حساب شما هنوز با پرسنل تراز تطبیق داده نشده است'}
          </h2>
          <p className="max-w-md text-sm text-muted">
            تطبیق به‌صورت خودکار از طریق شماره موبایل یا ایمیل انجام می‌شود. لطفاً از مدیر سامانه
            بخواهید اطلاعات تماس یا نگاشت دستی را در تنظیمات تراز بررسی کند.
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
          <h2 className="text-base font-bold text-fg">
            {data.isAdmin
              ? 'هنوز فیش حقوقی برای این همکار در تراز ثبت نشده است.'
              : 'هنوز فیش حقوقی منتشرشده‌ای برای شما وجود ندارد.'}
          </h2>
          <p className="max-w-md text-sm text-muted">
            {data.isAdmin
              ? 'به محض ثبت رکورد حقوق و دستمزد برای این همکار در تراز، می‌توانید آن را بررسی و منتشر کنید.'
              : 'پس از بررسی و انتشار فیش حقوقی ماهانه توسط مدیر، اعلان آن برای شما ارسال می‌شود و در این صفحه قابل مشاهده و چاپ خواهد بود.'}
          </p>
        </div>
      ) : (
        <>
          {/* KPI Strip (Option B: 4 cards) */}
          <div className="payslip-print-kpi-grid grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {/* 1. Primary Gradient KPI: Total Payable */}
            <div
              className="payslip-card payslip-print-kpi-card payslip-print-kpi-primary rounded-[20px] p-5 text-white shadow-sm"
              style={{ background: 'linear-gradient(135deg, #3A1FA6 0%, #7B4DFF 100%)' }}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-white/80">
                <span>جمع کل قابل پرداخت</span>
                <Wallet className="size-4 text-white/80" />
              </div>
              <div className="mt-3">
                <Amount value={payslip.totalToman} size="xl" inverted kpi />
              </div>
              <div className="mt-2 text-[11px] text-white/80">
                {payslip.monthName} {toPersianDigits(payslip.year)} ·{' '}
                {toPersianDigits(payslip.recordCount)} رکورد
              </div>
            </div>

            {/* 2. Paid */}
            <div className="payslip-card payslip-print-kpi-card card p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-muted">
                <span>پرداخت‌شده</span>
                <CreditCard className="size-4 text-emerald-600" />
              </div>
              <div className="mt-3 text-fg">
                <Amount value={payslip.paidToman} size="xl" kpi />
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
                'payslip-card payslip-print-kpi-card rounded-[20px] border p-5',
                payslip.remainingToman > 0
                  ? 'payslip-print-kpi-amber border-[#F2D299] bg-[#FFF7E8] text-[#B45309]'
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
                <Amount value={payslip.remainingToman} size="xl" kpi />
              </div>
              <div
                className={cx(
                  'mt-2 text-[11px]',
                  payslip.remainingToman > 0
                    ? 'text-[#B45309]/85'
                    : 'font-medium text-emerald-700',
                )}
              >
                {payslip.remainingToman > 0 ? 'در انتظار تسویه' : 'تسویه شده'}
              </div>
            </div>

            {/* 4. Payment Status */}
            <div className="payslip-card payslip-print-kpi-card card flex flex-col justify-between p-5">
              <div className="text-xs font-semibold text-muted">وضعیت پرداخت</div>
              <div className="mt-2.5">
                <StatusPill status={payslip.status} />
              </div>
              <div className="mt-2 text-[11px] text-muted">
                تاریخ پرداخت: <b className="text-fg">{payslip.lastPaidAtJalali || '—'}</b>
              </div>
            </div>
          </div>

          {/* 2-Column Option B Grid: Main Cards + Sidebar */}
          <div className="payslip-print-main-grid grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Main Column: Unified Payroll Items Box + Manager Note */}
            <div className="payslip-print-cards-grid grid grid-cols-1 gap-4" data-single="1">
              {/* Unified «اقلام حقوق و مزایا» Card — all earning categories in one shared box */}
              <section
                className="payslip-card payslip-print-card payslip-print-span-2 card p-5"
                data-testid="payslip-unified-items-card"
              >
                <div className="mb-4 flex items-center gap-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EEEAFC] text-[#3A1FA6]">
                    <ReceiptText className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold text-fg">اقلام حقوق و مزایا</h2>
                    <p className="text-[11px] text-muted">ریز اقلام محاسبه‌شده در این دوره</p>
                  </div>
                </div>

                {(() => {
                  const monthly = payslip.groups.monthly;
                  const hourly = payslip.groups.hourly;
                  const project = payslip.groups.project;
                  const fixedDecrees = payslip.groups.fixedDecrees ?? [];
                  const bonusRows: { id: string; label: string; amountToman: number }[] = [
                    ...monthly
                      .filter((i) => i.bonusToman > 0)
                      .map((i) => ({
                        id: `m-${i.id}`,
                        label: i.bonusDescription ? `پاداش (${i.bonusDescription})` : 'پاداش حقوق ماهانه',
                        amountToman: i.bonusToman,
                      })),
                    ...hourly
                      .filter((i) => i.bonusToman > 0)
                      .map((i) => ({
                        id: `h-${i.id}`,
                        label: i.bonusDescription ? `پاداش (${i.bonusDescription})` : 'پاداش کارکرد ساعتی',
                        amountToman: i.bonusToman,
                      })),
                    ...project
                      .filter((i) => i.bonusToman > 0)
                      .map((i) => ({
                        id: `p-${i.id}`,
                        label: i.bonusDescription ? `پاداش (${i.bonusDescription})` : 'پاداش پروژه',
                        amountToman: i.bonusToman,
                      })),
                    ...payslip.groups.bonus.map((i) => ({
                      id: `b-${i.id}`,
                      label: i.bonusDescription || 'پاداش',
                      amountToman: i.totalToman,
                    })),
                  ];
                  const bonusTotalToman = bonusRows.reduce((s, r) => s + r.amountToman, 0);
                  const monthlyBaseToman = monthly.reduce((s, i) => s + i.baseToman, 0);
                  const hourlyBaseToman = hourly.reduce((s, i) => s + i.baseToman, 0);
                  const projectBaseToman = project.reduce((s, i) => s + i.baseToman, 0);
                  const fixedTotalToman = payslip.summary.fixedDecreesToman ?? 0;
                  const hasAnyItems =
                    monthly.length > 0 ||
                    hourly.length > 0 ||
                    project.length > 0 ||
                    fixedDecrees.length > 0 ||
                    bonusRows.length > 0;

                  const sectionHead = (
                    icon: ReactNode,
                    iconCls: string,
                    title: string,
                    subtotal: number,
                  ) => (
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={cx('grid size-7 shrink-0 place-items-center rounded-lg', iconCls)}>
                          {icon}
                        </span>
                        <h3 className="truncate text-xs font-extrabold text-fg">{title}</h3>
                      </div>
                      <span className="shrink-0 text-fg">
                        <Amount value={subtotal} size="sm" />
                      </span>
                    </div>
                  );

                  if (!hasAnyItems) {
                    return (
                      <div className="rounded-xl border border-dashed border-line bg-surface-2/40 px-4 py-8 text-center text-xs text-muted">
                        قلمی برای این دوره ثبت نشده است.
                      </div>
                    );
                  }

                  return (
                    <div className="divide-y divide-line">
                      {/* کارکرد ساعتی */}
                      {hourly.length > 0 ? (
                        <div className="payslip-items-section py-3 first:pt-0">
                          {sectionHead(
                            <Clock className="size-3.5" />,
                            'bg-sky-50 text-sky-700',
                            'کارکرد ساعتی',
                            hourlyBaseToman,
                          )}
                          <div className="space-y-2">
                            {hourly.map((item) => (
                              <div key={item.id} className="space-y-2">
                                {item.atraHours > 0 ? (
                                  <div className="grid grid-cols-2 gap-2">
                                    <div className="payslip-print-row min-w-0 rounded-xl border border-line bg-surface-2/60 p-3">
                                      <div className="text-[11px] text-muted">ساعت کارکرد ثبت شده</div>
                                      <div className="mt-1 text-base font-extrabold tabular-nums text-fg">
                                        {formatHoursPersian(item.atraHours)}{' '}
                                        <span className="text-xs font-medium text-muted">ساعت</span>
                                      </div>
                                    </div>
                                    <div className="payslip-print-row min-w-0 rounded-xl border border-line bg-surface-2/60 p-3">
                                      <div className="text-[11px] text-muted">نرخ هر ساعت</div>
                                      <div className="mt-1 text-fg">
                                        <Amount value={item.hourlyRateToman} size="md" />
                                      </div>
                                    </div>
                                  </div>
                                ) : null}
                                <div className="payslip-print-row flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm">
                                  <span className="text-muted">مبلغ کارکرد ساعتی</span>
                                  <span className="shrink-0">
                                    <Amount value={item.baseToman} size="sm" />
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {/* سهم پروژه‌ها */}
                      {project.length > 0 ? (
                        <div className="payslip-items-section py-3 first:pt-0">
                          {sectionHead(
                            <FolderKanban className="size-3.5" />,
                            'bg-amber-50 text-amber-700',
                            'سهم پروژه‌ها',
                            projectBaseToman,
                          )}
                          <div className="space-y-2">
                            {project.map((item) =>
                              item.coverages.length > 0 ? (
                                item.coverages.map((cov, idx) => (
                                  <div
                                    key={`${item.id}-${cov.orderId || idx}`}
                                    className="payslip-print-row flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      {cov.orderCode ? (
                                        <span
                                          dir="ltr"
                                          className="shrink-0 rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-muted"
                                        >
                                          {cov.orderCode}
                                        </span>
                                      ) : null}
                                      <span className="truncate font-medium text-fg">
                                        {cov.orderTitle || 'سهم پروژه'}
                                      </span>
                                    </div>
                                    <span className="shrink-0">
                                      <Amount value={cov.amountToman} size="sm" />
                                    </span>
                                  </div>
                                ))
                              ) : (
                                <div
                                  key={item.id}
                                  className="payslip-print-row flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm"
                                >
                                  <span className="text-muted">سهم پروژه‌های ماه</span>
                                  <span className="shrink-0">
                                    <Amount value={item.baseToman} size="sm" />
                                  </span>
                                </div>
                              ),
                            )}
                          </div>
                        </div>
                      ) : null}

                      {/* احکام ثابت */}
                      {fixedDecrees.length > 0 ? (
                        <div className="payslip-items-section py-3 first:pt-0">
                          {sectionHead(
                            <FileText className="size-3.5" />,
                            'bg-indigo-50 text-indigo-700',
                            'احکام ثابت',
                            fixedTotalToman,
                          )}
                          <div className="space-y-2">
                            {fixedDecrees.map((dec) => (
                              <div
                                key={dec.id}
                                className="payslip-print-row rounded-xl border border-line bg-surface-2/60 p-3"
                              >
                                <div className="flex items-center justify-between gap-2 text-sm">
                                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    <span className="font-bold text-fg">{dec.title}</span>
                                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                                      {dec.kind === 'recurring' ? 'مستمر' : 'یک‌باره'}
                                    </span>
                                  </div>
                                  <span className="shrink-0">
                                    <Amount value={dec.appliedToman} size="sm" />
                                  </span>
                                </div>
                                {dec.overrideNote ? (
                                  <p className="mt-1.5 text-[11px] text-amber-700">
                                    توضیح تغییر: {dec.overrideNote}
                                  </p>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {/* حقوق پایه ماهانه */}
                      {monthly.length > 0 ? (
                        <div className="payslip-items-section py-3 first:pt-0">
                          {sectionHead(
                            <Briefcase className="size-3.5" />,
                            'bg-[#EEEAFC] text-[#3A1FA6]',
                            'حقوق پایه ماهانه',
                            monthlyBaseToman,
                          )}
                          <div className="space-y-2">
                            {monthly.map((item) => (
                              <div
                                key={item.id}
                                className="payslip-print-row flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm"
                              >
                                <span className="min-w-0 text-muted">مبلغ پایه ماهانه · دوره {payslip.periodRange}</span>
                                <span className="shrink-0">
                                  <Amount value={item.baseToman} size="sm" />
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {/* پاداش */}
                      {bonusRows.length > 0 ? (
                        <div className="payslip-items-section py-3 first:pt-0">
                          {sectionHead(
                            <Gift className="size-3.5" />,
                            'bg-emerald-50 text-emerald-700',
                            'پاداش',
                            bonusTotalToman,
                          )}
                          <div className="space-y-2">
                            {bonusRows.map((row) => (
                              <div
                                key={row.id}
                                className="payslip-print-row flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2.5 text-sm"
                              >
                                <span className="min-w-0 text-fg">{row.label}</span>
                                <span className="shrink-0">
                                  <Amount value={row.amountToman} size="sm" />
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })()}

                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-[#EEEAFC] px-3.5 py-3">
                  <span className="text-xs font-extrabold text-[#3A1FA6]">جمع کل اقلام حقوق</span>
                  <span className="text-[#3A1FA6]">
                    <Amount value={payslip.totalToman} size="md" />
                  </span>
                </div>
              </section>

              {/* Manager Note Card (visible on screen AND in A4 print when non-empty) */}
              {displayedAdminNote ? (
                <section
                  className="payslip-card payslip-print-note payslip-print-span-2 rounded-[20px] border border-accent/25 bg-accent-soft/50 p-5 md:col-span-2"
                  data-testid="payslip-manager-note-card"
                >
                  <div className="mb-2 flex items-center gap-2 text-xs font-extrabold text-accent">
                    <MessageSquareText className="size-4" />
                    <span>توضیحات مدیر</span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg">
                    {displayedAdminNote}
                  </p>
                </section>
              ) : null}
            </div>

            {/* Sidebar Column (320px desktop, 215px A4 print) */}
            <aside className="payslip-print-sidebar flex flex-col gap-4">
              {/* Employee Details */}
              <div className="payslip-card payslip-print-card card p-5">
                <div className="mb-3 flex items-center gap-2 text-xs font-extrabold text-fg">
                  <UserRound className="size-4 text-[#3A1FA6]" />
                  <span>مشخصات همکار</span>
                </div>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted">نام و نام خانوادگی</dt>
                    <dd className="font-bold text-fg">
                      {data.member?.name || data.tarazPerson?.name || '—'}
                    </dd>
                  </div>
                  {data.member?.title ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">سمت</dt>
                      <dd className="font-semibold text-fg">{data.member.title}</dd>
                    </div>
                  ) : null}
                  {data.member?.department ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">واحد</dt>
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
                    <dt className="text-muted">دوره محاسبه</dt>
                    <dd className="font-semibold text-fg">{payslip.periodRange}</dd>
                  </div>
                </dl>
              </div>

              {/* Bank Account */}
              {hasBank && bank ? (
                <div className="payslip-card payslip-print-card card p-5">
                  <div className="mb-3 flex items-center gap-2 text-xs font-extrabold text-fg">
                    <Building2 className="size-4 text-[#3A1FA6]" />
                    <span>اطلاعات حساب واریزی</span>
                  </div>
                  <dl className="space-y-2.5 text-xs">
                    {bank.bankName ? (
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted">بانک</dt>
                        <dd className="font-bold text-fg">{bank.bankName}</dd>
                      </div>
                    ) : null}
                    {bank.cardNumber ? (
                      <div className="flex flex-col gap-1">
                        <dt className="text-muted">شماره کارت</dt>
                        <dd
                          dir="ltr"
                          className="payslip-print-row rounded-lg bg-surface-2/70 px-2.5 py-1.5 text-left font-mono text-[11px] font-bold tracking-wider text-fg"
                        >
                          {formatCardNumber(bank.cardNumber)}
                        </dd>
                      </div>
                    ) : null}
                    {bank.iban ? (
                      <div className="flex flex-col gap-1">
                        <dt className="text-muted">شماره شبا</dt>
                        <dd
                          dir="ltr"
                          className="payslip-print-row break-all rounded-lg bg-surface-2/70 px-2.5 py-1.5 text-left font-mono text-[10.5px] font-semibold text-fg"
                        >
                          {formatIban(bank.iban)}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              ) : null}

              {/* Monthly Summary */}
              <div className="payslip-card payslip-print-card card p-5">
                <div className="mb-3 flex items-center gap-2 text-xs font-extrabold text-fg">
                  <Layers className="size-4 text-[#3A1FA6]" />
                  <span>خلاصه ماه</span>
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
                      <dt className="text-muted">کارکرد ساعتی</dt>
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
                  {(payslip.summary.fixedDecreesToman ?? 0) > 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">احکام ثابت</dt>
                      <dd>
                        <Amount value={payslip.summary.fixedDecreesToman ?? 0} size="sm" />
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

          <p className="payslip-print-footer text-center text-[11px] text-muted">
            این فیش حقوقی پس از تأیید مدیر در سامانه لوپ دیبینو صادر شده و صرفاً جهت اطلاع‌رسانی همکار است.
          </p>

          {showReceiptDownload && receiptPreviewUrl ? (
            <section
              className="payslip-print-receipt hidden print:flex"
              data-testid="payslip-print-receipt"
            >
              <div className="payslip-print-receipt-header">
                <div className="text-sm font-extrabold text-[#14102b]">
                  رسید پرداخت — {payslip.monthName} {toPersianDigits(payslip.year)}
                </div>
                <div className="text-[11px] text-slate-600">
                  {publication?.receiptFileName || data?.member?.name || ''}
                </div>
              </div>
              <div className="payslip-print-receipt-body">
                {receiptIsPdf ? (
                  <iframe
                    title="پیش‌نمایش رسید PDF"
                    src={receiptPreviewUrl}
                    data-testid="payslip-print-receipt-pdf"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={receiptPreviewUrl}
                    alt={`رسید ${payslip.monthName} ${payslip.year}`}
                    data-testid="payslip-print-receipt-image"
                  />
                )}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
