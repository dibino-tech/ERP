'use client';

import { useEffect, useMemo, useState } from 'react';
import { Radio } from 'lucide-react';
import {
  formatDurationClock,
  formatDurationHuman,
  formatDurationShort,
} from '../hr-domain';
import type { TodayPresencePayload } from '../hr-domain';
import { toPersianDigits } from '../jalali';
import { cx } from './primitives';
import { useWorkspace } from './workspace-context';

const REFRESH_INTERVAL_MS = 45_000;

interface PresenceState {
  payload: TodayPresencePayload | null;
  fetchedAtMs: number;
  loaded: boolean;
}

export function SidebarPresence() {
  const { workspace } = useWorkspace();
  const [state, setState] = useState<PresenceState>({
    payload: null,
    fetchedAtMs: 0,
    loaded: false,
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  // بارگذاری اولیه، همگام‌سازی فوری پس از تغییر تردد خود کاربر، و بازخوانی پس‌زمینه هر ۴۵ ثانیه
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch('/api/hr/attendance/today-presence', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as TodayPresencePayload;
        if (cancelled) return;
        const ts = Date.now();
        setState({ payload: data, fetchedAtMs: ts, loaded: true });
        setNowMs(ts);
      } catch {
        // شبکه موقتاً در دسترس نیست؛ آخرین وضعیت معتبر حفظ می‌شود.
      }
    };

    void load();
    const intervalId = window.setInterval(() => {
      if (!document.hidden) void load();
    }, REFRESH_INTERVAL_MS);
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [workspace.workDays]);

  const items = useMemo(() => state.payload?.items ?? [], [state.payload]);
  const hasOnline = useMemo(() => items.some((i) => i.status === 'online'), [items]);
  const onlineCount = useMemo(
    () => items.filter((i) => i.status === 'online').length,
    [items],
  );

  // تایمر زنده (فقط وقتی حداقل یک نفر آنلاین باشد)
  useEffect(() => {
    if (!hasOnline) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasOnline]);

  const elapsedSinceFetch =
    state.fetchedAtMs > 0
      ? Math.max(0, Math.floor((nowMs - state.fetchedAtMs) / 1000))
      : 0;

  return (
    <section
      aria-label="حاضران امروز"
      data-testid="sidebar-presence"
      className="mt-2 shrink-0 border-t border-line pt-2"
    >
      <div className="mb-1.5 flex items-center justify-between gap-1.5 px-2">
        <span className="flex items-center gap-1.5 text-[11px] font-bold text-muted">
          <Radio
            className={cx('size-3.5 shrink-0', hasOnline ? 'text-ok' : 'text-muted')}
            aria-hidden
          />
          حاضران امروز
        </span>
        {onlineCount > 0 ? (
          <span
            data-testid="sidebar-presence-online-count"
            className="rounded-full bg-ok-soft px-1.5 py-0.5 text-[10px] font-bold text-ok"
          >
            {toPersianDigits(onlineCount)} حاضر
          </span>
        ) : null}
      </div>

      {!state.loaded ? (
        <p className="px-2 py-1 text-[11px] text-muted">در حال بررسی…</p>
      ) : items.length === 0 ? (
        <p
          data-testid="sidebar-presence-empty"
          className="px-2 py-1 text-[11px] text-muted"
        >
          امروز حضوری ثبت نشده
        </p>
      ) : (
        <ul
          data-testid="sidebar-presence-list"
          className="sidebar-scroll flex max-h-36 flex-col gap-1 overflow-y-auto px-1"
        >
          {items.map((item) => {
            const isOnline = item.status === 'online';
            const displaySeconds = isOnline
              ? item.totalSeconds + elapsedSinceFetch
              : item.totalSeconds;
            const formatted = isOnline
              ? formatDurationClock(displaySeconds)
              : formatDurationShort(displaySeconds);
            const tooltip = isOnline
              ? `حاضر · ${formatDurationHuman(displaySeconds)}`
              : `خروج ثبت شده · ${formatDurationHuman(displaySeconds)}`;

            return (
              <li
                key={item.memberId}
                data-testid="sidebar-presence-item"
                data-presence-status={item.status}
                title={tooltip}
                className="flex items-center justify-between gap-2 rounded-xl px-2 py-1 text-xs transition-colors hover:bg-surface-2/80"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className={cx(
                      'size-2 shrink-0 rounded-full',
                      isOnline ? 'bg-ok ring-2 ring-ok/25' : 'bg-muted/45',
                    )}
                  />
                  <span
                    className={cx(
                      'truncate font-medium',
                      isOnline ? 'text-fg' : 'text-muted',
                    )}
                  >
                    {item.name}
                  </span>
                </span>
                <span
                  dir="ltr"
                  data-testid="sidebar-presence-duration"
                  className={cx(
                    'shrink-0 rounded-md px-1.5 py-0.5 text-[11px] tabular-nums',
                    isOnline
                      ? 'bg-ok-soft font-semibold text-ok'
                      : 'bg-surface-2 font-medium text-muted',
                  )}
                >
                  {formatted}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
