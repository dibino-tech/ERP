'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  ChevronsUpDown,
  Clock,
  KeyRound,
  LogIn,
  LogOut,
  Moon,
  PauseCircle,
  Sun,
  UserCheck,
  UserRoundCog,
} from 'lucide-react';
import {
  computeWorkDayDurationSeconds,
  effectiveWorkDayStatus,
  formatDurationClock,
  formatTimeShort,
  getOpenCheckIn,
  nowTehranIsoSeconds,
} from '../../hr-domain';
import { getTodayIsoTehran } from '../../jalali';
import { createProjectId } from '../../project-domain';
import { useOutsideClose } from '../popover';
import { Badge, Button, cx } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';

function toggleThemeNow(): 'light' | 'dark' {
  const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const next = cur === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('portal-theme', next);
  } catch {
    // ignore storage errors
  }
  return next;
}

/**
 * منوی پاپ‌اور هوشمند کارت پروفایل در سایدبار (الگوی DropdownMenu / Popover در shadcn/ui).
 * امکان ثبت ورود/خروج و مشاهدهٔ تایمر مینی از هر صفحه‌ای در ERP بدون خروج از صفحهٔ فعلی.
 */
export function ProfilePopover() {
  const { user, workspace, update, logout, isAdmin, access, me, can } = useWorkspace();
  const canEdit = can('hr.self') || can('hr.manage');
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  );
  const [nowIso, setNowIso] = useState(() => nowTehranIsoSeconds());
  const wrapRef = useRef<HTMLDivElement>(null);

  useOutsideClose([wrapRef], open, () => setOpen(false));

  const todayIso = getTodayIsoTehran();
  const todayDay = useMemo(
    () => (me ? (workspace.workDays ?? []).find((d) => d.memberId === me.id && d.date === todayIso) : undefined),
    [me, workspace.workDays, todayIso],
  );
  const openEntry = getOpenCheckIn(todayDay);
  const isClosed = todayDay ? effectiveWorkDayStatus(todayDay, todayIso) === 'closed' : false;

  useEffect(() => {
    if (!open || !openEntry) return;
    const t = window.setInterval(() => setNowIso(nowTehranIsoSeconds()), 1000);
    return () => window.clearInterval(t);
  }, [open, openEntry]);

  const totalSeconds = todayDay ? computeWorkDayDurationSeconds(todayDay, openEntry ? nowIso : undefined) : 0;
  const profileHref = me ? `/members/${encodeURIComponent(me.id)}` : '/hr';

  const quickCheckIn = () => {
    if (!me || !canEdit || openEntry || isClosed) return;
    const ts = nowTehranIsoSeconds();
    update((ws) => {
      ws.workDays ??= [];
      let day = ws.workDays.find((d) => d.memberId === me.id && d.date === todayIso);
      if (!day) {
        day = {
          id: createProjectId(),
          memberId: me.id,
          date: todayIso,
          status: 'in-progress',
          entries: [],
          eodReport: '',
          eodSubmittedAt: '',
          updatedAt: ts,
        };
        ws.workDays.push(day);
      }
      day.entries.push({ id: createProjectId(), type: 'check-in', at: ts, source: 'self', note: '' });
      day.status = 'in-progress';
      day.updatedAt = ts;
    });
    toast(`ورود شما در ساعت ${formatTimeShort(ts)} ثبت شد.`);
  };

  const quickCheckOut = () => {
    if (!me || !canEdit || !openEntry || isClosed) return;
    const ts = nowTehranIsoSeconds();
    update((ws) => {
      const day = (ws.workDays ?? []).find((d) => d.memberId === me.id && d.date === todayIso);
      if (!day) return;
      day.entries.push({ id: createProjectId(), type: 'check-out', at: ts, source: 'self', note: '' });
      day.updatedAt = ts;
    });
    toast(`خروج موقت در ساعت ${formatTimeShort(ts)} ثبت شد.`);
  };

  return (
    <div ref={wrapRef} className="relative w-full">
      {open ? (
        <div
          role="menu"
          aria-label="منوی سریع پروفایل"
          data-testid="profile-popover-menu"
          className="card absolute bottom-full inset-x-0 z-50 mb-2 flex flex-col gap-2 rounded-2xl p-2.5 shadow-2xl"
        >
          {/* ویجت مینی حضور و تایمر زنده */}
          {me ? (
            <div className="rounded-xl border border-line bg-surface-2/70 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-fg">
                  <Clock className={cx('size-3.5', openEntry ? 'text-ok' : 'text-accent')} aria-hidden />
                  {openEntry ? 'در حال کار' : isClosed ? 'روز بسته‌شده' : 'حضور امروز'}
                </span>
                <Badge tone={openEntry ? 'ok' : isClosed ? 'info' : 'neutral'}>
                  <span dir="ltr" className="font-mono tabular-nums">
                    {formatDurationClock(totalSeconds)}
                  </span>
                </Badge>
              </div>
              {canEdit && !isClosed ? (
                <div className="mt-2 flex gap-1.5">
                  {!openEntry ? (
                    <Button size="sm" variant="primary" icon={LogIn} className="flex-1" onClick={quickCheckIn}>
                      ثبت ورود
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" variant="secondary" icon={PauseCircle} className="flex-1" onClick={quickCheckOut}>
                        خروج موقت
                      </Button>
                      <Link
                        href="/hr?tab=my-day"
                        onClick={() => setOpen(false)}
                        className="inline-flex min-h-8 items-center justify-center rounded-xl bg-accent px-2.5 text-xs font-semibold text-on-accent hover:bg-accent-strong"
                      >
                        پایان روز
                      </Link>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-0.5">
            <Link
              href={profileHref}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-accent-soft hover:text-accent"
            >
              <UserRoundCog className="size-4" aria-hidden />
              پرونده و پروفایل من
            </Link>
            <Link
              href="/hr?tab=my-day"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-accent-soft hover:text-accent"
            >
              <UserCheck className="size-4" aria-hidden />
              روز کاری و مرخصی‌های من
            </Link>
            <Link
              href="/vault"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-accent-soft hover:text-accent"
            >
              <KeyRound className="size-4" aria-hidden />
              دسترسی‌های من (گاوصندوق)
            </Link>
            <Link
              href="/settings?tab=notifications"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-accent-soft hover:text-accent"
            >
              <Bell className="size-4" aria-hidden />
              اعلان‌های گوشی
            </Link>
            <button
              type="button"
              onClick={() => setTheme(toggleThemeNow())}
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-right text-xs font-semibold text-fg transition-colors hover:bg-accent-soft hover:text-accent"
            >
              {theme === 'light' ? <Moon className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />}
              {theme === 'light' ? 'تغییر به تم تیره' : 'تغییر به تم روشن'}
            </button>
          </div>

          <div className="border-t border-line pt-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                void logout();
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-right text-xs font-semibold text-danger transition-colors hover:bg-danger-soft"
            >
              <LogOut className="size-4" aria-hidden />
              خروج از حساب کاربری
            </button>
          </div>
        </div>
      ) : null}

      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid="profile-popover-trigger"
        onClick={() => {
          setNowIso(nowTehranIsoSeconds());
          setOpen((o) => !o);
        }}
        className={cx(
          'flex w-full items-center gap-2 overflow-hidden rounded-2xl border px-2.5 py-2 text-right transition-colors',
          open
            ? 'border-accent bg-accent-soft/40'
            : 'border-line bg-surface/75 hover:border-accent/60 hover:bg-surface',
        )}
      >
        <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent">
          {user.displayName.slice(0, 1) || '؟'}
          {openEntry ? (
            <span title="حضور جاری ثبت شده" className="absolute bottom-0 right-0 size-2.5 rounded-full bg-ok ring-2 ring-surface" />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-sm leading-tight">{user.displayName}</b>
          <small className="block truncate text-[11px] text-muted">
            {openEntry ? `در حال کار · از ${formatTimeShort(openEntry.at)}` : user.roleLabel}
            {!openEntry && !isAdmin ? (access.member ? ` · ${access.member.name}` : ' · بدون عضو') : ''}
          </small>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
      </button>
    </div>
  );
}
