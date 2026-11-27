'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Activity, Building2, ChartColumn, FolderKanban, History, Layers, ListChecks, TimerOff, UsersRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { identityKeys, refersTo } from '../../../src/access';
import { formatJalaliHuman, toPersianDigits } from '../../../src/jalali';
import { ACTION_STATUS_LABELS, stageLabel } from '../../../src/labels';
import { buildReports } from '../../../src/reports';
import type { CountRow } from '../../../src/reports';
import { Combobox } from '../../../src/ui/combobox';
import { EmptyState } from '../../../src/ui/empty-state';
import { Badge, cx, PageHeader, Section, Segmented, Stat } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

const BAR_TONE: Record<string, string> = {
  critical: 'bg-danger',
  'at-risk': 'bg-warn',
  healthy: 'bg-ok',
  paused: 'bg-muted',
  done: 'bg-info',
};

function Bars({ rows, testId, toneKey = false }: { rows: CountRow[]; testId: string; toneKey?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="text-sm text-muted">داده‌ای نیست.</p>;
  return (
    <ul className="flex flex-col gap-2.5" data-testid={testId}>
      {rows.map((r) => (
        <li key={r.key || 'none'} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate">{r.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-surface-2">
            <span className={cx('block h-full rounded-full', toneKey ? BAR_TONE[r.key] ?? 'bg-accent' : 'bg-accent')} style={{ width: `${(r.count / max) * 100}%` }} />
          </span>
          <b className="min-w-6 text-end">{toPersianDigits(r.count)}</b>
        </li>
      ))}
    </ul>
  );
}

export default function ReportsPage() {
  const { workspace, user, isAdmin, memberName } = useWorkspace();
  const [view, setView] = useState<'all' | 'mine'>('all');
  const [historyProject, setHistoryProject] = useState('');
  const personal = !isAdmin || view === 'mine';
  const r = useMemo(() => {
    const keys = identityKeys(user, workspace.members);
    return buildReports(workspace, { isMine: personal ? (id) => refersTo(id, keys) : undefined, stageLabel, memberName });
  }, [workspace, user, personal, memberName]);
  const history = historyProject ? r.history.filter((h) => h.projectId === historyProject) : r.history;
  const projectHref = (id: string, tab?: string) => `/projects/${encodeURIComponent(id)}${tab ? `?tab=${tab}` : ''}`;

  const stats: Array<{ label: string; value: number; icon: LucideIcon; tone: 'accent' | 'danger' | 'ok' | 'info' }> = [
    { label: 'پروژهٔ فعال', value: r.totals.projects, icon: FolderKanban, tone: 'info' },
    { label: personal ? 'اقدام‌های من' : 'کل اقدام‌ها', value: r.totals.actions, icon: ListChecks, tone: 'accent' },
    { label: 'اقدام باز', value: r.totals.openActions, icon: Activity, tone: 'accent' },
    { label: 'اقدام معوق', value: r.totals.overdue, icon: TimerOff, tone: r.totals.overdue ? 'danger' : 'ok' },
  ];

  return (
    <>
      <PageHeader
        icon={ChartColumn}
        title="گزارش‌ها"
        subtitle={personal ? 'گزارش کارهای من' : 'گزارش کل تیم'}
        actions={
          isAdmin ? (
            <Segmented<'all' | 'mine'> label="دامنهٔ گزارش" value={view} onChange={setView} options={[{ value: 'all', label: 'همهٔ تیم' }, { value: 'mine', label: 'کارهای من' }]} />
          ) : null
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="report-totals">
        {stats.map((s) => (
          <Stat key={s.label} icon={s.icon} label={s.label} value={toPersianDigits(s.value)} tone={s.tone} />
        ))}
      </div>

      <div className="flex flex-col gap-5">
        <Section title="اقدام‌ها به تفکیک مسئول و وضعیت" icon={UsersRound} count={toPersianDigits(r.actionsByMember.length)}>
          {r.actionsByMember.length === 0 ? (
            <EmptyState art="people" title="اقدامی ثبت نشده" />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-line" data-testid="report-by-member">
              <table className="w-full min-w-max text-sm">
                <thead>
                  <tr className="bg-surface-2 text-xs text-muted">
                    <th scope="col" className="px-3 py-2 text-start font-semibold">مسئول</th>
                    {(['open', 'in-progress', 'done', 'cancelled'] as const).map((s) => (
                      <th key={s} scope="col" className="px-3 py-2 text-start font-semibold">{ACTION_STATUS_LABELS[s]}</th>
                    ))}
                    <th scope="col" className="px-3 py-2 text-start font-semibold">معوق</th>
                    <th scope="col" className="px-3 py-2 text-start font-semibold">جمع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {r.actionsByMember.map((m) => (
                    <tr key={m.key || 'none'} className="hover:bg-accent-soft/40">
                      <td className="px-3 py-2 font-semibold">{m.name}</td>
                      <td className="px-3 py-2">{toPersianDigits(m.counts.open)}</td>
                      <td className="px-3 py-2">{toPersianDigits(m.counts['in-progress'])}</td>
                      <td className="px-3 py-2 text-ok">{toPersianDigits(m.counts.done)}</td>
                      <td className="px-3 py-2 text-muted">{toPersianDigits(m.counts.cancelled)}</td>
                      <td className="px-3 py-2">{m.overdue ? <Badge tone="danger">{toPersianDigits(m.overdue)}</Badge> : toPersianDigits(0)}</td>
                      <td className="px-3 py-2 font-bold">{toPersianDigits(m.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section title="اقدام‌های معوق" icon={TimerOff} count={toPersianDigits(r.overdue.length)}>
          {r.overdue.length === 0 ? (
            <EmptyState art="alerts" title="اقدام معوقی نیست" text="همهٔ اقدام‌های باز ددلاین آینده دارند یا ددلاین ندارند." />
          ) : (
            <ul className="flex flex-col divide-y divide-line" data-testid="report-overdue">
              {r.overdue.map((a) => (
                <li key={`${a.projectId}-${a.actionId}`}>
                  <Link href={projectHref(a.projectId, 'actions')} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 py-2.5 hover:text-accent">
                    <span className="truncate text-sm font-semibold">{a.title}</span>
                    <Badge tone="danger">{`${toPersianDigits(a.daysOverdue)} روز`}</Badge>
                    <span className="col-span-2 truncate text-xs text-muted">{a.projectName} · {a.assignee} · ددلاین {formatJalaliHuman(a.deadline)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <div className="grid gap-5 lg:grid-cols-3">
          <Section title="پروژه‌ها بر اساس مرحله" icon={Layers}>
            <Bars rows={r.byStage} testId="report-by-stage" />
          </Section>
          <Section title="پروژه‌ها بر اساس سلامت" icon={Activity}>
            <Bars rows={r.byHealth} testId="report-by-health" toneKey />
          </Section>
          <Section title="پروژه‌ها بر اساس بخش" icon={Building2}>
            <Bars rows={r.byDepartment} testId="report-by-department" />
          </Section>
        </div>

        <Section
          title="تاریخچهٔ پروژه‌ها"
          icon={History}
          count={toPersianDigits(history.length)}
          actions={
            <div className="w-56 max-w-full">
              <Combobox
                label="فیلتر پروژه"
                placeholder="همهٔ پروژه‌ها"
                clearable
                value={historyProject}
                onChange={setHistoryProject}
                options={workspace.projects.filter((p) => p.recordStatus === 'active').map((p) => ({ value: p.id, label: p.name }))}
              />
            </div>
          }
        >
          {history.length === 0 ? (
            <EmptyState art="calendar" title="رویدادی ثبت نشده" />
          ) : (
            <ol className="relative flex flex-col gap-3 border-s border-line ps-4" data-testid="report-history">
              {history.slice(0, 60).map((h) => (
                <li key={`${h.projectId}-${h.id}`} className="relative">
                  <span className="absolute -start-[21px] top-1.5 size-2.5 rounded-full bg-accent" aria-hidden />
                  <Link href={projectHref(h.projectId, 'history')} className="block hover:text-accent">
                    <span className="text-sm font-semibold">{h.title}</span>
                    <span className="block text-xs text-muted">
                      {h.projectName} · {h.at ? formatJalaliHuman(h.at.slice(0, 10)) : 'بدون تاریخ'}
                      {h.actor ? ` · ${memberName(h.actor)}` : ''}
                    </span>
                    {h.description ? <span className="mt-0.5 block text-xs text-muted">{h.description}</span> : null}
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </div>
    </>
  );
}
