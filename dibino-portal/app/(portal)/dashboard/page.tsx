'use client';

import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { CSS } from '@dnd-kit/utilities';
import Link from 'next/link';
import {
  BellRing,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  ClipboardCheck,
  ExternalLink,
  Eye,
  FileQuestion,
  FileWarning,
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
  UserCheck,
  UserRoundX,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { identityKeys, refersTo } from '../../../src/access';
import { buildDashboard, HEALTH_LABELS } from '../../../src/dashboard';
import { compareProjectOrder, reorderProjectsInView } from '../../../src/project-order';
import type { CapacityRow, ProjectHealth, ProjectRow } from '../../../src/dashboard';
import { formatJalaliHuman, toPersianDigits } from '../../../src/jalali';
import { ACTION_STATUS_LABELS, MANUAL_HEALTH_LABELS, stageFilterOptions, stageLabel, tarazLabel } from '../../../src/labels';
import { buildHrTodayOverview } from '../../../src/hr-domain';
import { EmptyState } from '../../../src/ui/empty-state';
import { AttendanceCard } from '../../../src/ui/hr/attendance-card';
import { ActivityFeed } from '../../../src/ui/smart/activity-feed';
import { ColumnVisibilityMenu, FacetedFilterPopover } from '../../../src/ui/smart/data-table-toolbar';
import { MemberHoverCard, ProjectHoverCard } from '../../../src/ui/smart/entity-hover-cards';
import { ProjectQuickSheet } from '../../../src/ui/smart/project-quick-sheet';
import { Badge, cx, PageHeader, Section, Segmented, Stat } from '../../../src/ui/primitives';
import { CountUp } from '../../../src/ui/motion';
import type { Tone } from '../../../src/ui/primitives';
import {
  ProjectSortableHandle,
  ProjectSortableList,
  ProjectSortableRoot,
  useProjectSortableActiveId,
  useProjectSortableItem,
  useProjectSortableOverId,
} from '../../../src/ui/project-sortable';
import { useIsMobile } from '../../../src/ui/use-mobile';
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

/** یک برچسب واحد برای جلسه‌های گذشته‌ای که وضعیت یا نتیجه/صورت‌جلسه‌شان ثبت نشده (KPI و هشدار). */
const PAST_MEETINGS_LABEL = 'جلسهٔ گذشته بدون ثبت نتیجه';

/** ردیف جدول پروژه‌ها با پشتیبانی کشیدن و رها کردن برای ترتیب دستی. */
function SortableProjectRow({ id, showHandle, children }: { id: string; showHandle: boolean; children: ReactNode }) {
  const activeId = useProjectSortableActiveId();
  const sortable = useProjectSortableItem(id);
  const overId = useProjectSortableOverId();
  const isDropTarget = Boolean(showHandle && activeId && activeId !== id && (sortable.isOver || overId === id));
  const rowStyle: CSSProperties | undefined = showHandle
    ? { transform: sortable.isDragging ? undefined : CSS.Transform.toString(sortable.transform), transition: sortable.transition }
    : undefined;
  return (
    <tr
      ref={showHandle ? sortable.setNodeRef : undefined}
      style={rowStyle}
      className={cx(
        'hover:bg-accent-soft/50',
        sortable.isDragging && 'bg-accent-soft/15 opacity-40 outline-2 -outline-offset-2 outline-dashed outline-accent',
        isDropTarget && 'bg-accent-soft/35 shadow-[inset_0_0_0_2px_var(--accent)]',
      )}
      data-testid="dashboard-project-row"
      title={isDropTarget ? 'رها کنید — اینجا قرار می‌گیرد' : undefined}
    >
      {showHandle ? (
        <td className="w-10 px-1 py-2">
          <ProjectSortableHandle setActivatorNodeRef={sortable.setActivatorNodeRef} attributes={sortable.attributes} listeners={sortable.listeners} />
        </td>
      ) : null}
      {children}
    </tr>
  );
}

export default function DashboardPage() {
  const { workspace, user, isAdmin, access, memberName, update, canEdit } = useWorkspace();
  const [view, setView] = useState<'all' | 'mine'>('all');
  const [quickProjectId, setQuickProjectId] = useState<string | null>(null);
  const [healthFilter, setHealthFilter] = useState<string[]>([]);
  const [stageFilter, setStageFilter] = useState<string[]>([]);
  const [hiddenCols, setHiddenCols] = useState<string[]>([]);
  const isMobile = useIsMobile();
  const personal = !isAdmin || view === 'mine';

  const d = useMemo(() => {
    const keys = identityKeys(user, workspace.members);
    return buildDashboard(workspace, {
      isMine: personal ? (id) => refersTo(id, keys) : undefined,
      partialProjectIds: access.partialProjectIds,
    });
  }, [workspace, user, personal, access.partialProjectIds]);
  // همهٔ پروژه‌ها یک‌جا، با ترتیب دستی (کشیدن و رها کردن) که در صفحهٔ پروژه‌ها هم استفاده می‌شود.
  const orderOf = useMemo(() => new Map(workspace.projects.map((p) => [p.id, p.order])), [workspace.projects]);
  const allProjects = useMemo(
    () =>
      [...d.projects].sort((a, b) =>
        compareProjectOrder({ id: a.id, order: orderOf.get(a.id) ?? 0 }, { id: b.id, order: orderOf.get(b.id) ?? 0 }),
      ),
    [d.projects, orderOf],
  );
  const filteredProjects = useMemo(
    () =>
      allProjects.filter((p) => {
        if (healthFilter.length > 0 && !healthFilter.includes(p.health)) return false;
        if (stageFilter.length > 0) {
          const stKey = p.stage || 'none';
          if (!stageFilter.includes(stKey)) return false;
        }
        return true;
      }),
    [allProjects, healthFilter, stageFilter],
  );
  const healthCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of allProjects) c[p.health] = (c[p.health] ?? 0) + 1;
    return c;
  }, [allProjects]);
  const stageCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of allProjects) {
      const k = p.stage || 'none';
      c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [allProjects]);
  const showCol = (key: string) => !hiddenCols.includes(key);
  const canDragProjects = canEdit && access.scope === 'all';
  const reorderProjects = (fromId: string, toId: string, viewIds: string[]) => {
    update((ws) => {
      ws.projects = reorderProjectsInView(ws.projects, viewIds, fromId, toId);
    });
  };
  const projectHref = (id: string, tab?: string) => `/projects/${encodeURIComponent(id)}${tab ? `?tab=${tab}` : ''}`;
  const hrOverview = useMemo(
    () => buildHrTodayOverview(workspace.members, workspace.workDays ?? [], workspace.leaveRequests ?? [], workspace.attendanceCorrections ?? []),
    [workspace.members, workspace.workDays, workspace.leaveRequests, workspace.attendanceCorrections],
  );
  const k = d.kpis;
  const ag = k.agreements;

  const kpis: Array<{ key: string; label: string; value: number; icon: LucideIcon; tone: Tone; hint?: string }> = [
    { key: 'openActions', label: 'اقدام‌های باز', value: k.openActions, icon: ListTodo, tone: 'accent', hint: k.overdueActions ? `شامل ${toPersianDigits(k.overdueActions)} معوق` : 'همه در موعد' },
    { key: 'overdueActions', label: 'اقدام‌های معوق', value: k.overdueActions, icon: TimerOff, tone: k.overdueActions ? 'danger' : 'ok', hint: 'باز با ددلاین گذشته' },
    { key: 'attentionProjects', label: 'پروژهٔ نیازمند توجه', value: k.attentionProjects, icon: TriangleAlert, tone: k.attentionProjects ? 'warn' : 'ok', hint: 'در خطر، معوق یا ددلاین گذشته' },
    { key: 'overdueMilestones', label: 'مایلستون معوق', value: k.overdueMilestones, icon: Flag, tone: k.overdueMilestones ? 'danger' : 'ok' },
    {
      key: 'meetingsWithoutOutcome',
      label: PAST_MEETINGS_LABEL,
      value: k.meetingsWithoutOutcome,
      icon: CalendarX,
      tone: k.meetingsWithoutOutcome ? 'warn' : 'ok',
      hint: `بدون وضعیت ${toPersianDigits(d.alerts.awaitingMeetings.length)} · بدون نتیجه ${toPersianDigits(d.alerts.heldWithoutOutcome.length)}`,
    },
    { key: 'upcomingMeetings', label: 'جلسه‌های پیش رو', value: k.upcomingMeetings, icon: CalendarClock, tone: 'info' },
    { key: 'prd', label: 'PRD', value: k.prdMissing + k.prdUnapproved, icon: FileWarning, tone: k.prdMissing + k.prdUnapproved ? 'warn' : 'ok', hint: `بدون PRD\u200F ${toPersianDigits(k.prdMissing)} · PRD تأییدنشده ${toPersianDigits(k.prdUnapproved)}` },
    { key: 'agreements', label: 'بدون قرارداد', value: ag.none, icon: Signature, tone: ag.none ? 'warn' : 'ok', hint: `امضاشده ${toPersianDigits(ag.signed)} · ثبت‌شده/نامشخص ${toPersianDigits(ag.registered)}${ag.sent ? ` · ارسال‌شده ${toPersianDigits(ag.sent)}` : ''}` },
  ];

  const pastMeetings = [
    ...d.alerts.awaitingMeetings.map((m) => ({ ...m, missing: 'وضعیت ثبت نشده' })),
    ...d.alerts.heldWithoutOutcome.map((m) => ({ ...m, missing: !m.outcome.trim() ? 'نتیجه ثبت نشده' : 'صورت‌جلسه ثبت نشده' })),
  ].sort((a, b) => b.startsAt.localeCompare(a.startsAt));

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

      <div className="mb-4 flex flex-col gap-3">
        <AttendanceCard compact />
        {isAdmin && !personal ? (
          <div className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid="dashboard-hr-summary">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-fg">
                <UserCheck className="size-4 text-accent" aria-hidden />
                وضعیت امروز تیم:
              </span>
              <Badge tone="ok">ورود امروز: {toPersianDigits(hrOverview.checkedInTodayCount)}</Badge>
              <Badge tone="info">در حال کار: {toPersianDigits(hrOverview.currentlyWorkingCount)}</Badge>
              <Badge tone={hrOverview.notCheckedInTodayCount ? 'warn' : 'neutral'}>
                بدون ورود: {toPersianDigits(hrOverview.notCheckedInTodayCount)}
              </Badge>
              {hrOverview.incompleteDaysCount > 0 ? (
                <Badge tone="danger">روز ناقص: {toPersianDigits(hrOverview.incompleteDaysCount)}</Badge>
              ) : null}
              {hrOverview.totalPendingApprovals > 0 ? (
                <Badge tone="accent">در انتظار تأیید: {toPersianDigits(hrOverview.totalPendingApprovals)}</Badge>
              ) : null}
            </div>
            <Link href="/hr?tab=team" className="text-xs font-semibold text-accent hover:underline">
              باز کردن کارتابل مدیریت منابع انسانی
            </Link>
          </div>
        ) : null}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-8" data-testid="dashboard-kpis">
        {kpis.map((x) => (
          <div key={x.key} data-testid={`kpi-${x.key}`}>
            <Stat
              compact
              icon={x.icon}
              label={x.label}
              // رقم فارسی «۰» در قلم وزیرمتن یک نقطهٔ کوچک است؛ صفر را درشت‌تر و با «موردی نیست» نشان می‌دهیم تا با نقطه اشتباه نشود.
              value={x.value === 0 ? <span className="inline-block text-3xl leading-none" data-testid={`kpi-zero-${x.key}`} aria-label="صفر">۰</span> : <CountUp value={x.value} format={toPersianDigits} />}
              tone={x.tone}
              hint={x.value === 0 && !x.hint ? 'موردی نیست' : x.hint}
            />
          </div>
        ))}
      </div>

      <div className="mb-4">
        <Section
          title="همهٔ پروژه‌ها"
          icon={ClipboardCheck}
          count={
            filteredProjects.length === allProjects.length
              ? toPersianDigits(allProjects.length)
              : `${toPersianDigits(filteredProjects.length)} از ${toPersianDigits(allProjects.length)}`
          }
          actions={
            allProjects.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <FacetedFilterPopover
                  label="سلامت"
                  options={(Object.keys(HEALTH_LABELS) as ProjectHealth[]).map((k) => ({ value: k, label: HEALTH_LABELS[k] }))}
                  selected={healthFilter}
                  onChange={setHealthFilter}
                  counts={healthCounts}
                />
                <FacetedFilterPopover
                  label="مرحله"
                  options={stageFilterOptions()}
                  selected={stageFilter}
                  onChange={setStageFilter}
                  counts={stageCounts}
                />
                {!isMobile ? (
                  <ColumnVisibilityMenu
                    columns={[
                      { key: 'owner', label: 'مالک' },
                      { key: 'stage', label: 'مرحله / تراز' },
                      { key: 'actions', label: 'اقدام باز' },
                      { key: 'next', label: 'موعد بعدی' },
                      { key: 'score', label: 'امتیاز' },
                      { key: 'health', label: 'سلامت' },
                    ]}
                    hidden={hiddenCols}
                    onChange={setHiddenCols}
                  />
                ) : null}
              </div>
            ) : null
          }
        >
          {filteredProjects.length === 0 ? (
            <EmptyState
              art="projects"
              title={allProjects.length === 0 ? 'پروژه‌ای در این نما نیست' : 'پروژه‌ای با این فیلترها پیدا نشد'}
              text={
                allProjects.length === 0
                  ? 'پروژه‌ای که مالک یا مدیر فنی آن باشید یا اقدامی در آن داشته باشید اینجا می‌آید.'
                  : 'فیلترهای سلامت یا مرحله را تغییر دهید.'
              }
            />
          ) : (
            <>
              {isMobile ? (
                <div data-testid="dashboard-projects-mobile">
                  <ProjectSortableList
                    items={filteredProjects}
                    enabled={canDragProjects}
                    layout="list"
                    onReorder={reorderProjects}
                    listClassName="flex flex-col gap-2"
                    renderItem={(p, { dragHandle }) => (
                    <div className="rounded-2xl border border-line bg-surface-2/50 p-3" data-testid="dashboard-project-card">
                      <div className="flex items-start justify-between gap-2">
                        {dragHandle}
                        <Link href={projectHref(p.id)} prefetch className="min-w-0 flex-1">
                          <span className="block whitespace-normal break-words font-semibold hover:text-accent">{p.name}</span>
                          <span className="block whitespace-normal break-words text-xs text-muted"><span dir="ltr">{p.code}</span> · {p.customer || 'بدون مشتری'}</span>
                        </Link>
                        <HealthBadge p={p} />
                      </div>
                      {p.partial ? <Badge tone="info">فقط اقدام‌های من</Badge> : null}
                      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                        <div><dt className="text-muted">مالک</dt><dd className="font-semibold">{p.owner ? memberName(p.owner) : '—'}</dd></div>
                        <div><dt className="text-muted">مرحله</dt><dd className="font-semibold">{stageLabel(p.stage)}</dd></div>
                        <div><dt className="text-muted">وضعیت سفارش</dt><dd className={cx('font-semibold', p.orderStatus ? 'text-info' : 'text-muted')}>{tarazLabel(p.orderStatus)}</dd></div>
                        <div><dt className="text-muted">امتیاز اولویت</dt><dd className="font-semibold text-accent">{p.score === null ? '—' : toPersianDigits(p.score)}</dd></div>
                        <div>
                          <dt className="text-muted">اقدام باز</dt>
                          <dd className="font-semibold">
                            {toPersianDigits(p.openActions)}
                            {p.overdueActions ? <span className="ms-1 text-danger">{`(${toPersianDigits(p.overdueActions)} معوق)`}</span> : null}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">موعد بعدی</dt>
                          <dd className={cx('font-semibold', p.next?.overdue && 'text-danger')}>{p.next ? `${p.next.date ? formatJalaliHuman(p.next.date) : 'بدون تاریخ'} · ${p.next.title}` : '—'}</dd>
                        </div>
                      </dl>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setQuickProjectId(p.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                        >
                          <Eye className="size-3.5" aria-hidden />
                          پیش‌نمایش سریع
                        </button>
                        {p.driveUrl ? (
                          <a href={p.driveUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-accent">
                            <ExternalLink className="size-3.5" aria-hidden />
                            پوشهٔ درایو
                          </a>
                        ) : null}
                      </div>
                    </div>
                    )}
                  />
                </div>
              ) : (
                <ProjectSortableRoot items={filteredProjects} enabled={canDragProjects} onReorder={reorderProjects}>
                <div className="relative overflow-x-auto rounded-2xl border border-line" data-testid="dashboard-projects">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="bg-surface-2 text-xs text-muted">
                        {canDragProjects ? <th scope="col" className="w-10 px-1 py-2"><span className="sr-only">جابه‌جایی</span></th> : null}
                        <th scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold">پروژه</th>
                        {showCol('owner') ? <th scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold">مالک</th> : null}
                        {showCol('stage') ? <th scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold">مرحله / تراز</th> : null}
                        {showCol('actions') ? <th scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold">اقدام باز</th> : null}
                        {showCol('next') ? <th scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold">موعد بعدی</th> : null}
                        {showCol('score') ? <th scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold">امتیاز</th> : null}
                        {showCol('health') ? <th scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold">سلامت</th> : null}
                        <th scope="col" className="whitespace-nowrap px-2 py-2 text-start font-semibold"><span className="sr-only">لینک‌ها</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filteredProjects.map((p) => (
                        <SortableProjectRow key={p.id} id={p.id} showHandle={canDragProjects}>
                          <td className="min-w-[240px] px-2 py-2 align-top">
                            <ProjectHoverCard project={p}>
                              <Link href={projectHref(p.id)} prefetch className="block whitespace-normal break-words font-semibold hover:text-accent">{p.name}</Link>
                            </ProjectHoverCard>
                            <span className="block whitespace-normal break-words text-xs text-muted">
                              <span dir="ltr">{p.code}</span> · {p.customer || 'بدون مشتری'}
                            </span>
                            {p.partial ? <Badge tone="info">فقط اقدام‌های من</Badge> : null}
                          </td>
                          {showCol('owner') ? (
                            <td className="whitespace-nowrap px-2 py-2">
                              {p.owner ? (
                                <MemberHoverCard memberId={p.owner}>
                                  <span className="cursor-default underline decoration-line decoration-dotted underline-offset-4">
                                    {memberName(p.owner)}
                                  </span>
                                </MemberHoverCard>
                              ) : (
                                '—'
                              )}
                            </td>
                          ) : null}
                          {showCol('stage') ? (
                            <td className="px-2 py-2">
                              <span className="whitespace-nowrap">{stageLabel(p.stage)}</span>
                              <span className={cx('mt-0.5 flex items-center gap-1 whitespace-nowrap text-xs', p.orderStatus ? 'text-info' : 'text-muted')}><Receipt className="size-3" aria-hidden />{tarazLabel(p.orderStatus)}</span>
                            </td>
                          ) : null}
                          {showCol('actions') ? (
                            <td className="whitespace-nowrap px-2 py-2">
                              {toPersianDigits(p.openActions)}
                              {p.overdueActions ? <span className="ms-1 text-xs font-semibold text-danger">({toPersianDigits(p.overdueActions)} معوق)</span> : null}
                            </td>
                          ) : null}
                          {showCol('next') ? (
                            <td className="px-2 py-2">
                              {p.next ? (
                                <>
                                  <span className={cx('block whitespace-nowrap', p.next.overdue && 'font-semibold text-danger')}>{p.next.date ? formatJalaliHuman(p.next.date) : 'بدون تاریخ'}</span>
                                  <span className="block max-w-56 whitespace-normal break-words text-xs text-muted">{p.next.title}</span>
                                </>
                              ) : (
                                '—'
                              )}
                            </td>
                          ) : null}
                          {showCol('score') ? <td className="px-2 py-2 font-bold text-accent">{p.score === null ? '—' : toPersianDigits(p.score)}</td> : null}
                          {showCol('health') ? (
                            <td className="px-2 py-2">
                              <HealthBadge p={p} />
                            </td>
                          ) : null}
                          <td className="px-2 py-2">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={`پیش‌نمایش سریع ${p.name}`}
                                title="پیش‌نمایش سریع در کشو"
                                onClick={() => setQuickProjectId(p.id)}
                                className="grid size-7 place-items-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent"
                              >
                                <Eye className="size-4" aria-hidden />
                              </button>
                              <Link href={projectHref(p.id)} prefetch aria-label={`صفحهٔ ${p.name}`} title="صفحهٔ پروژه" className="grid size-7 place-items-center rounded-lg text-accent hover:bg-accent-soft">
                                <FolderOpen className="size-4" aria-hidden />
                              </Link>
                              {p.driveUrl ? (
                                <a href={p.driveUrl} target="_blank" rel="noreferrer" aria-label={`پوشهٔ درایو ${p.name}`} title="پوشهٔ درایو" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent">
                                  <ExternalLink className="size-4" aria-hidden />
                                </a>
                              ) : null}
                            </div>
                          </td>
                        </SortableProjectRow>
                      ))}
                    </tbody>
                  </table>
                </div>
                </ProjectSortableRoot>
              )}
            </>
          )}
        </Section>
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
                      <span className="whitespace-normal break-words text-sm font-semibold">{a.title}</span>
                      <Badge tone="danger">{`${toPersianDigits(a.daysOverdue)} روز تأخیر`}</Badge>
                      <span className="col-span-2 whitespace-normal break-words text-xs text-muted">
                        {a.projectName} · {a.assigneeId ? memberName(a.assigneeId) : 'بدون مسئول'} · ددلاین {formatJalaliHuman(a.deadline)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            title="هشدارها"
            icon={BellRing}
            count={k.actionableAlertProjects ? <span data-testid="alerts-projects-count" title="پروژه‌هایی که مایلستون یا اقدام معوق یا جلسهٔ گذشتهٔ بدون وضعیت/نتیجه دارند؛ هشدارهای صرفاً «ثبت نشده» (PRD، قرارداد، مسئول/ددلاین اقدام) حساب نمی‌شوند">{`${toPersianDigits(k.actionableAlertProjects)} پروژه با کار معوق`}</span> : undefined}
          >
            {k.alertProjects === 0 && d.alerts.upcomingMeetings.length === 0 ? (
              <p className="text-sm text-muted">هشداری نیست.</p>
            ) : (
              <div className="flex flex-col gap-2" data-testid="dashboard-alerts">
                <AlertGroup testId="alert-milestones" icon={Flag} title="مایلستون معوق یا ۱۴ روز آینده" tone={k.overdueMilestones ? 'danger' : 'warn'} count={d.alerts.milestonesDue.length} open>
                  {d.alerts.milestonesDue.map((m) => (
                    <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'milestones')} title={m.title} danger={m.overdue} meta={`${m.projectName} · ${formatJalaliHuman(m.due)}${m.overdue ? ' · معوق' : ''}`} />
                  ))}
                </AlertGroup>
                <AlertGroup testId="alert-past-meetings" icon={CalendarX} title={PAST_MEETINGS_LABEL} tone="warn" count={pastMeetings.length} open>
                  {pastMeetings.map((m) => (
                    <AlertItem key={`${m.projectId}-${m.id}`} href={projectHref(m.projectId, 'meetings')} title={m.title} meta={`${m.projectName} · ${meetingWhen(m.startsAt)} · ${m.missing}`} />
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


      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          <Section title={personal ? 'بار کاری من' : 'بار کاری تیم'} icon={Gauge} count={toPersianDigits(d.capacity.length)}>
            {d.capacity.length === 0 ? (
              <p className="text-sm text-muted">{isAdmin ? 'اعضا را در صفحهٔ «اعضا» ثبت کنید.' : 'حساب شما به عضوی از تیم وصل نیست.'}</p>
            ) : (
              <>
                <ul className="flex flex-col gap-2.5" data-testid="dashboard-capacity">
                  {d.capacity.map((c) => {
                    const flag = CAPACITY_FLAG[c.flag];
                    const width = c.loadPer10h !== null ? (c.loadPer10h / maxLoad) * 100 : (c.openActions / maxOpen) * 100;
                    const showFlag = anyCapacity || c.flag === 'idle';
                    return (
                      <li key={c.memberId} className="flex flex-col gap-1" data-testid="capacity-row">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="min-w-0 whitespace-normal break-words font-semibold">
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
                          <div data-grow-x className={cx('h-full rounded-full', c.flag === 'overloaded' ? 'bg-danger' : c.flag === 'no-capacity' && anyCapacity ? 'bg-warn' : 'bg-accent bg-brand')} style={{ width: `${width}%` }} />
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
                        <Link href={projectHref(x.projectId, 'pulses')} className="flex flex-col gap-0.5 py-2 hover:text-accent">
                          <span className="flex items-center justify-between gap-2">
                            <span className="whitespace-normal break-words text-sm font-semibold">{x.projectName}</span>
                            <Badge tone={PULSE_TONE[x.pulse!.health]}>{MANUAL_HEALTH_LABELS[x.pulse!.health]}</Badge>
                          </span>
                          <span className="whitespace-normal break-words text-xs text-muted">
                            {`هفتهٔ ${formatJalaliHuman(x.pulse!.weekStart)}${x.current ? '' : ' (قدیمی)'} · ${x.pulse!.author ? memberName(x.pulse!.author) : '—'}${x.pulse!.note ? ` · ${x.pulse!.note}` : ''}`}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {withoutPulse.length ? (
                  <details className={cx('text-xs text-muted', withPulse.length > 0 && 'mt-2 border-t border-line pt-2')} data-testid="pulses-missing">
                    <summary className="cursor-pointer font-semibold">{`${toPersianDigits(withoutPulse.length)} پروژه هنوز پالس ندارد (از تب «پالس هفتگی» هر پروژه ثبت می‌شود)`}</summary>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {withoutPulse.map((x) => (
                        <li key={x.projectId}>
                          <Link href={projectHref(x.projectId, 'pulses')} className="inline-block rounded-full bg-surface-2 px-2 py-0.5 hover:text-accent">{x.projectName}</Link>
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
                      <span className="whitespace-normal break-words text-sm font-semibold">{a.title}</span>
                      <Badge tone={a.overdue ? 'danger' : a.status === 'done' ? 'ok' : a.status === 'cancelled' ? 'neutral' : 'accent'}>
                        {a.overdue ? 'معوق' : ACTION_STATUS_LABELS[a.status]}
                      </Badge>
                      <span className="col-span-2 whitespace-normal break-words text-xs text-muted">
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

      <div className="mt-4">
        <ActivityFeed onQuickViewProject={setQuickProjectId} />
      </div>

      <ProjectQuickSheet projectId={quickProjectId} onClose={() => setQuickProjectId(null)} />
    </>
  );
}
