'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  CalendarOff,
  CheckCircle2,
  Clock,
  FileText,
  FolderKanban,
  ListTodo,
  Video,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { computeMeetingStatus, formatMeetingTimeRange, MEETING_COMPUTED_STATUS_LABELS } from '../../erp-domain';
import { formatTimeShort, LEAVE_STATUS_LABELS } from '../../hr-domain';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../jalali';
import { ACTION_STATUS_LABELS } from '../../labels';
import { Badge, cx, Section, Segmented } from '../primitives';
import type { Tone } from '../primitives';
import { useWorkspace } from '../workspace-context';

type FeedCategory = 'all' | 'projects' | 'hr' | 'meetings';

interface FeedItem {
  id: string;
  category: Exclude<FeedCategory, 'all'>;
  sortKey: string;
  whenLabel: string;
  title: string;
  detail: string;
  badge: string;
  tone: Tone;
  icon: LucideIcon;
  href: string;
  projectId?: string;
}

/**
 * فید خط زمانی تعاملی (Timeline / Activity Feed) در داشبورد.
 * آخرین فعالیت‌های پروژه‌ها، حضور/گزارش پایان روز، مرخصی‌ها و جلسات را با فیلتر فوری نمایش می‌دهد.
 */
export function ActivityFeed({
  onQuickViewProject,
}: {
  onQuickViewProject?: (projectId: string) => void;
}) {
  const { workspace, memberName } = useWorkspace();
  const [category, setCategory] = useState<FeedCategory>('all');
  const todayIso = getTodayIsoTehran();

  const items = useMemo<FeedItem[]>(() => {
    const out: FeedItem[] = [];

    // ۱. آخرین تغییرات اقدام‌ها و پروژه‌ها
    for (const p of workspace.projects) {
      if (p.recordStatus === 'archived') continue;
      for (const a of p.actions) {
        const at = a.completedAt || a.createdAt || p.updatedAt;
        if (!at) continue;
        out.push({
          id: `act-${p.id}-${a.id}`,
          category: 'projects',
          sortKey: at,
          whenLabel: formatJalaliHuman(at.slice(0, 10)),
          title: a.title,
          detail: `${p.name}${a.assigneeId ? ` · ${memberName(a.assigneeId)}` : ''}`,
          badge: ACTION_STATUS_LABELS[a.status],
          tone: a.status === 'done' ? 'ok' : a.deadline && a.deadline < todayIso && a.status !== 'cancelled' ? 'danger' : 'accent',
          icon: a.status === 'done' ? CheckCircle2 : ListTodo,
          href: `/projects/${encodeURIComponent(p.id)}?tab=actions`,
          projectId: p.id,
        });
      }
      if (p.updatedAt) {
        out.push({
          id: `prj-${p.id}`,
          category: 'projects',
          sortKey: p.updatedAt,
          whenLabel: formatJalaliHuman(p.updatedAt.slice(0, 10)),
          title: `به‌روزرسانی پروژهٔ ${p.name}`,
          detail: `${p.code}${p.owner ? ` · مالک: ${memberName(p.owner)}` : ''}`,
          badge: 'پروژه',
          tone: 'info',
          icon: FolderKanban,
          href: `/projects/${encodeURIComponent(p.id)}`,
          projectId: p.id,
        });
      }
    }

    // ۲. حضور، گزارش پایان روز و مرخصی‌ها
    for (const wd of workspace.workDays ?? []) {
      const lastEntry = wd.entries[wd.entries.length - 1];
      const sortKey = wd.eodSubmittedAt || lastEntry?.at || wd.updatedAt || wd.date;
      if (wd.eodReport.trim()) {
        out.push({
          id: `eod-${wd.id}`,
          category: 'hr',
          sortKey,
          whenLabel: `${formatJalaliHuman(wd.date)}${wd.eodSubmittedAt ? ` · ${formatTimeShort(wd.eodSubmittedAt)}` : ''}`,
          title: `گزارش پایان روز ${memberName(wd.memberId)}`,
          detail: wd.eodReport.slice(0, 100),
          badge: 'گزارش روز',
          tone: 'ok',
          icon: FileText,
          href: `/members/${encodeURIComponent(wd.memberId)}?tab=attendance`,
        });
      } else if (lastEntry) {
        out.push({
          id: `att-${wd.id}`,
          category: 'hr',
          sortKey,
          whenLabel: `${formatJalaliHuman(wd.date)} · ${formatTimeShort(lastEntry.at)}`,
          title: `${lastEntry.type === 'check-in' ? 'ورود' : 'خروج'} ${memberName(wd.memberId)}`,
          detail: `${toPersianDigits(wd.entries.length)} رکورد تردد ثبت شده`,
          badge: lastEntry.type === 'check-in' ? 'در حال کار' : 'خروج',
          tone: lastEntry.type === 'check-in' ? 'ok' : 'neutral',
          icon: Clock,
          href: `/members/${encodeURIComponent(wd.memberId)}?tab=attendance`,
        });
      }
    }

    for (const l of workspace.leaveRequests ?? []) {
      if (l.status === 'draft') continue;
      const sortKey = l.reviewedAt || l.updatedAt || l.createdAt || l.fromDate;
      out.push({
        id: `lv-${l.id}`,
        category: 'hr',
        sortKey,
        whenLabel: formatJalaliHuman(l.fromDate),
        title: `مرخصی ${l.leaveType} · ${memberName(l.memberId)}`,
        detail: l.toDate !== l.fromDate ? `از ${formatJalaliHuman(l.fromDate)} تا ${formatJalaliHuman(l.toDate)}` : formatJalaliHuman(l.fromDate),
        badge: LEAVE_STATUS_LABELS[l.status],
        tone: l.status === 'approved' ? 'ok' : l.status === 'rejected' ? 'danger' : l.status === 'pending' ? 'warn' : 'neutral',
        icon: CalendarOff,
        href: '/hr?tab=leaves',
      });
    }

    // ۳. جلسات (امروز و اخیر)
    for (const m of workspace.erpMeetings ?? []) {
      const st = computeMeetingStatus(m, todayIso);
      const sortKey = m.date === todayIso ? `${todayIso}T23:59:59` : `${m.date}T${m.startTime || '00:00'}:00`;
      out.push({
        id: `mt-${m.id}`,
        category: 'meetings',
        sortKey,
        whenLabel: `${formatJalaliHuman(m.date)} · ${formatMeetingTimeRange(m)}`,
        title: m.title,
        detail: m.outcome ? m.outcome.slice(0, 90) : m.date === todayIso ? 'جلسهٔ امروز' : 'جلسهٔ ثبت‌شده',
        badge: MEETING_COMPUTED_STATUS_LABELS[st],
        tone: st === 'held' ? 'ok' : st === 'not-held' ? 'danger' : st === 'pending-status' ? 'warn' : 'accent',
        icon: Video,
        href: '/meetings',
      });
    }

    return out.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [workspace.projects, workspace.workDays, workspace.leaveRequests, workspace.erpMeetings, memberName, todayIso]);

  const visible = useMemo(
    () => (category === 'all' ? items : items.filter((i) => i.category === category)).slice(0, 12),
    [items, category],
  );

  return (
    <Section
      title="نبض فعالیت‌های اخیر (Activity Feed)"
      icon={Activity}
      count={toPersianDigits(visible.length)}
      actions={
        <Segmented<FeedCategory>
          label="فیلتر فعالیت‌ها"
          value={category}
          onChange={setCategory}
          options={[
            { value: 'all', label: 'همه' },
            { value: 'projects', label: 'پروژه‌ها' },
            { value: 'hr', label: 'حضور و مرخصی' },
            { value: 'meetings', label: 'جلسات' },
          ]}
        />
      }
    >
      {visible.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted">هنوز فعالیتی در این دسته ثبت نشده است.</p>
      ) : (
        <ol className="relative flex flex-col gap-3 border-r-2 border-line pr-4" data-testid="dashboard-activity-feed">
          {visible.map((item) => {
            const IconCmp = item.icon;
            return (
              <li key={item.id} className="relative">
                <span
                  className={cx(
                    'absolute -right-[1.6rem] top-1 grid size-6 place-items-center rounded-full border border-line bg-surface',
                    item.tone === 'ok' && 'text-ok',
                    item.tone === 'danger' && 'text-danger',
                    item.tone === 'warn' && 'text-warn',
                    item.tone === 'info' && 'text-info',
                    item.tone === 'accent' && 'text-accent',
                    item.tone === 'neutral' && 'text-muted',
                  )}
                >
                  <IconCmp className="size-3.5" aria-hidden />
                </span>
                <div className="flex flex-wrap items-start justify-between gap-2 rounded-2xl border border-line/80 bg-surface-2/40 px-3 py-2.5 transition-colors hover:border-accent/60">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={item.href} className="min-w-0 whitespace-normal break-words text-sm font-bold text-fg hover:text-accent">
                        {item.title}
                      </Link>
                      <Badge tone={item.tone}>{item.badge}</Badge>
                    </div>
                    <p className="mt-0.5 whitespace-normal break-words text-xs text-muted">{item.detail}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted">
                    <span>{item.whenLabel}</span>
                    {item.projectId && onQuickViewProject ? (
                      <button
                        type="button"
                        onClick={() => onQuickViewProject(item.projectId!)}
                        className="font-semibold text-accent hover:underline"
                      >
                        پیش‌نمایش
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}
