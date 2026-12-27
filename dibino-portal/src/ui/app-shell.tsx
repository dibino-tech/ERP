'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CalendarDays,
  CalendarRange,
  ChartColumn,
  CloudAlert,
  Ellipsis,
  Flag,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Search,
  ReceiptText,
  Settings,
  UserCheck,
  Users,
  UsersRound,
  Video,
} from 'lucide-react';
import type { LucideProps } from 'lucide-react';
import { getOpenCheckIn } from '../hr-domain';
import { getTodayIsoTehran, toPersianDigits } from '../jalali';
import { CommandPalette } from './command-palette';
import { ProfilePopover } from './smart/profile-popover';
import { SidebarPresence } from './sidebar-presence';
import { cx, IconButton } from './primitives';
import { RouteReveal } from './motion';
import { useSyncState, useWorkspace } from './workspace-context';
import { ThemeToggle } from './theme-toggle';

export { ThemeToggle };

type Icon = ComponentType<LucideProps>;

/** tab: در تب‌بار موبایل مستقیم دیده می‌شود؛ بقیه زیر «بیشتر» می‌روند. */
export const NAV: Array<{ href: string; label: string; short: string; icon: Icon; tab?: boolean }> = [
  { href: '/dashboard', label: 'داشبورد', short: 'داشبورد', icon: LayoutDashboard, tab: true },
  { href: '/projects', label: 'لیست پروژه‌ها', short: 'پروژه‌ها', icon: FolderKanban, tab: true },
  { href: '/reports', label: 'گزارش‌ها', short: 'گزارش‌ها', icon: ChartColumn, tab: true },
  { href: '/members', label: 'اعضا', short: 'اعضا', icon: UsersRound, tab: true },
  { href: '/hr', label: 'منابع انسانی', short: 'منابع انسانی', icon: UserCheck },
  { href: '/payslips', label: 'فیش حقوقی', short: 'فیش حقوقی', icon: ReceiptText },
  { href: '/calendar', label: 'تقویم یکپارچه', short: 'تقویم', icon: CalendarDays },
  { href: '/meetings', label: 'جلسات', short: 'جلسات', icon: Video },
  { href: '/vault', label: 'گاوصندوق', short: 'گاوصندوق', icon: KeyRound },
  { href: '/timeline', label: 'زمان‌بندی', short: 'زمان‌بندی', icon: CalendarRange },
  { href: '/milestones', label: 'مایلستون‌ها', short: 'مایلستون', icon: Flag },
  { href: '/customers', label: 'مشتری‌ها', short: 'مشتری‌ها', icon: Users },
];

function titleFor(pathname: string): { label: string; icon: Icon } {
  if (pathname.startsWith('/settings')) return { label: 'تنظیمات', icon: Settings };
  if (pathname.startsWith('/projects/')) return { label: 'جزئیات پروژه', icon: FolderKanban };
  if (pathname.startsWith('/members/')) return { label: 'پروندهٔ همکار', icon: UsersRound };
  const item = NAV.find((n) => pathname.startsWith(n.href));
  return item ? { label: item.label, icon: item.icon } : { label: 'داشبورد', icon: LayoutDashboard };
}

function SyncChip() {
  const sync = useSyncState();
  if (sync === 'synced') return null;
  const map = {
    saving: { icon: LoaderCircle, text: 'در حال ذخیره…', cls: 'text-muted [&>svg]:animate-spin' },
    error: { icon: CloudAlert, text: 'خطای همگام‌سازی', cls: 'text-danger' },
  }[sync];
  const IconCmp = map.icon;
  return (
    <span role="status" data-testid="sync-status" className={cx('hidden items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold sm:inline-flex', map.cls)}>
      <IconCmp className="size-3.5" aria-hidden />
      {map.text}
    </span>
  );
}

