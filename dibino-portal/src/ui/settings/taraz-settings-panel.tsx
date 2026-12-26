'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Link2,
  RefreshCw,
  Save,
  Search,
  Unlink,
  Users,
} from 'lucide-react';
import { formatJalaliLongDate } from '../../payslip-domain';
import { Badge, Button, Field, Section } from '../primitives';

type TarazStatus = {
  vaultConfigured: boolean;
  connected: boolean;
  tarazUrl: string;
  connectedUserName: string;
  connectedUserEmail: string;
  connectedAt: string | null;
  memberMappings: Record<string, string>;
};

type TarazEmployeeOption = {
  id: string;
  name: string;
  email: string;
  phone: string;
  cooperationType: string;
};

type MappedMemberRow = {
  id: string;
  name: string;
  title: string;
  email: string;
  phone: string;
  manualTarazPersonId: string;
  matchedTarazPersonId: string;
  matchedTarazPersonName: string;
  matchKind: 'manual' | 'phone' | 'email' | null;
  autoMatchTarazPersonName: string;
  autoMatchKind: 'manual' | 'phone' | 'email' | null;
};

const OAUTH_ERROR_LABELS: Record<string, string> = {
  access_denied: 'درخواست اتصال در تراز لغو شد.',
  invalid_state: 'نشست تأیید OAuth نامعتبر است؛ لطفاً دوباره تلاش کنید.',
  expired_state: 'مهلت تأیید اتصال به پایان رسید؛ لطفاً دوباره تلاش کنید.',
  token_exchange_failed: 'دریافت توکن از تراز ناموفق بود.',
  token_network_error: 'خطا در ارتباط شبکه‌ای با سرور تراز.',
  vault_not_configured: 'VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده است.',
  unauthorized: 'برای اتصال تراز باید با حساب مدیر وارد شده باشید.',
};

