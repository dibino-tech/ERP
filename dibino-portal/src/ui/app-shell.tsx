'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  CalendarDays,
  CalendarRange,
  ChartColumn,
  ChevronDown,
  Cloud,
  CloudAlert,
  Code2,
  Ellipsis,
  Flag,
  FolderKanban,
  Globe,
  KeyRound,
  Layers,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Search,
  Settings,
  TrendingUp,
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
  { href: '/calendar', label: 'تقویم یکپارچه', short: 'تقویم', icon: CalendarDays },
  { href: '/meetings', label: 'جلسات', short: 'جلسات', icon: Video },
  { href: '/vault', label: 'گاوصندوق', short: 'گاوصندوق', icon: KeyRound },
  { href: '/timeline', label: 'زمان‌بندی', short: 'زمان‌بندی', icon: CalendarRange },
  { href: '/milestones', label: 'مایلستون‌ها', short: 'مایلستون', icon: Flag },
  { href: '/customers', label: 'مشتری‌ها', short: 'مشتری‌ها', icon: Users },
];

const DEFAULT_TEAM_ICONS: Record<string, Icon> = {
  'برنامه‌نویسی': Code2,
  'سایت': Globe,
  'سئو': TrendingUp,
};

function titleFor(pathname: string): { label: string; icon: Icon } {
  if (pathname.startsWith('/settings')) return { label: 'تنظیمات', icon: Settings };
  if (pathname.startsWith('/projects/')) return { label: 'جزئیات پروژه', icon: FolderKanban };
  if (pathname.startsWith('/members/')) return { label: 'پروندهٔ همکار', icon: UsersRound };
  const item = NAV.find((n) => pathname.startsWith(n.href));
  return item ? { label: item.label, icon: item.icon } : { label: 'داشبورد', icon: LayoutDashboard };
}

