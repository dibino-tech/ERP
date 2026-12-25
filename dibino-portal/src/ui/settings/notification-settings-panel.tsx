'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import type { LucideProps } from 'lucide-react';
import {
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  FolderKanban,
  KeyRound,
  ListTodo,
  LoaderCircle,
  ReceiptText,
  Send,
  Share,
  Smartphone,
  SquarePlus,
  TriangleAlert,
  UserCheck,
  Video,
} from 'lucide-react';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_INFO,
  defaultNotificationPreferences,
  type NotificationCategory,
  type NotificationPreferences,
} from '../../notifications';
import {
  currentSubscription,
  disablePush,
  enablePush,
  fetchPushConfig,
  isIos,
  isPushSupported,
  isStandalone,
} from '../../push-client';
import { Badge, Button, Section, cx } from '../primitives';
import { useToast } from '../toast';

const CATEGORY_ICONS: Record<NotificationCategory, ComponentType<LucideProps>> = {
  actions: ListTodo,
  deadlines: CalendarClock,
  projects: FolderKanban,
  meetings: Video,
  hr: UserCheck,
  vault: KeyRound,
  payslips: ReceiptText,
};

type DeviceState = 'loading' | 'unsupported' | 'ios-install' | 'server-off' | 'denied' | 'off' | 'on';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || 'درخواست ناموفق بود.');
  return data;
}

