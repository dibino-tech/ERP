'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BellRing,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarX,
  CircleAlert,
  ClipboardCheck,
  ExternalLink,
  FileWarning,
  FolderOpen,
  Flag,
  FilterX,
  Gauge,
  Hand,
  HeartPulse,
  LayoutDashboard,
  ListTodo,
  NotebookPen,
  Receipt,
  Signature,
  TimerOff,
  UserRoundX,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { identityKeys, refersTo } from '../../../src/access';
import { buildDashboard, HEALTH_LABELS } from '../../../src/dashboard';
import type { CapacityRow, DashboardFilters, ProjectHealth, ProjectRow } from '../../../src/dashboard';
import { formatJalaliHuman, toPersianDigits } from '../../../src/jalali';
import { ACTION_STATUS_LABELS, MANUAL_HEALTH_LABELS, PROJECT_KIND_LABELS, stageFilterOptions, stageLabel, toOptions } from '../../../src/labels';
import { Combobox } from '../../../src/ui/combobox';
import { EmptyState } from '../../../src/ui/empty-state';
import { Badge, Button, cx, PageHeader, Section, Segmented, Stat } from '../../../src/ui/primitives';
import type { Tone } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

const HEALTH_TONE: Record<ProjectHealth, Tone> = { critical: 'danger', 'at-risk': 'warn', healthy: 'ok', paused: 'neutral', done: 'info' };

const PULSE_TONE: Record<keyof typeof MANUAL_HEALTH_LABELS, Tone> = { green: 'ok', yellow: 'warn', red: 'danger' };
const CAPACITY_FLAG: Record<CapacityRow['flag'], { tone: Tone; label: string }> = {
  ok: { tone: 'ok', label: 'متعادل' },
  overloaded: { tone: 'danger', label: 'پربار' },
  'no-capacity': { tone: 'warn', label: 'ظرفیت ثبت نشده' },
  idle: { tone: 'neutral', label: 'بدون اقدام باز' },
};

/** نشان سلامت با منبع آن (دستی یا محاسبه‌شده). */
function HealthBadge({ p }: { p: ProjectRow }) {
  const manual = p.healthSource === 'manual';
  const title = manual
    ? `سلامت دستی؛ محاسبهٔ خودکار: ${HEALTH_LABELS[p.computedHealth]}${p.healthReasons.length ? ` (${p.healthReasons.join('، ')})` : ''}`
    : p.healthReasons.length
      ? `محاسبه‌شده: ${p.healthReasons.join('، ')}`
      : 'محاسبه‌شده';
  return (
    <span title={title} data-testid="health-badge" data-source={p.healthSource}>
      <Badge tone={HEALTH_TONE[p.health]} icon={manual ? Hand : Calculator}>
        {HEALTH_LABELS[p.health]}
        <span className="sr-only">{manual ? ' (دستی)' : ' (خودکار)'}</span>
      </Badge>
    </span>
  );
}

function meetingWhen(startsAt: string) {
  const date = formatJalaliHuman(startsAt.slice(0, 10));
  const time = startsAt.slice(11, 16);
  return time ? `${date}، ساعت ${toPersianDigits(time)}` : date;
}

function AlertGroup({ icon: Icon, title, tone, count, children, testId }: { icon: LucideIcon; title: string; tone: Tone; count: number; children: React.ReactNode; testId: string }) {
  if (!count) return null;
  return (
    <details open className="group rounded-2xl border border-line bg-surface-2/50" data-testid={testId}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-bold">
        <Icon className={cx('size-4', tone === 'danger' ? 'text-danger' : tone === 'warn' ? 'text-warn' : 'text-info')} aria-hidden />
        <span className="flex-1">{title}</span>
        <Badge tone={tone}>{toPersianDigits(count)}</Badge>
      </summary>
      <ul className="flex flex-col divide-y divide-line border-t border-line">{children}</ul>
    </details>
  );
}

