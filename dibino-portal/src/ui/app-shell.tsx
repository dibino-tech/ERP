'use client';

import { useEffect, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  CalendarRange,
  ChartColumn,
  Clock,
  Cloud,
  CloudAlert,
  Code2,
  Ellipsis,
  Flag,
  FolderKanban,
  Globe,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Settings,
  TrendingUp,
  Users,
  UsersRound,
} from 'lucide-react';
import type { LucideProps } from 'lucide-react';
import { toPersianDigits } from '../jalali';
import { cx, IconButton } from './primitives';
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
  { href: '/hr', label: 'منابع انسانی', short: 'HR', icon: Clock },
  { href: '/timeline', label: 'زمان‌بندی', short: 'زمان‌بندی', icon: CalendarRange },
  { href: '/milestones', label: 'مایلستون‌ها', short: 'مایلستون', icon: Flag },
  { href: '/customers', label: 'مشتری‌ها', short: 'مشتری‌ها', icon: Users },
];

const TEAMS: Array<{ team: string; icon: Icon }> = [
  { team: 'برنامه‌نویسی', icon: Code2 },
  { team: 'سایت', icon: Globe },
  { team: 'سئو', icon: TrendingUp },
];

function titleFor(pathname: string): { label: string; icon: Icon } {
  if (pathname.startsWith('/settings')) return { label: 'تنظیمات', icon: Settings };
  if (pathname.startsWith('/projects/')) return { label: 'جزئیات پروژه', icon: FolderKanban };
  if (pathname.startsWith('/members/')) return { label: 'پرونده همکار', icon: UsersRound };
  const item = NAV.find((n) => pathname.startsWith(n.href));
  return item ? { label: item.label, icon: item.icon } : { label: 'داشبورد', icon: LayoutDashboard };
}

