'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BellRing,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  ClipboardCheck,
  ExternalLink,
  FileQuestion,
  FileWarning,
  FilterX,
  Flag,
  FolderOpen,
  Gauge,
  Hand,
  HeartPulse,
  LayoutDashboard,
  ListTodo,
  Receipt,
  Signature,
  TimerOff,
  TriangleAlert,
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

function AlertGroup({ icon: Icon, title, tone, count, children, testId, open = false }: { icon: LucideIcon; title: string; tone: Tone; count: number; children: React.ReactNode; testId: string; open?: boolean }) {
  if (!count) return null;
  return (
    <details open={open} className="group rounded-2xl border border-line bg-surface-2/50" data-testid={testId}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-bold">
        <Icon className={cx('size-4 shrink-0', tone === 'danger' ? 'text-danger' : tone === 'warn' ? 'text-warn' : 'text-info')} aria-hidden />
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
  const k = d.kpis;
  const ag = k.agreements;

  const kpis: Array<{ key: string; label: string; value: number; icon: LucideIcon; tone: Tone; hint?: string }> = [
    { key: 'openActions', label: 'اقدام‌های باز', value: k.openActions, icon: ListTodo, tone: 'accent', hint: k.overdueActions ? `شامل ${toPersianDigits(k.overdueActions)} معوق` : 'همه در موعد' },
    { key: 'overdueActions', label: 'اقدام‌های معوق', value: k.overdueActions, icon: TimerOff, tone: k.overdueActions ? 'danger' : 'ok', hint: 'باز با ددلاین گذشته' },
    { key: 'attentionProjects', label: 'پروژهٔ نیازمند توجه', value: k.attentionProjects, icon: TriangleAlert, tone: k.attentionProjects ? 'warn' : 'ok', hint: 'در خطر، معوق یا ددلاین گذشته' },
    { key: 'overdueMilestones', label: 'مایلستون معوق', value: k.overdueMilestones, icon: Flag, tone: k.overdueMilestones ? 'danger' : 'ok' },
    {
      key: 'meetingsWithoutOutcome',
      label: 'جلسهٔ گذشته بدون نتیجه',
      value: k.meetingsWithoutOutcome,
      icon: CalendarX,
      tone: k.meetingsWithoutOutcome ? 'warn' : 'ok',
      hint: `بدون وضعیت ${toPersianDigits(d.alerts.awaitingMeetings.length)} · بدون نتیجه/صورت‌جلسه ${toPersianDigits(d.alerts.heldWithoutOutcome.length)}`,
    },
    { key: 'upcomingMeetings', label: 'جلسه‌های پیش رو', value: k.upcomingMeetings, icon: CalendarClock, tone: 'info' },
    { key: 'prd', label: 'PRD ناقص', value: k.prdMissing + k.prdUnapproved, icon: FileWarning, tone: k.prdMissing + k.prdUnapproved ? 'warn' : 'ok', hint: `بدون PRD\u200F ${toPersianDigits(k.prdMissing)} · تأییدنشده ${toPersianDigits(k.prdUnapproved)}` },
    { key: 'agreements', label: 'بدون قرارداد', value: ag.none, icon: Signature, tone: ag.none ? 'warn' : 'ok', hint: `امضاشده ${toPersianDigits(ag.signed)} · ثبت‌شده/نامشخص ${toPersianDigits(ag.registered)}${ag.sent ? ` · ارسال‌شده ${toPersianDigits(ag.sent)}` : ''}` },
  ];

  const alertCount =
    d.alerts.incompleteActions.length +
    d.alerts.awaitingMeetings.length +
    d.alerts.heldWithoutOutcome.length +
    d.alerts.milestonesDue.length +
    d.alerts.projectsMissingPrd.length +
    d.alerts.projectsUnapprovedPrd.length +
    d.alerts.projectsWithoutAgreement.length;

  const withPulse = d.pulses.filter((x) => x.pulse);
  const withoutPulse = d.pulses.filter((x) => !x.pulse);
  const anyCapacity = d.capacity.some((c) => c.capacityHours !== null);
  const maxLoad = Math.max(0.1, ...d.capacity.map((x) => x.loadPer10h ?? 0));
  const maxOpen = Math.max(1, ...d.capacity.map((x) => x.openActions));

  return (
    <>
      <PageHeader
        icon={LayoutDashboard}
        title="داشبورد"
        subtitle={
          <>
            <span data-testid="today-jalali">{d.todayLabel}</span>
            {' · '}
            {personal ? `نمای شخصی ${memberName(access.member?.id ?? '') || user.displayName}` : 'نمای کل تیم'}
          </>
        }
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

      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 2xl:grid-cols-8" data-testid="dashboard-kpis">
        {kpis.map((x) => (
          <div key={x.key} data-testid={`kpi-${x.key}`}>
            <Stat compact icon={x.icon} label={x.label} value={toPersianDigits(x.value)} tone={x.tone} hint={x.hint} />
          </div>
        ))}
      </div>

      <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-[repeat(7,minmax(0,1fr))_auto]" aria-label="فیلترهای داشبورد">
        <Combobox label="مشتری" placeholder="همهٔ مشتریان" clearable value={filters.customerId ?? ''} onChange={setFilter('customerId')} options={d.facets.customers} />
        <Combobox label="بخش" placeholder="همهٔ بخش‌ها" clearable value={filters.department ?? ''} onChange={setFilter('department')} options={d.facets.departments.map((x) => ({ value: x, label: x }))} />
        <Combobox label="مرحله" placeholder="همهٔ مرحله‌ها" clearable value={filters.stage ?? ''} onChange={setFilter('stage')} options={stageFilterOptions()} />
        <Combobox label="مالک" placeholder="همهٔ مالک‌ها" clearable value={filters.owner ?? ''} onChange={setFilter('owner')} options={d.facets.owners.map((x) => ({ value: x, label: memberName(x) }))} />
        <Combobox label="مدیر فنی" placeholder="همهٔ مدیران فنی" clearable value={filters.technicalManager ?? ''} onChange={setFilter('technicalManager')} options={d.facets.technicalManagers.map((x) => ({ value: x, label: memberName(x) }))} />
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

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
          <Section title="اقدام‌های معوق" icon={TimerOff} count={toPersianDigits(d.alerts.overdueActions.length)}>
            {d.alerts.overdueActions.length === 0 ? (
              <p className="text-sm text-muted">اقدام معوقی نیست؛ همهٔ اقدام‌های باز در موعدند یا ددلاین ندارند.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line" data-testid="dashboard-overdue">
                {d.alerts.overdueActions.map((a) => (
                  <li key={`${a.projectId}-${a.id}`}>
                    <Link href={projectHref(a.projectId, 'actions')} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-2 hover:text-accent" data-testid="overdue-row">
                      <span className="truncate text-sm font-semibold">{a.title}</span>
                      <Badge tone="danger">{`${toPersianDigits(a.daysOverdue)} روز تأخیر`}</Badge>
                      <span className="col-span-2 truncate text-xs text-muted">
                        {a.projectName} · {a.assigneeId ? memberName(a.assigneeId) : 'بدون مسئول'} · ددلاین {formatJalaliHuman(a.deadline)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="هشدارها" icon={BellRing} count={toPersianDigits(alertCount)}>
            {alertCount === 0 && d.alerts.upcomingMeetings.length === 0 ? (
              <p className="text-sm text-muted">هشداری نیست.</p>
            ) : (
              <div className="flex flex-col gap-2" data-testid="dashboard-alerts">
                <AlertGroup testId="alert-milestones" icon={Flag} title="مایلستون معوق یا ۱۴ روز آینده" tone={k.overdueMilestones ? 'danger' : 'warn'} count={d.alerts.milestonesDue.length} open>
                  {d.alerts.milestonesDue.map((m) => (
                    <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'milestones')} title={m.title} danger={m.overdue} meta={`${m.projectName} · ${formatJalaliHuman(m.due)}${m.overdue ? ' · معوق' : ''}`} />
                  ))}
                </AlertGroup>
                <AlertGroup testId="alert-awaiting-meetings" icon={CalendarX} title="جلسهٔ گذشته بدون ثبت وضعیت" tone="warn" count={d.alerts.awaitingMeetings.length} open>
                  {d.alerts.awaitingMeetings.map((m) => (
                    <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'meetings')} title={m.title} meta={`${m.projectName} · ${meetingWhen(m.startsAt)}`} />
                  ))}
                </AlertGroup>
                <AlertGroup testId="alert-held-no-outcome" icon={CalendarX} title="جلسهٔ برگزارشده بدون نتیجه یا صورت‌جلسه" tone="warn" count={d.alerts.heldWithoutOutcome.length} open>
                  {d.alerts.heldWithoutOutcome.map((m) => (
                    <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'meetings')} title={m.title} meta={`${m.projectName} · ${!m.outcome.trim() ? 'بدون نتیجه' : 'بدون صورت‌جلسه'}`} />
                  ))}
                </AlertGroup>
                <AlertGroup testId="alert-incomplete-actions" icon={UserRoundX} title="اقدام بدون مسئول یا ددلاین" tone="warn" count={d.alerts.incompleteActions.length}>
                  {d.alerts.incompleteActions.map((a) => (
                    <AlertItem key={`${a.projectId}-${a.id}`} href={projectHref(a.projectId, 'actions')} title={a.title} meta={`${a.projectName} · ${[!a.assigneeId ? 'بدون مسئول' : '', !a.deadline ? 'بدون ددلاین' : ''].filter(Boolean).join(' و ')}`} />
                  ))}
                </AlertGroup>
                <AlertGroup testId="alert-no-prd" icon={FileQuestion} title="بدون PRD (لینک ثبت نشده)" tone="warn" count={d.alerts.projectsMissingPrd.length}>
                  {d.alerts.projectsMissingPrd.map((p) => (
                    <AlertItem key={p.id} href={projectHref(p.id)} title={p.name} meta={`${p.customer || 'بدون مشتری'} · ${stageLabel(p.stage)}`} />
                  ))}
                </AlertGroup>
                <AlertGroup testId="alert-unapproved-prd" icon={FileWarning} title="PRD تأییدنشده (لینک دارد)" tone="info" count={d.alerts.projectsUnapprovedPrd.length}>
                  {d.alerts.projectsUnapprovedPrd.map((p) => (
                    <AlertItem key={p.id} href={projectHref(p.id)} title={p.name} meta={`${p.customer || 'بدون مشتری'} · ${stageLabel(p.stage)}`} />
                  ))}
                </AlertGroup>
                <AlertGroup testId="alert-no-agreement" icon={Signature} title="بدون قرارداد" tone="warn" count={d.alerts.projectsWithoutAgreement.length}>
                  {d.alerts.projectsWithoutAgreement.map((p) => (
                    <AlertItem key={p.id} href={projectHref(p.id)} title={p.name} meta={`${p.customer || 'بدون مشتری'} · ${stageLabel(p.stage)}`} />
                  ))}
                </AlertGroup>
                <AlertGroup testId="alert-upcoming-meetings" icon={CalendarCheck} title="جلسه‌های پیش رو" tone="info" count={d.alerts.upcomingMeetings.length}>
                  {d.alerts.upcomingMeetings.map((m) => (
                    <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'meetings')} title={m.title} meta={`${m.projectName} · ${meetingWhen(m.startsAt)}`} />
                  ))}
                </AlertGroup>
              </div>
            )}
          </Section>

      </div>

      <div className="mb-4">
          <Section title="پروژه‌ها به ترتیب اولویت" icon={ClipboardCheck} count={toPersianDigits(d.projects.length)}>
            {d.projects.length === 0 ? (
              <EmptyState art="projects" title="پروژه‌ای در این نما نیست" text={hasFilters ? 'فیلترها را تغییر دهید.' : 'پروژه‌ای که مالک یا مدیر فنی آن باشید یا اقدامی در آن داشته باشید اینجا می‌آید.'} />
            ) : (
              <>
                <div className="relative hidden overflow-x-auto rounded-2xl border border-line md:block" data-testid="dashboard-projects">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="bg-surface-2 text-xs text-muted">
                        {['پروژه', 'مالک', 'مرحله / سفارش', 'اقدام باز', 'موعد بعدی', 'امتیاز', 'سلامت', ''].map((h, i) => (
                          <th key={i} scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold">{h || <span className="sr-only">لینک‌ها</span>}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {d.projects.map((p) => (
                        <tr key={p.id} className="hover:bg-accent-soft/50" data-testid="dashboard-project-row">
                          <td className="max-w-64 px-2 py-2">
                            <Link href={projectHref(p.id)} className="block truncate font-semibold hover:text-accent">{p.name}</Link>
                            <span className="block truncate text-xs text-muted">
                              <span dir="ltr">{p.code}</span> · {p.customer || 'بدون مشتری'}
                            </span>
                            {p.partial ? <Badge tone="info">فقط اقدام‌های من</Badge> : null}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2">{p.owner ? memberName(p.owner) : '—'}</td>
                          <td className="px-2 py-2">
                            <span className="whitespace-nowrap">{stageLabel(p.stage)}</span>
                            {p.orderStatus ? <span className="mt-0.5 flex items-center gap-1 whitespace-nowrap text-xs text-info"><Receipt className="size-3" aria-hidden />{p.orderStatus}</span> : null}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2">
                            {toPersianDigits(p.openActions)}
                            {p.overdueActions ? <span className="ms-1 text-xs font-semibold text-danger">({toPersianDigits(p.overdueActions)} معوق)</span> : null}
                          </td>
                          <td className="px-2 py-2">
                            {p.next ? (
                              <>
                                <span className={cx('block whitespace-nowrap', p.next.overdue && 'font-semibold text-danger')}>{p.next.date ? formatJalaliHuman(p.next.date) : 'بدون تاریخ'}</span>
                                <span className="block max-w-36 truncate text-xs text-muted">{p.next.title}</span>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-2 py-2 font-bold text-accent">{p.score === null ? '—' : toPersianDigits(p.score)}</td>
                          <td className="px-2 py-2">
                            <HealthBadge p={p} />
                          </td>
                          <td className="px-2 py-2">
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
                      <Link href={projectHref(p.id)} className="flex flex-col gap-1 rounded-2xl border border-line bg-surface-2/50 p-3">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold">{p.name}</span>
                          <HealthBadge p={p} />
                        </span>
                        <span className="text-xs text-muted">
                          {stageLabel(p.stage)}{p.orderStatus ? ` · سفارش: ${p.orderStatus}` : ''} · امتیاز {p.score === null ? '—' : toPersianDigits(p.score)}
                        </span>
                        <span className="text-xs text-muted">
                          اقدام باز {toPersianDigits(p.openActions)}
                          {p.overdueActions ? <b className="text-danger">{` (${toPersianDigits(p.overdueActions)} معوق)`}</b> : null}
                          {p.next ? ` · ${p.next.title}${p.next.date ? `: ${formatJalaliHuman(p.next.date)}` : ''}` : ''}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted" data-testid="health-legend">
                  <span className="flex items-center gap-1"><Hand className="size-3.5" aria-hidden />سلامتی که دستی در صفحهٔ پروژه تعیین شده</span>
                  <span className="flex items-center gap-1"><Calculator className="size-3.5" aria-hidden />سلامت خودکار از ددلاین‌ها، مایلستون‌ها و اقدام‌ها</span>
                </p>
              </>
            )}
          </Section>

      </div>

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          <Section title={personal ? 'ظرفیت من' : 'ظرفیت تیم'} icon={Gauge} count={toPersianDigits(d.capacity.length)}>
            {d.capacity.length === 0 ? (
              <p className="text-sm text-muted">{isAdmin ? 'اعضا و ظرفیت هفتگی را در صفحهٔ «اعضا» ثبت کنید.' : 'حساب شما به عضوی از تیم وصل نیست.'}</p>
            ) : (
              <>
                {!anyCapacity ? (
                  <p className="mb-3 rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn" data-testid="capacity-missing-note">
                    ظرفیت هفتگی هیچ عضوی ثبت نشده؛ نوارها فعلاً فقط تعداد اقدام باز را مقایسه می‌کنند. {isAdmin ? 'از صفحهٔ «اعضا» ثبت کنید.' : ''}
                  </p>
                ) : null}
                <ul className="flex flex-col gap-2.5" data-testid="dashboard-capacity">
                  {d.capacity.map((c) => {
                    const flag = CAPACITY_FLAG[c.flag];
                    const width = c.loadPer10h !== null ? (c.loadPer10h / maxLoad) * 100 : (c.openActions / maxOpen) * 100;
                    const showFlag = anyCapacity || c.flag === 'idle';
                    return (
                      <li key={c.memberId} className="flex flex-col gap-1" data-testid="capacity-row">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="min-w-0 truncate font-semibold">
                            {c.name}
                            {c.title ? <span className="ms-1 text-xs font-normal text-muted">{c.title}</span> : null}
                          </span>
                          <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                            {`${toPersianDigits(c.openActions)} باز`}
                            {c.overdueActions ? <b className="text-danger">{`${toPersianDigits(c.overdueActions)} معوق`}</b> : null}
                            {showFlag ? <Badge tone={flag.tone}>{flag.label}</Badge> : null}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                          <div className={cx('h-full rounded-full', c.flag === 'overloaded' ? 'bg-danger' : c.flag === 'no-capacity' && anyCapacity ? 'bg-warn' : 'bg-accent')} style={{ width: `${width}%` }} />
                        </div>
                        {c.capacityHours !== null || c.dueThisWeek ? (
                          <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                            {c.capacityHours !== null ? <span>{`${toPersianDigits(c.capacityHours)} ساعت/هفته`}</span> : null}
                            {c.dueThisWeek ? <span>ددلاین این هفته: {toPersianDigits(c.dueThisWeek)}</span> : null}
                            {c.loadPer10h !== null ? <span>{toPersianDigits(c.loadPer10h)} اقدام به ازای هر ۱۰ ساعت</span> : null}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </Section>

          <Section title="پالس هفتگی" icon={HeartPulse} count={`${toPersianDigits(d.pulses.filter((x) => x.current).length)} از ${toPersianDigits(d.pulses.length)} این هفته`}>
            {d.pulses.length === 0 ? (
              <p className="text-sm text-muted">پروژه‌ای برای پالس نیست.</p>
            ) : (
              <div data-testid="dashboard-pulses">
                {withPulse.length ? (
                  <ul className="flex max-h-[360px] flex-col divide-y divide-line overflow-y-auto">
                    {withPulse.map((x) => (
                      <li key={x.projectId}>
                        <Link href={projectHref(x.projectId)} className="flex flex-col gap-0.5 py-2 hover:text-accent">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold">{x.projectName}</span>
                            <Badge tone={PULSE_TONE[x.pulse!.health]}>{MANUAL_HEALTH_LABELS[x.pulse!.health]}</Badge>
                          </span>
                          <span className="truncate text-xs text-muted">
                            {`هفتهٔ ${formatJalaliHuman(x.pulse!.weekStart)}${x.current ? '' : ' (قدیمی)'} · ${x.pulse!.author ? memberName(x.pulse!.author) : '—'}${x.pulse!.note ? ` · ${x.pulse!.note}` : ''}`}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {withoutPulse.length ? (
                  <details className={cx('text-xs text-muted', withPulse.length > 0 && 'mt-2 border-t border-line pt-2')} data-testid="pulses-missing">
                    <summary className="cursor-pointer font-semibold">{`${toPersianDigits(withoutPulse.length)} پروژه هنوز پالس ندارد (از صفحهٔ هر پروژه ثبت می‌شود)`}</summary>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {withoutPulse.map((x) => (
                        <li key={x.projectId}>
                          <Link href={projectHref(x.projectId)} className="inline-block rounded-full bg-surface-2 px-2 py-0.5 hover:text-accent">{x.projectName}</Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            )}
          </Section>
          <Section title="اقدام‌های اخیر" icon={ListTodo} count={toPersianDigits(d.recentActions.length)}>
            {d.recentActions.length === 0 ? (
              <p className="text-sm text-muted">اقدامی ثبت نشده.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line" data-testid="recent-actions">
                {d.recentActions.map((a) => (
                  <li key={`${a.projectId}-${a.id}`}>
                    <Link href={projectHref(a.projectId, 'actions')} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 py-2 hover:text-accent">
                      <span className="truncate text-sm font-semibold">{a.title}</span>
                      <Badge tone={a.overdue ? 'danger' : a.status === 'done' ? 'ok' : a.status === 'cancelled' ? 'neutral' : 'accent'}>
                        {a.overdue ? 'معوق' : ACTION_STATUS_LABELS[a.status]}
                      </Badge>
                      <span className="col-span-2 truncate text-xs text-muted">
                        {a.projectName} · {a.assigneeId ? memberName(a.assigneeId) : 'بدون مسئول'}
                        {a.deadline ? ` · ددلاین ${formatJalaliHuman(a.deadline)}` : ''}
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