export function TarazSettingsPanel() {
  const search = useSearchParams();
  const [status, setStatus] = useState<TarazStatus | null>(null);
  const [tarazUrl, setTarazUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savingMappings, setSavingMappings] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [employees, setEmployees] = useState<TarazEmployeeOption[]>([]);
  const [members, setMembers] = useState<MappedMemberRow[]>([]);
  const [draftMappings, setDraftMappings] = useState<Record<string, string>>({});
  const [empSearch, setEmpSearch] = useState('');

  const callbackConnected = search.get('connected') === '1';
  const callbackError = search.get('error') || '';

  const loadEmployees = useCallback(async () => {
    setSyncing(true);
    setError('');
    try {
      const res = await fetch('/api/integrations/taraz/employees', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'دریافت لیست پرسنل از تراز ناموفق بود.');
        return;
      }
      setEmployees(data.employees ?? []);
      setMembers(data.members ?? []);
      const nextDraft: Record<string, string> = {};
      for (const m of (data.members ?? []) as MappedMemberRow[]) {
        if (m.manualTarazPersonId) nextDraft[m.id] = m.manualTarazPersonId;
      }
      setDraftMappings(nextDraft);
    } catch {
      setError('خطا در همگام‌سازی پرسنل تراز.');
    } finally {
      setSyncing(false);
    }
  }, []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/integrations/taraz', { cache: 'no-store' });
      const data = (await res.json()) as TarazStatus & { error?: string };
      if (!res.ok) {
        setError(data.error || 'خطا در خواندن وضعیت اتصال تراز.');
        return;
      }
      setStatus(data);
      setTarazUrl(data.tarazUrl || 'https://taraz.dibino.tech');
      setDraftMappings(data.memberMappings ?? {});
      if (data.connected) {
        void loadEmployees();
      }
    } catch {
      setError('خطا در ارتباط با سرور.');
    } finally {
      setLoading(false);
    }
  }, [loadEmployees]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-only Taraz status fetch
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (callbackConnected) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- OAuth callback query flags
      setNotice('اتصال OAuth به تراز با موفقیت برقرار شد.');
    } else if (callbackError) {
      setError(OAUTH_ERROR_LABELS[callbackError] || `خطا در اتصال تراز: ${callbackError}`);
    }
  }, [callbackConnected, callbackError]);

  async function handleConnect() {
    setConnecting(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/integrations/taraz/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tarazUrl: tarazUrl.trim() }),
      });
      const data = (await res.json()) as { authorizeUrl?: string; error?: string };
      if (!res.ok || !data.authorizeUrl) {
        setError(data.error || 'شروع فرآیند OAuth تراز ناموفق بود.');
        setConnecting(false);
        return;
      }
      window.location.href = data.authorizeUrl;
    } catch {
      setError('خطا در شروع اتصال به تراز.');
      setConnecting(false);
    }
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/integrations/taraz', { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'قطع اتصال تراز ناموفق بود.');
        return;
      }
      setEmployees([]);
      setMembers([]);
      setNotice('اتصال تراز قطع شد.');
      await loadStatus();
    } catch {
      setError('خطا در قطع اتصال تراز.');
    } finally {
      setDisconnecting(false);
    }
  }

  async function handleSaveMappings() {
    setSavingMappings(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/integrations/taraz/mappings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberMappings: draftMappings }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'ذخیره نگاشت‌ها ناموفق بود.');
        return;
      }
      setNotice('نگاشت پرسنل لوپ و تراز ذخیره شد.');
      await loadEmployees();
    } catch {
      setError('خطا در ذخیره نگاشت‌ها.');
    } finally {
      setSavingMappings(false);
    }
  }

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.phone.includes(q),
    );
  }, [employees, empSearch]);

  const matchBadge = (m: MappedMemberRow) => {
    if (m.matchKind === 'manual') return <Badge tone="accent">نگاشت دستی</Badge>;
    if (m.matchKind === 'phone') return <Badge tone="ok">تطبیق با موبایل</Badge>;
    if (m.matchKind === 'email') return <Badge tone="info">تطبیق با ایمیل</Badge>;
    return <Badge tone="warn">تطبیق‌نشده</Badge>;
  };

  return (
    <div className="flex flex-col gap-5">
      {notice ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <Section
        title="اتصال OAuth به سامانه تراز"
        icon={Link2}
        actions={
          status?.connected ? (
            <Badge tone="ok" icon={CheckCircle2}>
              متصل
            </Badge>
          ) : (
            <Badge tone="neutral">متصل نیست</Badge>
          )
        }
      >
        {loading ? (
          <p className="text-sm text-muted">در حال بررسی وضعیت اتصال تراز...</p>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-sm leading-relaxed text-muted">
              با وارد کردن آدرس سامانه تراز و تأیید اتصال OAuth در تراز، فیش حقوقی ماهانه هر همکار
              به‌صورت مستقیم و امن از تراز خوانده می‌شود. دسترسی فقط خواندنی است و رمز عبور ذخیره
              نمی‌شود.
            </p>

            {status && !status.vaultConfigured ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                متغیر محیطی <code dir="ltr">VAULT_ENCRYPTION_KEY</code> روی سرور تنظیم نشده است.
                برای ذخیره رمزشده توکن‌های OAuth تراز، ابتدا این متغیر را تنظیم کنید.
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <Field label="آدرس سامانه تراز" htmlFor="taraz-url">
                <input
                  id="taraz-url"
                  type="url"
                  dir="ltr"
                  className="field text-left"
                  placeholder="https://taraz.dibino.tech"
                  value={tarazUrl}
                  onChange={(e) => setTarazUrl(e.target.value)}
                />
              </Field>
              <Button
                variant="primary"
                icon={ExternalLink}
                disabled={connecting || !tarazUrl.trim() || status?.vaultConfigured === false}
                onClick={() => void handleConnect()}
              >
                {connecting
                  ? 'در حال انتقال به تراز...'
                  : status?.connected
                    ? 'اتصال مجدد با OAuth'
                    : 'اتصال با OAuth به تراز'}
              </Button>
            </div>

            {status?.connected ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                    <span>حساب متصل:</span>
                    <span>{status.connectedUserName || 'مدیر تراز'}</span>
                    {status.connectedUserEmail ? (
                      <span dir="ltr" className="text-xs font-normal text-muted">
                        ({status.connectedUserEmail})
                      </span>
                    ) : null}
                  </div>
                  <div className="text-muted">
                    آدرس:{' '}
                    <span dir="ltr" className="font-mono text-fg">
                      {status.tarazUrl}
                    </span>
                    {status.connectedAt ? (
                      <span> · تاریخ اتصال: {formatJalaliLongDate(status.connectedAt)}</span>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    icon={RefreshCw}
                    disabled={syncing}
                    onClick={() => void loadEmployees()}
                  >
                    {syncing ? 'در حال همگام‌سازی...' : 'تست اتصال و همگام‌سازی پرسنل'}
                  </Button>
                  <Button
                    variant="danger"
                    icon={Unlink}
                    disabled={disconnecting}
                    onClick={() => void handleDisconnect()}
                  >
                    {disconnecting ? 'در حال قطع اتصال...' : 'قطع اتصال'}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </Section>

      {status?.connected ? (
        <Section
          title="تطبیق اعضای لوپ با پرسنل تراز"
          icon={Users}
          actions={
            <Button
              variant="primary"
              icon={Save}
              disabled={savingMappings || members.length === 0}
              onClick={() => void handleSaveMappings()}
            >
              {savingMappings ? 'در حال ذخیره...' : 'ذخیره نگاشت‌ها'}
            </Button>
          }
        >
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted">
              اعضا به‌صورت خودکار با شماره موبایل یا ایمیل تطبیق داده می‌شوند. در صورت نیاز می‌توانید
              برای هر عضو، پرسنل متناظر در تراز را به‌صورت دستی انتخاب کنید.
            </p>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                className="field pr-9 text-xs"
                placeholder="فیلتر لیست پرسنل تراز..."
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
              />
            </div>
          </div>

          {syncing && members.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">در حال دریافت پرسنل از تراز...</p>
          ) : members.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">
              برای مشاهده لیست تطبیق، دکمه «تست اتصال و همگام‌سازی پرسنل» را بزنید.
            </p>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-line text-right text-xs text-muted">
                      <th className="py-2.5 pl-3 font-semibold">عضو لوپ</th>
                      <th className="py-2.5 px-3 font-semibold">موبایل / ایمیل</th>
                      <th className="py-2.5 px-3 font-semibold">وضعیت تطبیق</th>
                      <th className="py-2.5 pr-3 font-semibold">نگاشت دستی به پرسنل تراز</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {members.map((m) => (
                      <tr key={m.id}>
                        <td className="py-3 pl-3">
                          <div className="font-semibold text-fg">{m.name}</div>
                          {m.title ? <div className="text-xs text-muted">{m.title}</div> : null}
                        </td>
                        <td className="py-3 px-3 text-xs text-muted">
                          {m.phone ? <div dir="ltr" className="text-right">{m.phone}</div> : null}
                          {m.email ? <div dir="ltr" className="text-right">{m.email}</div> : null}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-col items-start gap-1">
                            {matchBadge(m)}
                            {m.matchedTarazPersonName ? (
                              <span className="text-xs text-muted">{m.matchedTarazPersonName}</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <select
                            className="field min-w-[220px] text-xs"
                            value={draftMappings[m.id] || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftMappings((prev) => {
                                const next = { ...prev };
                                if (val) next[m.id] = val;
                                else delete next[m.id];
                                return next;
                              });
                            }}
                          >
                            <option value="">
                              {m.autoMatchTarazPersonName
                                ? `خودکار (${m.autoMatchTarazPersonName})`
                                : 'خودکار (بدون نگاشت دستی)'}
                            </option>
                            {filteredEmployees.map((emp) => (
                              <option key={emp.id} value={emp.id}>
                                {emp.name}
                                {emp.phone ? ` · ${emp.phone}` : emp.email ? ` · ${emp.email}` : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="flex flex-col gap-3 md:hidden">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-line bg-surface-2/60 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-fg">{m.name}</div>
                        {m.title ? <div className="text-xs text-muted">{m.title}</div> : null}
                      </div>
                      {matchBadge(m)}
                    </div>
                    <div className="text-xs text-muted space-y-0.5">
                      {m.phone ? <div>موبایل: <span dir="ltr">{m.phone}</span></div> : null}
                      {m.email ? <div>ایمیل: <span dir="ltr">{m.email}</span></div> : null}
                      {m.matchedTarazPersonName ? (
                        <div>پرسنل تراز: <b className="text-fg">{m.matchedTarazPersonName}</b></div>
                      ) : null}
                    </div>
                    <select
                      className="field text-xs"
                      value={draftMappings[m.id] || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftMappings((prev) => {
                          const next = { ...prev };
                          if (val) next[m.id] = val;
                          else delete next[m.id];
                          return next;
                        });
                      }}
                    >
                      <option value="">
                        {m.autoMatchTarazPersonName
                          ? `خودکار (${m.autoMatchTarazPersonName})`
                          : 'خودکار (بدون نگاشت دستی)'}
                      </option>
                      {filteredEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name}
                          {emp.phone ? ` · ${emp.phone}` : emp.email ? ` · ${emp.email}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </>
          )}
        </Section>
      ) : null}
    </div>
  );
}