function Avatar({ name, online = false }: { name: string; online?: boolean }) {
  return (
    <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent">
      {name.slice(0, 1) || '؟'}
      {online ? (
        <span
          title="حضور جاری ثبت شده"
          className="absolute bottom-0 right-0 size-2.5 rounded-full bg-ok ring-2 ring-surface"
        />
      ) : null}
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/dashboard';
  const router = useRouter();
  const { user, workspace, logout, me, can } = useWorkspace();
  const isAdmin = can('hr.manage');
  const title = titleFor(pathname);
  const TitleIcon = title.icon;

  const [cmdOpen, setCmdOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMoreOpen(false);
  }

  // میانبرها: Ctrl/Cmd + K برای پالت فرمان هوشمند و Ctrl/Cmd + ۱..۹ برای صفحه‌ها
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= Math.min(9, NAV.length)) {
        e.preventDefault();
        router.push(NAV[n - 1]!.href);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  const pendingHrCount = isAdmin
    ? (workspace.leaveRequests ?? []).filter((l) => l.status === 'pending').length +
      (workspace.attendanceCorrections ?? []).filter((c) => c.status === 'pending').length
    : 0;
  const isCheckedInNow = useMemo(() => {
    if (!me) return false;
    const today = getTodayIsoTehran();
    const wd = (workspace.workDays ?? []).find((d) => d.memberId === me.id && d.date === today);
    return Boolean(getOpenCheckIn(wd));
  }, [me, workspace.workDays]);

  const isActive = (href: string) => pathname.startsWith(href);

  return (
    <div className="min-h-dvh">
      {/* زیر نوار وضعیت گوشی در حالت نصب‌شده (iOS: black-translucent) محتوا پشت ساعت/ناچ دیده نشود؛ در مرورگر ارتفاعش صفر است. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[env(safe-area-inset-top)] bg-bg" />
      {/* سایدبار معلق دسکتاپ با چیدمان خلوت سه‌بخشی */}
      <aside
        className="glass fixed inset-y-3 right-3 z-40 hidden w-64 flex-col overflow-hidden rounded-[28px] p-3 lg:flex print:hidden"
        aria-label="ناوبری اصلی"
      >
        {/* بخش بالا: لوگو و هویت فضای کاری */}
        <div className="shrink-0">
          <Link href="/dashboard" className="mb-2 flex items-center gap-2 px-2 py-1.5" aria-label="داشبورد">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/loop-wordmark-dark.svg" alt="Loop" className="h-8 w-auto light:hidden" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/loop-wordmark.svg" alt="Loop" className="hidden h-8 w-auto light:block" />
            <span className="sr-only">{workspace.settings.workspaceName}</span>
          </Link>
          <div className="mb-2.5 flex items-center gap-2 rounded-2xl bg-surface-2 px-2.5 py-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent bg-brand text-xs font-extrabold text-on-accent">
              {workspace.settings.workspaceBadge || 'پ'}
            </span>
            <span className="min-w-0">
              <b className="block truncate text-sm leading-tight">{workspace.settings.workspaceName}</b>
              <small className="block truncate text-[11px] text-muted">{workspace.settings.workspaceSubtitle}</small>
            </span>
          </div>
        </div>

        {/* بخش میانی اسکرول‌پذیر: ناوبری */}
        <div className="sidebar-scroll -mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-2">
          <nav className="flex flex-col gap-0.5">
            {NAV.map((item) => {
              const active = isActive(item.href);
              const IconCmp = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cx(
                    'press group flex min-h-9 items-center gap-2.5 rounded-2xl px-3 text-sm font-semibold',
                    active ? 'bg-accent bg-brand text-on-accent shadow-sm' : 'text-muted hover:bg-accent-soft hover:text-fg',
                  )}
                >
                  <IconCmp className="size-[17px] shrink-0" aria-hidden />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.href === '/hr' && pendingHrCount > 0 ? (
                    <span className={cx('rounded-full px-2 text-xs', active ? 'bg-black/10' : 'bg-warn-soft text-warn')}>
                      {toPersianDigits(pendingHrCount)}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* بخش حضور زندهٔ تیم در امروز */}
        <SidebarPresence />

        {/* بخش پایین ثابت: تنظیمات + کارت پروفایل */}
        <div className="mt-2 flex shrink-0 flex-col gap-1.5 border-t border-line pt-2">
          <Link
            href="/settings"
            aria-current={pathname.startsWith('/settings') ? 'page' : undefined}
            className={cx(
              'flex min-h-9 items-center gap-2.5 rounded-2xl px-3 text-sm font-semibold transition-colors',
              pathname.startsWith('/settings') ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-accent-soft hover:text-fg',
            )}
          >
            <Settings className="size-[17px] shrink-0" aria-hidden />
            تنظیمات
          </Link>
          <ProfilePopover />
        </div>
      </aside>

      <div className="lg:pr-[17.5rem] print:pr-0">
        {/* نوار بالای معلق و شیشه‌ای */}
        <header className="glass sticky top-[calc(0.75rem+env(safe-area-inset-top))] z-30 mx-3 mt-[calc(0.75rem+env(safe-area-inset-top))] flex h-14 items-center gap-2 rounded-[22px] px-2 sm:px-3 lg:mx-4 print:hidden" data-testid="floating-topbar">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
            <TitleIcon className="size-[18px]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <b className="block truncate text-[15px] leading-tight">{title.label}</b>
          </div>
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            aria-label="جست‌وجوی سریع"
            data-testid="command-palette-trigger"
            className="hidden h-9 items-center gap-2 rounded-full border border-line bg-surface-2/80 px-3 text-xs text-muted transition-colors hover:border-accent hover:text-fg md:inline-flex"
          >
            <Search className="size-3.5" aria-hidden />
            <span>جست‌وجوی سریع…</span>
            <kbd dir="ltr" className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px]">
              Ctrl K
            </kbd>
          </button>
          <IconButton icon={Search} label="جست‌وجوی سریع" onClick={() => setCmdOpen(true)} className="md:hidden" />
          <SyncChip />
          <ThemeToggle />
          <Link href="/settings" aria-label="تنظیمات" title="تنظیمات" className="grid size-10 place-items-center rounded-full text-muted hover:bg-accent-soft hover:text-accent lg:hidden">
            <Settings className="size-[18px]" aria-hidden />
          </Link>
          <span className="hidden items-center gap-2 ps-1 sm:flex lg:hidden">
            <Avatar name={user.displayName} online={isCheckedInNow} />
          </span>
          <IconButton icon={LogOut} label="خروج" onClick={() => void logout()} className="lg:hidden" />
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 pb-[calc(8rem+env(safe-area-inset-bottom))] pt-6 sm:px-page-x sm:pt-[var(--space-page-top)] lg:pb-12 print:max-w-none print:p-0">
          <RouteReveal routeKey={pathname}>{children}</RouteReveal>
        </main>
      </div>

      {/* تب‌بار معلق و شیشه‌ای موبایل */}
      {moreOpen ? (
        <>
          <button type="button" aria-label="بستن منو" className="fixed inset-0 z-30 bg-black/20 lg:hidden" onClick={() => setMoreOpen(false)} />
          <nav id="mobile-more" className="glass fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-2 gap-1 rounded-[22px] p-2 lg:hidden" aria-label="صفحه‌های بیشتر" data-testid="mobile-more">
            {[...NAV.filter((n) => !n.tab), { href: '/settings', label: 'تنظیمات', short: 'تنظیمات', icon: Settings }].map((item) => {
              const active = pathname.startsWith(item.href);
              const IconCmp = item.icon;
              return (
                <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className={cx('flex min-h-11 items-center gap-2 rounded-2xl px-3 text-sm font-semibold', active ? 'bg-accent-soft text-accent' : 'text-fg hover:bg-accent-soft')}>
                  <IconCmp className="size-[18px]" aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </>
      ) : null}
      <nav className="glass print:hidden fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 flex h-16 items-stretch justify-around rounded-[26px] px-1 lg:hidden" aria-label="ناوبری موبایل" data-testid="mobile-tabbar" data-print-hide="1">
        {NAV.filter((n) => n.tab).map((item) => {
          const active = pathname.startsWith(item.href);
          const IconCmp = item.icon;
          return (
            <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className={cx('flex flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-colors', active ? 'text-accent' : 'text-muted')}>
              <span className={cx('grid h-7 w-12 place-items-center rounded-full transition-colors', active && 'bg-accent-soft')}>
                <IconCmp className="size-5" aria-hidden />
              </span>
              {item.short}
            </Link>
          );
        })}
        {(() => {
          const moreActive = NAV.some((n) => !n.tab && pathname.startsWith(n.href)) || pathname.startsWith('/settings');
          return (
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-controls="mobile-more"
              onClick={() => setMoreOpen((o) => !o)}
              className={cx('flex flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-colors', moreActive || moreOpen ? 'text-accent' : 'text-muted')}
            >
              <span className={cx('grid h-7 w-12 place-items-center rounded-full transition-colors', (moreActive || moreOpen) && 'bg-accent-soft')}>
                <Ellipsis className="size-5" aria-hidden />
              </span>
              بیشتر
            </button>
          );
        })()}
      </nav>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