export function NotificationSettingsPanel() {
  const toast = useToast();
  const [state, setState] = useState<DeviceState>('loading');
  const [devices, setDevices] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPreferences>(defaultNotificationPreferences());
  const [busy, setBusy] = useState<'' | 'toggle' | 'test' | NotificationCategory>('');

  const refresh = useCallback(async () => {
    try {
      const p = await jsonFetch<{ preferences: NotificationPreferences }>('/api/push/preferences');
      setPrefs(p.preferences);
    } catch {
      // پیش‌فرض‌ها
    }
    if (!isPushSupported()) {
      setState(isIos() && !isStandalone() ? 'ios-install' : 'unsupported');
      return;
    }
    const cfg = await fetchPushConfig().catch(() => ({ enabled: false, publicKey: '' }));
    if (!cfg.enabled) {
      setState('server-off');
      return;
    }
    if (Notification.permission === 'denied') {
      setState('denied');
      return;
    }
    const sub = await currentSubscription().catch(() => null);
    const status = await jsonFetch<{ devices: number; subscribed: boolean }>(
      `/api/push/subscription${sub ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : ''}`,
    ).catch(() => ({ devices: 0, subscribed: false }));
    setDevices(status.devices);
    setState(sub && status.subscribed && Notification.permission === 'granted' ? 'on' : 'off');
  }, []);

  useEffect(() => {
    // وضعیت مرورگر فقط سمت کلاینت قابل خواندن است.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const toggleDevice = async () => {
    setBusy('toggle');
    try {
      if (state === 'on') {
        await disablePush();
        toast('اعلان‌ها روی این دستگاه خاموش شد.');
      } else {
        await enablePush();
        toast('اعلان‌ها روی این دستگاه فعال شد.');
      }
    } catch (error) {
      toast((error as Error).message || 'فعال‌سازی اعلان ناموفق بود.', 'error');
    } finally {
      setBusy('');
      void refresh();
    }
  };

  const sendTest = async () => {
    setBusy('test');
    try {
      await jsonFetch('/api/push/test', { method: 'POST' });
      toast('اعلان آزمایشی فرستاده شد.');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const toggleCategory = async (c: NotificationCategory) => {
    const next = { ...prefs, [c]: !prefs[c] };
    setPrefs(next);
    setBusy(c);
    try {
      const saved = await jsonFetch<{ preferences: NotificationPreferences }>('/api/push/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: next }),
      });
      setPrefs(saved.preferences);
    } catch (error) {
      setPrefs(prefs);
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const statusBadge = {
    loading: <Badge icon={LoaderCircle}>در حال بررسی…</Badge>,
    unsupported: <Badge tone="warn" icon={TriangleAlert}>پشتیبانی نمی‌شود</Badge>,
    'ios-install': <Badge tone="info" icon={Smartphone}>اول اپ را نصب کنید</Badge>,
    'server-off': <Badge tone="warn" icon={BellOff}>روی سرور غیرفعال</Badge>,
    denied: <Badge tone="danger" icon={BellOff}>اجازه داده نشده</Badge>,
    off: <Badge icon={BellOff}>خاموش روی این دستگاه</Badge>,
    on: <Badge tone="ok" icon={BellRing}>فعال روی این دستگاه</Badge>,
  }[state];

  return (
    <div className="flex flex-col gap-5" data-testid="notification-settings">
      <Section title="اعلان‌های Loop" icon={Bell} actions={statusBadge}>
        <p className="mb-1 text-sm text-muted">
          اعلان‌ها حتی وقتی اپ کاملاً بسته است روی گوشی می‌رسند. هر دستگاه (گوشی، لپ‌تاپ) جداگانه فعال می‌شود.
        </p>
        {devices > 0 ? (
          <p className="mb-4 flex items-center gap-1.5 text-xs font-semibold text-muted" data-testid="push-devices">
            <Smartphone className="size-3.5" aria-hidden />
            <span>{`${devices.toLocaleString('fa-IR')} دستگاه فعال برای شما`}</span>
          </p>
        ) : (
          <div className="mb-4" />
        )}

        {state === 'ios-install' || (isIos() && !isStandalone() && state !== 'loading') ? (
          <div className="mb-4 rounded-2xl border border-line bg-info-soft p-4 text-sm" data-testid="ios-hint">
            <div className="mb-2 flex items-center gap-2 font-bold text-info">
              <Smartphone className="size-4" aria-hidden />
              آیفون و آیپد
            </div>
            <ol className="list-inside list-decimal space-y-1 text-fg">
              <li className="flex flex-wrap items-center gap-1">
                در Safari دکمهٔ <Share className="inline size-4" aria-label="اشتراک‌گذاری" /> را بزنید و
                <span className="inline-flex items-center gap-1 font-semibold"><SquarePlus className="size-4" aria-hidden />Add to Home Screen</span>
                را انتخاب کنید.
              </li>
              <li>اپ Loop را از صفحهٔ اصلی گوشی باز کنید و از همین صفحه اعلان‌ها را فعال کنید.</li>
              <li>اعلان Push روی iOS نسخهٔ ۱۶٫۴ به بالا و فقط در اپ نصب‌شده کار می‌کند.</li>
            </ol>
          </div>
        ) : null}

        {state === 'denied' ? (
          <p className="mb-4 rounded-2xl bg-danger-soft p-3 text-sm text-danger">
            اجازهٔ اعلان برای Loop بسته شده است. از تنظیمات گوشی (Settings ← Notifications ← Loop) یا تنظیمات سایت در مرورگر آن را باز کنید و دوباره امتحان کنید.
          </p>
        ) : null}
        {state === 'server-off' ? (
          <p className="mb-4 rounded-2xl bg-warn-soft p-3 text-sm text-warn">کلیدهای اعلان (VAPID) هنوز روی سرور تنظیم نشده‌اند؛ با مدیر سامانه هماهنگ کنید.</p>
        ) : null}
        {state === 'unsupported' ? (
          <p className="mb-4 rounded-2xl bg-warn-soft p-3 text-sm text-warn">این مرورگر از اعلان Push پشتیبانی نمی‌کند. از Chrome یا اپ نصب‌شدهٔ Loop استفاده کنید.</p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            variant={state === 'on' ? 'secondary' : 'primary'}
            icon={busy === 'toggle' ? LoaderCircle : state === 'on' ? BellOff : Bell}
            disabled={busy !== '' || !(state === 'on' || state === 'off')}
            onClick={toggleDevice}
            data-testid="push-toggle"
          >
            {state === 'on' ? 'خاموش کردن روی این دستگاه' : 'فعال‌سازی اعلان‌ها روی این دستگاه'}
          </Button>
          <Button icon={busy === 'test' ? LoaderCircle : Send} disabled={busy !== '' || state !== 'on'} onClick={sendTest} data-testid="push-test">
            ارسال اعلان آزمایشی
          </Button>
        </div>
      </Section>

      <Section title="چه اعلان‌هایی بگیرم؟" icon={BellRing}>
        <p className="mb-3 text-sm text-muted">این انتخاب‌ها برای همهٔ دستگاه‌های شما اعمال می‌شود. از کارهایی که خودتان انجام می‌دهید اعلان نمی‌گیرید.</p>
        <ul className="grid gap-2 sm:grid-cols-2" data-testid="push-categories">
          {NOTIFICATION_CATEGORIES.map((c) => {
            const IconCmp = CATEGORY_ICONS[c];
            const on = prefs[c];
            return (
              <li key={c}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  disabled={busy === c}
                  onClick={() => toggleCategory(c)}
                  className={cx(
                    'flex w-full items-start gap-3 rounded-2xl border p-3 text-right transition-colors',
                    on ? 'border-accent/40 bg-accent-soft' : 'border-line bg-surface hover:border-accent',
                  )}
                >
                  <span className={cx('grid size-9 shrink-0 place-items-center rounded-xl', on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted')}>
                    <IconCmp className="size-[18px]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2 text-sm font-bold">
                      {NOTIFICATION_CATEGORY_INFO[c].label}
                      <span
                        aria-hidden
                        className={cx('relative h-5 w-9 shrink-0 rounded-full transition-colors', on ? 'bg-accent' : 'bg-line')}
                      >
                        <span className={cx('absolute top-0.5 size-4 rounded-full bg-white shadow transition-all', on ? 'left-0.5' : 'left-[1.125rem]')} />
                      </span>
                    </span>
                    <span className="mt-1 block text-xs leading-6 text-muted">{NOTIFICATION_CATEGORY_INFO[c].description}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>
    </div>
  );
}