function AlertItem({ href, title, meta, danger }: { href: string; title: string; meta: string; danger?: boolean }) {
  return (
    <li>
      <Link href={href} className="flex flex-col gap-0.5 px-3 py-2 hover:bg-accent-soft">
        <span className={cx('text-sm font-semibold', danger && 'text-danger')}>{title}</span>
        <span className="text-xs text-muted">{meta}</span>
      </Link>
    </li>
  );
}

export default function DashboardPage() {
  const { workspace, user, isAdmin, access, memberName } = useWorkspace();
  const [view, setView] = useState<'all' | 'mine'>('all');
  const [filters, setFilters] = useState<DashboardFilters>({});
  const personal = !isAdmin || view === 'mine';

  const d = useMemo(() => {
    const keys = identityKeys(user, workspace.members);
    return buildDashboard(workspace, {
      isMine: personal ? (id) => refersTo(id, keys) : undefined,
      partialProjectIds: access.partialProjectIds,
      filters,
    });
  }, [workspace, user, personal, access.partialProjectIds, filters]);

  const setFilter = (k: keyof DashboardFilters) => (v: string) => setFilters((f) => ({ ...f, [k]: v || undefined }));
  const hasFilters = Object.values(filters).some(Boolean);
  const projectHref = (id: string, tab?: string) => `/projects/${encodeURIComponent(id)}${tab ? `?tab=${tab}` : ''}`;

  const kpis: Array<{ key: string; label: string; value: number | string; icon: LucideIcon; tone: Tone }> = [
    { key: 'openActions', label: 'اقدام‌های باز', value: d.kpis.openActions, icon: ListTodo, tone: 'accent' },
    { key: 'overdueActions', label: 'اقدام‌های معوق', value: d.kpis.overdueActions, icon: TimerOff, tone: d.kpis.overdueActions ? 'danger' : 'ok' },
    { key: 'upcomingMeetings', label: 'جلسه‌های پیش رو', value: d.kpis.upcomingMeetings, icon: CalendarClock, tone: 'info' },
    { key: 'awaitingMeetings', label: 'جلسهٔ در انتظار وضعیت', value: d.kpis.awaitingMeetings, icon: CalendarX, tone: d.kpis.awaitingMeetings ? 'warn' : 'ok' },
    { key: 'overdueMilestones', label: 'مایلستون معوق', value: d.kpis.overdueMilestones, icon: Flag, tone: d.kpis.overdueMilestones ? 'danger' : 'ok' },
    { key: 'unapprovedPrds', label: 'PRD تأییدنشده', value: d.kpis.unapprovedPrds, icon: FileWarning, tone: d.kpis.unapprovedPrds ? 'warn' : 'ok' },
    { key: 'unsignedAgreements', label: 'قرارداد امضانشده', value: d.kpis.unsignedAgreements, icon: Signature, tone: d.kpis.unsignedAgreements ? 'warn' : 'ok' },
  ];

  const alertCount =
    d.alerts.openActions.filter((a) => a.overdue).length +
    d.alerts.incompleteActions.length +
    d.alerts.awaitingMeetings.length +
    d.alerts.heldWithoutOutcome.length +
    d.alerts.milestonesDue.length +
    d.alerts.projectsWithoutPrd.length;

  return (
    <>
      <PageHeader
        icon={LayoutDashboard}
        title="داشبورد"
        subtitle={personal ? `نمای شخصی ${memberName(access.member?.id ?? '') || user.displayName}` : 'نمای کل تیم'}
        actions={
          isAdmin ? (
            <Segmented<'all' | 'mine'>
              label="دامنهٔ داشبورد"
              value={view}
              onChange={setView}
              options={[
                { value: 'all', label: 'همهٔ تیم' },
                { value: 'mine', label: 'کارهای من' },
              ]}
            />
          ) : null
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-8" data-testid="dashboard-kpis">
        <div className="card col-span-2 flex flex-col justify-between gap-2 bg-accent-soft p-4 md:col-span-1">
          <span className="flex items-center gap-2 text-sm font-semibold text-accent">
            <CalendarDays className="size-4" aria-hidden />
            امروز
          </span>
          <span className="text-lg font-extrabold leading-tight" data-testid="today-jalali">{d.todayLabel}</span>
        </div>
        {kpis.map((k) => (
          <div key={k.key} data-testid={`kpi-${k.key}`}>
            <Stat icon={k.icon} label={k.label} value={toPersianDigits(k.value)} tone={k.tone} />
          </div>
        ))}
      </div>

      <div className="card mb-5 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-[repeat(6,minmax(0,1fr))_auto]" aria-label="فیلترهای داشبورد">
        <Combobox label="مشتری" placeholder="همهٔ مشتریان" clearable value={filters.customerId ?? ''} onChange={setFilter('customerId')} options={d.facets.customers} />
        <Combobox label="بخش" placeholder="همهٔ بخش‌ها" clearable value={filters.department ?? ''} onChange={setFilter('department')} options={d.facets.departments.map((x) => ({ value: x, label: x }))} />
        <Combobox label="مرحله" placeholder="همهٔ مرحله‌ها" clearable value={filters.stage ?? ''} onChange={setFilter('stage')} options={stageFilterOptions()} />
        <Combobox label="مالک یا مدیر فنی" placeholder="همهٔ افراد" clearable value={filters.owner ?? ''} onChange={setFilter('owner')} options={d.facets.owners.map((x) => ({ value: x, label: memberName(x) }))} />
        <Combobox label="سلامت" placeholder="همهٔ وضعیت‌ها" clearable value={filters.health ?? ''} onChange={setFilter('health')} options={toOptions(HEALTH_LABELS)} />
        <Combobox
          label="نوع پروژه"
          placeholder="همهٔ انواع"
          clearable
          value={filters.kind ?? ''}
          onChange={setFilter('kind')}
          options={[
            { value: 'development', label: `${PROJECT_KIND_LABELS.development} (DB)` },
            { value: 'support', label: `${PROJECT_KIND_LABELS.support} (CTR)` },
            { value: 'none', label: 'بدون پیشوند نوع' },
          ]}
        />
        <Button icon={FilterX} disabled={!hasFilters} onClick={() => setFilters({})}>
          حذف فیلترها
        </Button>
      </div>

      <Section title="پروژه‌ها به ترتیب اولویت" icon={ClipboardCheck} count={toPersianDigits(d.projects.length)} className="mb-5">
        {d.projects.length === 0 ? (
          <EmptyState art="projects" title="پروژه‌ای در این نما نیست" text={hasFilters ? 'فیلترها را تغییر دهید.' : 'پروژه‌ای که مالک یا مدیر فنی آن باشید یا اقدامی در آن داشته باشید اینجا می‌آید.'} />
        ) : (
          <>
            <div className="relative hidden overflow-x-auto rounded-2xl border border-line md:block" data-testid="dashboard-projects">
              <table className="w-full min-w-max text-[13px]">
                <thead>
                  <tr className="bg-surface-2 text-xs text-muted">
                    {['کد', 'پروژه', 'مشتری', 'بخش', 'مالک', 'مرحله', 'فاز / مایلستون جاری', 'ددلاین بعدی', 'امتیاز', 'سلامت', 'لینک‌ها'].map((h) => (
                      <th key={h} scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.projects.map((p) => (
                    <tr key={p.id} className="hover:bg-accent-soft/50" data-testid="dashboard-project-row">
                      <td className="px-2 py-2.5 text-xs text-muted" dir="ltr">{p.code}</td>
                      <td className="px-2 py-2.5 font-semibold">
                        <Link href={projectHref(p.id)} className="hover:text-accent">{p.name}</Link>
                        {p.partial ? <span className="ms-2"><Badge tone="info">فقط اقدام‌های من</Badge></span> : null}
                      </td>
                      <td className="px-2 py-2.5">{p.customer || '—'}</td>
                      <td className="px-2 py-2.5">{p.department || '—'}</td>
                      <td className="px-2 py-2.5">{p.owner ? memberName(p.owner) : '—'}</td>
                      <td className="px-2 py-2.5">
                        {stageLabel(p.stage)}
                        {p.orderStatus ? <span className="mt-0.5 flex items-center gap-1 text-xs text-info"><Receipt className="size-3" aria-hidden />{p.orderStatus}</span> : null}
                      </td>
                      <td className="max-w-40 truncate px-2 py-2.5">{p.currentMilestone || '—'}</td>
                      <td className="px-2 py-2.5">{p.nextDeadline ? formatJalaliHuman(p.nextDeadline) : '—'}</td>
                      <td className="px-2 py-2.5 font-bold text-accent">{p.score === null ? '—' : toPersianDigits(p.score)}</td>
                      <td className="px-2 py-2.5">
                        <HealthBadge p={p} />
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-1">
                          <Link href={projectHref(p.id)} aria-label={`صفحهٔ ${p.name}`} title="صفحهٔ پروژه" className="grid size-7 place-items-center rounded-lg text-accent hover:bg-accent-soft">
                            <FolderOpen className="size-4" aria-hidden />
                          </Link>
                          {p.driveUrl ? (
                            <a href={p.driveUrl} target="_blank" rel="noreferrer" aria-label={`پوشهٔ درایو ${p.name}`} title="پوشهٔ درایو" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent">
                              <ExternalLink className="size-4" aria-hidden />
                            </a>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col gap-2 md:hidden" data-testid="dashboard-projects-mobile">
              {d.projects.map((p) => (
                <li key={p.id}>
                  <Link href={projectHref(p.id)} className="flex flex-col gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">{p.name}</span>
                      <HealthBadge p={p} />
                    </span>
                    <span className="text-xs text-muted">
                      {p.customer || 'بدون مشتری'} · {stageLabel(p.stage)}{p.orderStatus ? ` · سفارش: ${p.orderStatus}` : ''} · امتیاز {p.score === null ? '—' : toPersianDigits(p.score)}
                    </span>
                    <span className="text-xs text-muted">
                      ددلاین بعدی: {p.nextDeadline ? formatJalaliHuman(p.nextDeadline) : '—'}
                      {p.currentMilestone ? ` · ${p.currentMilestone}` : ''}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <p className="-mt-3 mb-5 flex flex-wrap items-center gap-3 px-1 text-xs text-muted">
        <span className="flex items-center gap-1"><Hand className="size-3.5" aria-hidden />سلامت دستی (از صفحهٔ پروژه)</span>
        <span className="flex items-center gap-1"><Calculator className="size-3.5" aria-hidden />سلامت محاسبه‌شده از ددلاین‌ها، مایلستون‌ها و اقدام‌ها</span>
      </p>

      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <Section title={personal ? 'ظرفیت من' : 'ظرفیت تیم در برابر اقدام‌های باز'} icon={Gauge} count={toPersianDigits(d.capacity.length)}>
          {d.capacity.length === 0 ? (
            <EmptyState art="people" title="عضوی برای نمایش نیست" text={isAdmin ? 'اعضا و ظرفیت هفتگی را در صفحهٔ «اعضا» ثبت کنید.' : 'حساب شما به عضوی از تیم وصل نیست.'} />
          ) : (
            <ul className="flex flex-col gap-3" data-testid="dashboard-capacity">
              {d.capacity.map((c) => {
                const flag = CAPACITY_FLAG[c.flag];
                // طول نوار = بار نسبی (اقدام باز به ازای ظرفیت)؛ بدون ظرفیت، تعداد اقدام باز نسبت به بیشترین.
                const maxLoad = Math.max(0.1, ...d.capacity.map((x) => x.loadPer10h ?? 0));
                const maxOpen = Math.max(1, ...d.capacity.map((x) => x.openActions));
                const width = c.loadPer10h !== null ? (c.loadPer10h / maxLoad) * 100 : (c.openActions / maxOpen) * 100;
                return (
                  <li key={c.memberId} className="flex flex-col gap-1.5" data-testid="capacity-row">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate font-semibold">
                        {c.name}
                        {c.title ? <span className="ms-1 text-xs font-normal text-muted">{c.title}</span> : null}
                      </span>
                      <Badge tone={flag.tone}>{flag.label}</Badge>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                      <div className={cx('h-full rounded-full', c.flag === 'overloaded' ? 'bg-danger' : c.flag === 'no-capacity' ? 'bg-warn' : 'bg-accent')} style={{ width: `${width}%` }} />
                    </div>
                    <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                      <span>ظرفیت: {c.capacityHours === null ? 'ثبت نشده' : `${toPersianDigits(c.capacityHours)} ساعت/هفته`}</span>
                      <span>اقدام باز: {toPersianDigits(c.openActions)}</span>
                      <span>ددلاین این هفته: {toPersianDigits(c.dueThisWeek)}</span>
                      {c.overdueActions ? <span className="font-semibold text-danger">معوق: {toPersianDigits(c.overdueActions)}</span> : null}
                      {c.loadPer10h !== null ? <span>{toPersianDigits(c.loadPer10h)} اقدام به ازای هر ۱۰ ساعت</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title="آخرین پالس هفتگی پروژه‌ها" icon={HeartPulse} count={`${toPersianDigits(d.pulses.filter((x) => x.current).length)} از ${toPersianDigits(d.pulses.length)} این هفته`}>
          {d.pulses.length === 0 ? (
            <EmptyState art="dashboard" title="پروژه‌ای برای پالس نیست" />
          ) : (
            <ul className="flex max-h-[420px] flex-col divide-y divide-line overflow-y-auto" data-testid="dashboard-pulses">
              {d.pulses.map((x) => (
                <li key={x.projectId}>
                  <Link href={projectHref(x.projectId)} className="flex flex-col gap-0.5 py-2.5 hover:text-accent">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{x.projectName}</span>
                      {x.pulse ? (
                        <Badge tone={PULSE_TONE[x.pulse.health]}>{MANUAL_HEALTH_LABELS[x.pulse.health]}</Badge>
                      ) : (
                        <Badge tone="neutral">بدون پالس</Badge>
                      )}
                    </span>
                    <span className="truncate text-xs text-muted">
                      {x.pulse
                        ? `هفتهٔ ${formatJalaliHuman(x.pulse.weekStart)}${x.current ? '' : ' (قدیمی)'} · ${x.pulse.author ? memberName(x.pulse.author) : '—'}${x.pulse.note ? ` · ${x.pulse.note}` : ''}`
                        : 'هنوز پالسی ثبت نشده؛ از صفحهٔ پروژه ثبت کنید.'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
        <Section title="هشدارها" icon={BellRing} count={toPersianDigits(alertCount)}>
          {alertCount === 0 && d.alerts.upcomingMeetings.length === 0 ? (
            <EmptyState art="alerts" title="هشداری نیست" text="همه‌چیز طبق برنامه است." />
          ) : (
            <div className="flex flex-col gap-2" data-testid="dashboard-alerts">
              <AlertGroup testId="alert-open-actions" icon={TimerOff} title="اقدام‌های باز (معوق‌ها اول)" tone={d.kpis.overdueActions ? 'danger' : 'info'} count={d.alerts.openActions.length}>
                {d.alerts.openActions.slice(0, 12).map((a) => (
                  <AlertItem key={`${a.projectId}-${a.id}`} href={projectHref(a.projectId, 'actions')} title={a.title} danger={a.overdue} meta={`${a.projectName} · ${a.assigneeId ? memberName(a.assigneeId) : 'بدون مسئول'} · ددلاین ${a.deadline ? formatJalaliHuman(a.deadline) : 'ندارد'}`} />
                ))}
              </AlertGroup>
              <AlertGroup testId="alert-incomplete-actions" icon={UserRoundX} title="اقدام بدون مسئول یا ددلاین" tone="warn" count={d.alerts.incompleteActions.length}>
                {d.alerts.incompleteActions.map((a) => (
                  <AlertItem key={`${a.projectId}-${a.id}`} href={projectHref(a.projectId, 'actions')} title={a.title} meta={`${a.projectName} · ${!a.assigneeId ? 'بدون مسئول' : ''}${!a.assigneeId && !a.deadline ? ' و ' : ''}${!a.deadline ? 'بدون ددلاین' : ''}`} />
                ))}
              </AlertGroup>
              <AlertGroup testId="alert-awaiting-meetings" icon={CalendarX} title="جلسه‌های در انتظار تعیین وضعیت" tone="warn" count={d.alerts.awaitingMeetings.length}>
                {d.alerts.awaitingMeetings.map((m) => (
                  <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'meetings')} title={m.title} meta={`${m.projectName} · ${meetingWhen(m.startsAt)}`} />
                ))}
              </AlertGroup>
              <AlertGroup testId="alert-upcoming-meetings" icon={CalendarCheck} title="جلسه‌های پیش رو" tone="info" count={d.alerts.upcomingMeetings.length}>
                {d.alerts.upcomingMeetings.map((m) => (
                  <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'meetings')} title={m.title} meta={`${m.projectName} · ${meetingWhen(m.startsAt)}`} />
                ))}
              </AlertGroup>
              <AlertGroup testId="alert-held-no-outcome" icon={NotebookPen} title="جلسهٔ برگزارشده بدون نتیجه یا صورت‌جلسه" tone="warn" count={d.alerts.heldWithoutOutcome.length}>
                {d.alerts.heldWithoutOutcome.map((m) => (
                  <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'meetings')} title={m.title} meta={`${m.projectName} · ${!m.outcome.trim() ? 'بدون نتیجه' : 'بدون صورت‌جلسه'}`} />
                ))}
              </AlertGroup>
              <AlertGroup testId="alert-milestones" icon={Flag} title="مایلستون‌های معوق یا ۱۴ روز آینده" tone={d.kpis.overdueMilestones ? 'danger' : 'warn'} count={d.alerts.milestonesDue.length}>
                {d.alerts.milestonesDue.map((m) => (
                  <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'milestones')} title={m.title} danger={m.overdue} meta={`${m.projectName} · ${formatJalaliHuman(m.due)}${m.overdue ? ' · معوق' : ''}`} />
                ))}
              </AlertGroup>
              <AlertGroup testId="alert-no-prd" icon={CircleAlert} title="پروژه‌های بدون PRD تأییدشده" tone="warn" count={d.alerts.projectsWithoutPrd.length}>
                {d.alerts.projectsWithoutPrd.map((p) => (
                  <AlertItem key={p.id} href={projectHref(p.id)} title={p.name} meta={`${p.customer || 'بدون مشتری'} · ${stageLabel(p.stage)}`} />
                ))}
              </AlertGroup>
            </div>
          )}
        </Section>

        <Section title="اقدام‌های اخیر" icon={ListTodo} count={toPersianDigits(d.recentActions.length)}>
          {d.recentActions.length === 0 ? (
            <EmptyState art="dashboard" title="اقدامی ثبت نشده" />
          ) : (
            <ul className="flex flex-col divide-y divide-line" data-testid="recent-actions">
              {d.recentActions.map((a) => (
                <li key={`${a.projectId}-${a.id}`}>
                  <Link href={projectHref(a.projectId, 'actions')} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 py-2.5 hover:text-accent">
                    <span className="truncate text-sm font-semibold">{a.title}</span>
                    <Badge tone={a.overdue ? 'danger' : a.status === 'done' ? 'ok' : a.status === 'cancelled' ? 'neutral' : 'accent'}>
                      {a.overdue ? 'معوق' : ACTION_STATUS_LABELS[a.status]}
                    </Badge>
                    <span className="col-span-2 truncate text-xs text-muted">
                      {a.projectName}
                      {a.origin ? ` · منشأ: ${a.origin}` : ''} · {a.assigneeId ? memberName(a.assigneeId) : 'بدون مسئول'} · ایجاد {formatJalaliHuman(a.createdAt)} · ددلاین {a.deadline ? formatJalaliHuman(a.deadline) : '—'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