function SyncChip() {
  const { storageMode } = useWorkspace();
  const sync = useSyncState();
  const map = {
    synced: { icon: Cloud, text: storageMode === 'remote-api' ? 'متصل به API' : 'ذخیره شد', cls: 'text-ok' },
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

function Avatar({ name }: { name: string }) {
  return <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent">{name.slice(0, 1) || '؟'}</span>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/dashboard';
  const search = useSearchParams();
  const router = useRouter();
  const { user, workspace, logout, isAdmin, access } = useWorkspace();
  const title = titleFor(pathname);
  const TitleIcon = title.icon;
  const activeTeam = pathname === '/projects' ? search.get('team') : null;
  const [moreOpen, setMoreOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMoreOpen(false);
  }

  // میانبرها: Ctrl/Cmd + ۱..۵ برای صفحه‌ها و Ctrl/Cmd + K برای جست‌وجوی پروژه
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= NAV.length) {
        e.preventDefault();
        router.push(NAV[n - 1]!.href);
      } else if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const el = document.getElementById('project-search');
        if (el) el.focus();
        else router.push('/projects?focus=search');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  const projectCount = workspace.projects.filter((p) => p.recordStatus === 'active').length;
  const isActive = (href: string) => (href === '/projects' ? pathname === '/projects' && !activeTeam : pathname.startsWith(href));

  return (
    <div className="min-h-dvh">
      {/* سایدبار معلق دسکتاپ */}
      <aside className="glass fixed inset-y-3 right-3 z-40 hidden w-64 flex-col rounded-[28px] p-3 lg:flex" aria-label="ناوبری اصلی">
        <Link href="/dashboard" className="mb-3 flex items-center gap-2 px-2 py-2" aria-label="داشبورد">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/dibino-logo.png" alt="" className="h-9 w-auto light:hidden" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/dibino-logo-light.png" alt="" className="hidden h-9 w-auto light:block" />
          <span className="sr-only">{workspace.settings.workspaceName}</span>
        </Link>
        <div className="mb-3 flex items-center gap-2 rounded-2xl bg-surface-2 p-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-accent text-sm font-extrabold text-on-accent">{workspace.settings.workspaceBadge || 'پ'}</span>
          <span className="min-w-0">
            <b className="block truncate text-sm">{workspace.settings.workspaceName}</b>
            <small className="block truncate text-xs text-muted">{workspace.settings.workspaceSubtitle}</small>
          </span>
        </div>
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
                  'group flex min-h-10 items-center gap-3 rounded-2xl px-3 text-sm font-semibold transition-colors',
                  active ? 'bg-accent text-on-accent shadow-sm' : 'text-muted hover:bg-accent-soft hover:text-fg',
                )}
              >
                <IconCmp className="size-[18px]" aria-hidden />
                <span className="flex-1">{item.label}</span>
                {item.href === '/projects' ? <span className={cx('rounded-full px-2 text-xs', active ? 'bg-black/10' : 'bg-surface-2')}>{toPersianDigits(projectCount)}</span> : null}
              </Link>
            );
          })}
        </nav>
        <div className="mt-5 px-3 text-xs font-semibold text-muted">بخش‌ها</div>
        <nav className="mt-1 flex flex-col gap-0.5" aria-label="بخش‌ها">
          {TEAMS.map(({ team, icon: IconCmp }) => (
            <Link
              key={team}
              href={`/projects?team=${encodeURIComponent(team)}`}
              aria-current={activeTeam === team ? 'page' : undefined}
              className={cx('flex min-h-9 items-center gap-3 rounded-2xl px-3 text-sm transition-colors', activeTeam === team ? 'bg-accent-soft font-semibold text-accent' : 'text-muted hover:bg-accent-soft hover:text-fg')}
            >
              <IconCmp className="size-4" aria-hidden />
              {team}
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1">
          <Link
            href="/settings"
            aria-current={pathname.startsWith('/settings') ? 'page' : undefined}
            className={cx('flex min-h-10 items-center gap-3 rounded-2xl px-3 text-sm font-semibold', pathname.startsWith('/settings') ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-accent-soft hover:text-fg')}
          >
            <Settings className="size-[18px]" aria-hidden />
            تنظیمات
          </Link>
          <div className="flex items-center gap-2 rounded-2xl border border-line p-2">
            <Avatar name={user.displayName} />
            <span className="min-w-0 flex-1">
              <b className="block truncate text-sm">{user.displayName}</b>
              <small className="block truncate text-xs text-muted">
                {user.roleLabel}
                {!isAdmin ? (access.member ? ` · ${access.member.name}` : ' · بدون عضو متناظر') : ''}
              </small>
            </span>
            <IconButton icon={LogOut} label="خروج" onClick={() => void logout()} className="size-9" />
          </div>
        </div>
      </aside>

      <div className="lg:pr-[17.5rem]">
        {/* نوار بالای معلق و شیشه‌ای (شبیه Contacts در iOS) */}
        <header className="glass sticky top-3 z-30 mx-3 mt-3 flex h-14 items-center gap-2 rounded-[22px] px-2 sm:px-3 lg:mx-4" data-testid="floating-topbar">
          <span className="grid size-9 place-items-center rounded-full bg-accent-soft text-accent">
            <TitleIcon className="size-[18px]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <b className="block truncate text-[15px] leading-tight">{title.label}</b>
            <small className="block truncate text-xs text-muted">{workspace.settings.workspaceName}</small>
          </div>
          <SyncChip />
          <ThemeToggle />
          <Link href="/settings" aria-label="تنظیمات" title="تنظیمات" className="grid size-10 place-items-center rounded-full text-muted hover:bg-accent-soft hover:text-accent lg:hidden">
            <Settings className="size-[18px]" aria-hidden />
          </Link>
          <span className="hidden items-center gap-2 ps-1 sm:flex lg:hidden">
            <Avatar name={user.displayName} />
          </span>
          <IconButton icon={LogOut} label="خروج" onClick={() => void logout()} className="lg:hidden" />
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 pb-32 pt-6 sm:px-6 lg:pb-10">{children}</main>
      </div>

      {/* تب‌بار معلق و شیشه‌ای موبایل */}
      {moreOpen ? (
        <>
          <button type="button" aria-label="بستن منو" className="fixed inset-0 z-30 bg-black/20 lg:hidden" onClick={() => setMoreOpen(false)} />
          <nav id="mobile-more" className="glass fixed inset-x-3 bottom-[5.25rem] z-40 grid grid-cols-2 gap-1 rounded-[22px] p-2 lg:hidden" aria-label="صفحه‌های بیشتر" data-testid="mobile-more">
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
      <nav className="glass fixed inset-x-3 bottom-3 z-40 flex h-16 items-stretch justify-around rounded-[26px] px-1 pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="ناوبری موبایل" data-testid="mobile-tabbar">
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
    </div>
  );
}
