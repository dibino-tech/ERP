'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Activity, Building2, ChartColumn, FilterX, FolderKanban, Layers, ListChecks, TimerOff, UsersRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { identityKeys, refersTo } from '../../../src/access';
import { formatJalaliHuman, toPersianDigits } from '../../../src/jalali';
import { stageLabel } from '../../../src/labels';
import { ACTION_BUCKET_LABELS, ACTION_BUCKETS, buildReports } from '../../../src/reports';
import type { CountRow } from '../../../src/reports';
import { Combobox } from '../../../src/ui/combobox';
import { EmptyState } from '../../../src/ui/empty-state';
import { JalaliInput } from '../../../src/ui/jalali-input';
import { Badge, Button, cx, Field, PageHeader, Section, Segmented, Stat } from '../../../src/ui/primitives';
import { useIsMobile } from '../../../src/ui/use-mobile';
import { projectComboboxOptions } from '../../../src/ui/project-options';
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
          <span className="whitespace-normal break-words">{r.label}</span>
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
  const { workspace, user, memberName, can } = useWorkspace();
  const isAdmin = can('hr.view_team') || can('projects.view_all');
  const [view, setView] = useState<'all' | 'mine'>('all');
  const [projectId, setProjectId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const personal = !isAdmin || view === 'mine';
  const rangeInvalid = Boolean(from && to && from > to);
  const r = useMemo(() => {
    const keys = identityKeys(user, workspace.members);
    return buildReports(workspace, {
      isMine: personal ? (id) => refersTo(id, keys) : undefined,
      stageLabel,
      memberName,
      filters: { projectId: projectId || undefined, from: rangeInvalid ? undefined : from || undefined, to: rangeInvalid ? undefined : to || undefined },
    });
  }, [workspace, user, personal, memberName, projectId, from, to, rangeInvalid]);
  const isMobile = useIsMobile();
  const projectHref = (id: string, tab?: string) => `/projects/${encodeURIComponent(id)}${tab ? `?tab=${tab}` : ''}`;
  const hasFilters = Boolean(projectId || from || to);
  const b = r.bucketTotals;

  const stats: Array<{ label: string; value: number; icon: LucideIcon; tone: 'accent' | 'danger' | 'ok' | 'info'; hint?: string }> = [
    { label: projectId ? 'پروژهٔ انتخاب‌شده' : 'پروژهٔ فعال', value: r.totals.projects, icon: FolderKanban, tone: 'info' },
    { label: personal ? 'اقدام‌های من' : 'کل اقدام‌ها', value: r.totals.actions, icon: ListChecks, tone: 'accent', hint: `انجام‌شده ${toPersianDigits(b.done)} · لغوشده ${toPersianDigits(b.cancelled)}` },
    {
      label: 'اقدام باز (شامل معوق)',
      value: r.totals.openActions,
      icon: Activity,
      tone: 'accent',
      hint: `در موعد ${toPersianDigits(b.open)} · در حال انجام ${toPersianDigits(b['in-progress'])} · معوق ${toPersianDigits(b.overdue)}`,
    },
    { label: 'اقدام معوق', value: r.totals.overdue, icon: TimerOff, tone: r.totals.overdue ? 'danger' : 'ok', hint: 'باز یا در حال انجام با ددلاین گذشته' },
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
      <div className="card mb-5 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]" aria-label="فیلترهای گزارش" data-testid="report-filters">
        <Field label="پروژه" htmlFor="report-project">
          <Combobox
            id="report-project"
            label="فیلتر پروژه"
            placeholder="همهٔ پروژه‌ها"
            clearable
            value={projectId}
            onChange={setProjectId}
            options={projectComboboxOptions(workspace.projects, (p) => p.recordStatus === 'active')}
          />
        </Field>
        <Field label="از تاریخ" htmlFor="report-from">
          <JalaliInput id="report-from" label="از تاریخ" placeholder="از ابتدا" value={from} onChange={setFrom} invalid={rangeInvalid} />
        </Field>
        <Field label="تا تاریخ" htmlFor="report-to">
          <JalaliInput id="report-to" label="تا تاریخ" placeholder="تا امروز" value={to} onChange={setTo} invalid={rangeInvalid} />
        </Field>
        <Button className="self-end" icon={FilterX} disabled={!hasFilters} onClick={() => { setProjectId(''); setFrom(''); setTo(''); }}>
          حذف فیلترها
        </Button>
        {rangeInvalid || r.totals.undatedExcluded ? (
          <p className={cx('text-xs sm:col-span-2 lg:col-span-4', rangeInvalid ? 'font-semibold text-danger' : 'text-muted')} role={rangeInvalid ? 'alert' : undefined}>
            {rangeInvalid
              ? '«از تاریخ» بعد از «تا تاریخ» است؛ بازه اعمال نشد.'
              : `${toPersianDigits(r.totals.undatedExcluded)} اقدام بدون تاریخ ایجاد از بازهٔ زمانی کنار گذاشته شد.`}
          </p>
        ) : null}
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="report-totals">
        {stats.map((s) => (
          <Stat compact key={s.label} icon={s.icon} label={s.label} value={toPersianDigits(s.value)} tone={s.tone} hint={s.hint} />
        ))}
      </div>

      <div className="flex flex-col gap-5">
        <Section title="اقدام‌ها به تفکیک مسئول و وضعیت" icon={UsersRound} count={toPersianDigits(r.actionsByMember.length)}>
          {r.actionsByMember.length === 0 ? (
            <EmptyState art="people" title="اقدامی ثبت نشده" />
          ) : (
            <>
              {isMobile ? (
                <ul className="flex flex-col gap-2" data-testid="report-by-member">
                  {r.actionsByMember.map((m) => (
                    <li key={m.key || 'none'} className="rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="report-member-row">
                      <p className="mb-2 flex items-center justify-between font-semibold">
                        <span>{m.name}</span>
                        <span className="text-xs text-muted">{`جمع ${toPersianDigits(m.total)}`}</span>
                      </p>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                        {ACTION_BUCKETS.map((k) => (
                          <div key={k} className="flex items-center justify-between gap-2" data-bucket={k}>
                            <dt className="text-xs text-muted">{ACTION_BUCKET_LABELS[k]}</dt>
                            <dd className={cx('font-semibold', k === 'overdue' && m.counts.overdue ? 'text-danger' : k === 'done' ? 'text-ok' : '')}>{toPersianDigits(m.counts[k])}</dd>
                          </div>
                        ))}
                      </dl>
                    </li>
                  ))}
                  <li className="rounded-2xl border-2 border-line bg-surface-2/60 p-3 font-bold" data-testid="report-member-totals">
                    <p className="mb-2 flex items-center justify-between">
                      <span>جمع</span>
                      <span>{toPersianDigits(r.totals.actions)}</span>
                    </p>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm font-normal">
                      {ACTION_BUCKETS.map((k) => (
                        <div key={k} className="flex items-center justify-between gap-2" data-bucket={k}>
                          <dt className="text-xs text-muted">{ACTION_BUCKET_LABELS[k]}</dt>
                          <dd className="font-bold">{toPersianDigits(b[k])}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                </ul>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-line" data-testid="report-by-member">
                  <table className="w-full min-w-max text-sm">
                    <thead>
                      <tr className="bg-surface-2 text-xs text-muted">
                        <th scope="col" className="px-3 py-2 text-start font-semibold">مسئول</th>
                        {ACTION_BUCKETS.map((k) => (
                          <th key={k} scope="col" className="px-3 py-2 text-start font-semibold">{ACTION_BUCKET_LABELS[k]}</th>
                        ))}
                        <th scope="col" className="px-3 py-2 text-start font-semibold">جمع</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {r.actionsByMember.map((m) => (
                        <tr key={m.key || 'none'} className="hover:bg-accent-soft/40" data-testid="report-member-row">
                          <td className="px-3 py-2 font-semibold">{m.name}</td>
                          {ACTION_BUCKETS.map((k) => (
                            <td key={k} className={cx('px-3 py-2', k === 'done' && 'text-ok', k === 'cancelled' && 'text-muted')} data-bucket={k}>
                              {k === 'overdue' && m.counts.overdue ? <Badge tone="danger">{toPersianDigits(m.counts.overdue)}</Badge> : toPersianDigits(m.counts[k])}
                            </td>
                          ))}
                          <td className="px-3 py-2 font-bold">{toPersianDigits(m.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-line bg-surface-2/60 font-bold" data-testid="report-member-totals">
                        <th scope="row" className="px-3 py-2 text-start">جمع</th>
                        {ACTION_BUCKETS.map((k) => (
                          <td key={k} className="px-3 py-2" data-bucket={k}>{toPersianDigits(b[k])}</td>
                        ))}
                        <td className="px-3 py-2">{toPersianDigits(r.totals.actions)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
              <p className="mt-2 text-xs text-muted">
                ستون‌ها هم‌پوشانی ندارند: اقدام باز یا در حال انجامی که ددلاینش گذشته فقط در «معوق» شمرده می‌شود. «باز (در موعد)» + «در حال انجام» + «معوق» = کارت «اقدام باز».
              </p>
            </>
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
                    <span className="whitespace-normal break-words text-sm font-semibold">{a.title}</span>
                    <Badge tone="danger">{`${toPersianDigits(a.daysOverdue)} روز`}</Badge>
                    <span className="col-span-2 whitespace-normal break-words text-xs text-muted">{a.projectName} · {a.assignee} · ددلاین {formatJalaliHuman(a.deadline)}</span>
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

      </div>
    </>
  );
}
