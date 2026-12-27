'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  Clock,
  Flag,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
  UsersRound,
  Video,
} from 'lucide-react';
import type { LucideProps } from 'lucide-react';
import { normalizeIdentity } from '../access';
import { toPersianDigits } from '../jalali';
import { stageLabel } from '../labels';
import { cx } from './primitives';
import { useWorkspace } from './workspace-context';

type Icon = ComponentType<LucideProps>;

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords?: string;
  icon: Icon;
  href: string;
}

/**
 * پالت فرمان هوشمند (الهام‌گرفته از CommandDialog در shadcn/ui) با کلید میانبر Ctrl+K / ⌘K.
 * جست‌وجوی آنی در صفحه‌ها، پروژه‌ها، همکاران، گاوصندوق و میان‌برهای منابع انسانی.
 */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { workspace, can } = useWorkspace();
  const canOpenSettings = can('settings.manage') || can('roles.manage') || can('mcp.manage') || can('taraz.manage');
  const canManageVault = can('vault.manage');
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<CommandItem[]>(() => {
    const pages: CommandItem[] = [
      { id: 'pg-dash', group: 'صفحه‌ها', label: 'داشبورد', hint: 'نمای کلی و KPIها', icon: LayoutDashboard, href: '/dashboard' },
      { id: 'pg-proj', group: 'صفحه‌ها', label: 'لیست پروژه‌ها', hint: `${toPersianDigits(workspace.projects.filter((p) => p.recordStatus === 'active').length)} پروژهٔ فعال`, icon: FolderKanban, href: '/projects' },
      { id: 'pg-hr', group: 'صفحه‌ها', label: 'منابع انسانی و حضور و غیاب', hint: 'تایمر، گزارش پایان روز و مرخصی', icon: UserCheck, href: '/hr' },
      { id: 'pg-cal', group: 'صفحه‌ها', label: 'تقویم یکپارچه', hint: 'حضور، جلسات و ددلاین‌ها', icon: CalendarDays, href: '/calendar' },
      { id: 'pg-meet', group: 'صفحه‌ها', label: 'جلسات', hint: 'پروژه‌ای، تیمی و دوره‌ای', icon: Video, href: '/meetings' },
      { id: 'pg-vault', group: 'صفحه‌ها', label: 'گاوصندوق اعتبارنامه‌ها', hint: 'دسترسی‌های امن و رمزها', icon: KeyRound, href: '/vault' },
      { id: 'pg-members', group: 'صفحه‌ها', label: 'اعضا', hint: 'فهرست و پروندهٔ همکاران', icon: UsersRound, href: '/members' },
      { id: 'pg-reports', group: 'صفحه‌ها', label: 'گزارش‌ها', icon: ChartColumn, href: '/reports' },
      { id: 'pg-timeline', group: 'صفحه‌ها', label: 'زمان‌بندی', icon: CalendarRange, href: '/timeline' },
      { id: 'pg-ms', group: 'صفحه‌ها', label: 'مایلستون‌ها', icon: Flag, href: '/milestones' },
      { id: 'pg-cust', group: 'صفحه‌ها', label: 'مشتری‌ها', icon: Users, href: '/customers' },
      ...(canOpenSettings ? [{ id: 'pg-set', group: 'صفحه‌ها', label: 'تنظیمات ماژول‌ها', icon: Settings, href: '/settings' }] : []),
    ];

    const quickActions: CommandItem[] = [
      { id: 'qa-att', group: 'میان‌برهای سریع', label: 'ثبت ورود / خروج و گزارش پایان روز', hint: 'منابع انسانی', icon: Clock, href: '/hr?tab=my-day' },
      { id: 'qa-leave', group: 'میان‌برهای سریع', label: 'ثبت یا پیگیری مرخصی', hint: 'منابع انسانی', icon: CalendarDays, href: '/hr?tab=leaves' },
      ...(canManageVault
        ? [{ id: 'qa-team', group: 'میان‌برهای سریع', label: 'کارتابل تأیید مدیریت منابع انسانی', hint: 'مرخصی‌ها و اصلاح تردد', icon: ShieldCheck, href: '/hr?tab=team' }]
        : []),
    ];

    const projects: CommandItem[] = workspace.projects
      .filter((p) => p.recordStatus === 'active')
      .slice(0, 40)
      .map((p) => ({
        id: `prj-${p.id}`,
        group: 'پروژه‌ها',
        label: p.name,
        hint: `${p.code} · ${stageLabel(p.stage)}`,
        keywords: `${p.code} ${p.client} ${p.department}`,
        icon: FolderKanban,
        href: `/projects/${encodeURIComponent(p.id)}`,
      }));

    const members: CommandItem[] = workspace.members.slice(0, 30).map((m) => ({
      id: `mem-${m.id}`,
      group: 'همکاران',
      label: m.name,
      hint: [m.title, m.department].filter(Boolean).join(' · ') || 'پروندهٔ همکار',
      keywords: `${m.email} ${m.username}`,
      icon: UsersRound,
      href: `/members/${encodeURIComponent(m.id)}`,
    }));

    const vault: CommandItem[] = (workspace.vaultCredentials ?? []).slice(0, 20).map((c) => ({
      id: `vlt-${c.id}`,
      group: 'گاوصندوق',
      label: c.title,
      hint: c.kind,
      icon: KeyRound,
      href: '/vault',
    }));

    return [...quickActions, ...pages, ...projects, ...members, ...vault];
  }, [workspace.projects, workspace.members, workspace.vaultCredentials, canOpenSettings, canManageVault]);

  const filtered = useMemo(() => {
    const q = normalizeIdentity(query);
    if (!q) return items.slice(0, 14);
    return items
      .filter((item) => normalizeIdentity(`${item.label} ${item.hint ?? ''} ${item.keywords ?? ''} ${item.group}`).includes(q))
      .slice(0, 18);
  }, [items, query]);

  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  if (!open) return null;

  const choose = (item: CommandItem) => {
    onClose();
    setQuery('');
    router.push(item.href);
  };

  const groups: Array<{ name: string; items: Array<{ item: CommandItem; flatIndex: number }> }> = [];
  filtered.forEach((item, flatIndex) => {
    const existing = groups.find((g) => g.name === item.group);
    if (existing) existing.items.push({ item, flatIndex });
    else groups.push({ name: item.group, items: [{ item, flatIndex }] });
  });

  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-start justify-items-center bg-black/45 px-3 pt-[12vh] backdrop-blur-sm"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      data-testid="command-palette"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="جست‌وجوی سریع فرمان‌ها"
        className="card flex max-h-[72dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl shadow-2xl"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
          } else if (e.key === 'Enter' && filtered[safeIndex]) {
            e.preventDefault();
            choose(filtered[safeIndex]!);
          }
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search className="size-4 shrink-0 text-accent" aria-hidden />
          <input
            ref={inputRef}
            id="command-palette-input"
            name="commandPaletteQuery"
            className="h-8 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
            placeholder="جست‌وجوی پروژه، همکار، صفحه یا کار سریع…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
          />
          <kbd className="hidden rounded-lg border border-line bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-muted sm:inline-block">
            ESC
          </kbd>
        </div>

        <div className="sidebar-scroll flex-1 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">موردی با این عبارت پیدا نشد.</p>
          ) : (
            groups.map((g) => (
              <div key={g.name} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1 text-[11px] font-bold text-muted">{g.name}</div>
                <ul className="flex flex-col gap-0.5">
                  {g.items.map(({ item, flatIndex }) => {
                    const IconCmp = item.icon;
                    const active = flatIndex === safeIndex;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => choose(item)}
                          className={cx(
                            'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-right text-sm transition-colors',
                            active ? 'bg-accent-soft text-accent' : 'text-fg hover:bg-surface-2',
                          )}
                        >
                          <IconCmp className="size-4 shrink-0" aria-hidden />
                          <span className="min-w-0 flex-1 truncate font-semibold">{item.label}</span>
                          {item.hint ? (
                            <span className="max-w-[40%] truncate text-xs text-muted">{item.hint}</span>
                          ) : null}
                          {active ? <ArrowLeft className="size-3.5 shrink-0" aria-hidden /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line bg-surface-2/50 px-4 py-2 text-[11px] text-muted">
          <span>جابه‌جایی با کلیدهای جهت و انتخاب با Enter</span>
          <span dir="ltr" className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