function SyncChip() {
  const sync = useSyncState();
  const map = {
    synced: { icon: Cloud, text: 'ذخیره شد', cls: 'text-ok' },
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
  const search = useSearchParams();
  const router = useRouter();
  const { user, workspace, logout, isAdmin, me } = useWorkspace();
  const title = titleFor(pathname);
  const TitleIcon = title.icon;
  const activeTeam = pathname === '/projects' ? search.get('team') : null;

  // بخش‌ها به‌صورت پیش‌فرض بسته است و فقط با کلیک روی «بخش‌ها» باز می‌شود.
  const [teamsOpen, setTeamsOpen] = useState(false);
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

  const teams = useMemo(() => {
    const fromSettings = (workspace.moduleSettings?.projectDepartments ?? [])
      .filter((d) => d.active)
      .sort((a, b) => a.order - b.order)
      .map((d) => d.label);
    const list = fromSettings.length > 0 ? fromSettings : ['برنامه‌نویسی', 'سایت', 'سئو'];
    return list.map((team) => ({ team, icon: DEFAULT_TEAM_ICONS[team] ?? Layers }));
  }, [workspace.moduleSettings?.projectDepartments]);

  const projectCount = workspace.projects.filter((p) => p.recordStatus === 'active').length;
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

  const isActive = (href: string) => (href === '/projects' ? pathname === '/projects' && !activeTeam : pathname.startsWith(href));

  return (
    <div className="min-h-dvh">
      {/* زیر نوار وضعیت گوشی در حالت نصب‌شده (iOS: black-translucent) محتوا پشت ساعت/ناچ دیده نشود؛ در مرورگر ارتفاعش صفر است. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[env(safe-area-inset-top)] bg-bg" />
      {/* سایدبار معلق دسکتاپ با چیدمان سه‌بخشی (سربرگ ثابت، ناوبری اسکرول‌پذیر، پروفایل پین‌شده داخل کادر) */}
      <aside
        className="glass fixed inset-y-3 right-3 z-40 hidden w-64 flex-col overflow-hidden rounded-[28px] p-3 lg:flex"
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

        {/* بخش میانی اسکرول‌پذیر: ناوبری و بخش‌های بازشو */}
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
                  {item.href === '/projects' ? (
                    <span className={cx('rounded-full px-2 text-xs', active ? 'bg-black/10' : 'bg-surface-2')}>
                      {toPersianDigits(projectCount)}
                    </span>
                  ) : null}
                  {item.href === '/hr' && pendingHrCount > 0 ? (
                    <span className={cx('rounded-full px-2 text-xs', active ? 'bg-black/10' : 'bg-warn-soft text-warn')}>
                      {toPersianDigits(pendingHrCount)}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {/* بخش‌ها — به‌صورت پیش‌فرض بسته (Collapsible) و با کلیک باز می‌شود */}
          <div className="mt-3 border-t border-line/70 pt-2.5">
            <button
              type="button"
              aria-expanded={teamsOpen}
              aria-controls="sidebar-teams"
              data-testid="sidebar-teams-toggle"
              onClick={() => setTeamsOpen((o) => !o)}
              className={cx(
                'flex min-h-9 w-full items-center justify-between gap-2 rounded-2xl px-3 text-xs font-bold transition-colors',
                teamsOpen || activeTeam ? 'bg-surface-2/80 text-fg' : 'text-muted hover:bg-accent-soft hover:text-fg',
              )}
            >
              <span className="flex items-center gap-2">
                <Layers className="size-4 text-accent" aria-hidden />
                <span>بخش‌ها</span>
                {!teamsOpen && activeTeam ? (
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                    {activeTeam}
                  </span>
                ) : null}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="rounded-full bg-surface px-1.5 text-[11px] font-semibold text-muted">
                  {toPersianDigits(teams.length)}
                </span>
                <ChevronDown
                  className={cx('size-4 transition-transform duration-200', teamsOpen && 'rotate-180')}
                  aria-hidden
                />
              </span>
            </button>

            <div
              id="sidebar-teams"
              className={cx(
                'grid transition-[grid-template-rows,opacity] duration-200',
                teamsOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
              )}
            >
              <div className="overflow-hidden">
                <nav className="mt-1 flex flex-col gap-0.5 pe-1 ps-2" aria-label="بخش‌ها">
                  {teams.map(({ team, icon: IconCmp }) => (
                    <Link
                      key={team}
                      href={`/projects?team=${encodeURIComponent(team)}`}
                      tabIndex={teamsOpen ? 0 : -1}
                      aria-current={activeTeam === team ? 'page' : undefined}
                      className={cx(
                        'flex min-h-9 items-center gap-2.5 rounded-2xl px-3 text-sm transition-colors',
                        activeTeam === team
                          ? 'bg-accent-soft font-semibold text-accent'
                          : 'text-muted hover:bg-accent-soft hover:text-fg',
                      )}
                    >
                      <IconCmp className="size-4 shrink-0" aria-hidden />
                      <span className="truncate">{team}</span>
                    </Link>
                  ))}
                </nav>
              </div>
            </div>
          </div>
        </div>

        {/* بخش پایین ثابت: تنظیمات + کارت پروفایل کاملاً درون کادر سایدبار */}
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

      <div className="lg:pr-[17.5rem]">
        {/* نوار بالای معلق و شیشه‌ای */}
        <header className="glass sticky top-[calc(0.75rem+env(safe-area-inset-top))] z-30 mx-3 mt-[calc(0.75rem+env(safe-area-inset-top))] flex h-14 items-center gap-2 rounded-[22px] px-2 sm:px-3 lg:mx-4" data-testid="floating-topbar">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
            <TitleIcon className="size-[18px]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <b className="block truncate text-[15px] leading-tight">{title.label}</b>
            <small className="block truncate text-xs text-muted">{workspace.settings.workspaceName}</small>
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

        <main className="mx-auto w-full max-w-[1400px] px-4 pb-[calc(8rem+env(safe-area-inset-bottom))] pt-6 sm:px-page-x sm:pt-[var(--space-page-top)] lg:pb-12">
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
      <nav className="glass fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 flex h-16 items-stretch justify-around rounded-[26px] px-1 lg:hidden" aria-label="ناوبری موبایل" data-testid="mobile-tabbar">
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
