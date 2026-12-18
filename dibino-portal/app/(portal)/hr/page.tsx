'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  FileEdit,
  FileText,
  FolderKanban,
  KeyRound,
  ListTodo,
  PencilLine,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { identityKeys, refersTo } from '../../../src/access';
import {
  applyApprovedCancellationToWorkDay,
  applyApprovedCorrectionToWorkDay,
  CORRECTION_KIND_LABELS,
  correctionKindOf,
  buildHrTodayOverview,
  computeWorkDayDurationSeconds,
  CORRECTION_STATUS_LABELS,
  effectiveWorkDayStatus,
  ENTRY_TYPE_LABELS,
  findLeaveAttendanceOverlaps,
  formatDurationHuman,
  formatTimeShort,
  getOpenCheckIn,
  LEAVE_STATUS_LABELS,
  leaveDurationLabel,
  nowTehranIsoSeconds,
  summarizeWeeklySchedule,
  WORK_DAY_STATUS_LABELS,
} from '../../../src/hr-domain';
import type {
  AttendanceCorrectionRequest,
  CorrectionStatus,
  LeaveRequest,
  LeaveStatus,
  WorkDay,
} from '../../../src/hr-domain';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../../src/jalali';
import { ACTION_STATUS_LABELS, stageLabel } from '../../../src/labels';
import { createProjectId } from '../../../src/project-domain';
import type { ActionStatus } from '../../../src/project-domain';
import { Dialog } from '../../../src/ui/dialog';
import { EmptyState } from '../../../src/ui/empty-state';
import { AttendanceCalendar } from '../../../src/ui/hr/attendance-calendar';
import { AttendanceCard } from '../../../src/ui/hr/attendance-card';
import { CorrectionDialog } from '../../../src/ui/hr/correction-dialog';
import { LeaveDialog } from '../../../src/ui/hr/leave-dialog';
import { ManagerAttendanceDialog } from '../../../src/ui/hr/manager-attendance-dialog';
import { WeeklyHoursWidget } from '../../../src/ui/hr/weekly-hours-widget';
import { BulkActionBar } from '../../../src/ui/smart/data-table-toolbar';
import { Badge, Button, cx, Field, PageHeader, Section, Segmented, Stat } from '../../../src/ui/primitives';
import type { Tone } from '../../../src/ui/primitives';
import { useToast } from '../../../src/ui/toast';
import { useIsMobile } from '../../../src/ui/use-mobile';
import { useWorkspace } from '../../../src/ui/workspace-context';

type HrTab = 'my-day' | 'leaves' | 'corrections' | 'team';
type LeaveFilter = 'all' | 'draft' | 'pending' | 'approved' | 'rejected';

const LEAVE_TONE: Record<LeaveStatus, Tone> = {
  draft: 'info',
  pending: 'warn',
  approved: 'ok',
  rejected: 'danger',
  cancelled: 'neutral',
};

const CORR_TONE: Record<CorrectionStatus, Tone> = {
  pending: 'warn',
  approved: 'ok',
  rejected: 'danger',
};

export default function HrPage() {
  const { workspace, update, user, isAdmin, canEdit, me, memberName } = useWorkspace();
  const search = useSearchParams();
  const isMobile = useIsMobile();
  const toast = useToast();

  const initialTab = (() => {
    const raw = search.get('tab');
    if (raw === 'leaves' || raw === 'corrections' || raw === 'my-day') return raw;
    if (raw === 'team' && isAdmin) return 'team';
    return 'my-day';
  })();

  const [tab, setTab] = useState<HrTab>(initialTab);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [editingLeave, setEditingLeave] = useState<LeaveRequest | null>(null);
  const [corrModalOpen, setCorrModalOpen] = useState(false);
  const [corrInitialDate, setCorrInitialDate] = useState<string | undefined>(undefined);
  const [mgrEdit, setMgrEdit] = useState<{ memberId: string; date: string } | null>(null);
  const [leaveFilter, setLeaveFilter] = useState<LeaveFilter>('all');
  const [selectedLeaveIds, setSelectedLeaveIds] = useState<string[]>([]);
  const [teamFilter, setTeamFilter] = useState<'today' | 'incomplete'>('today');

  // دیالوگ رد مرخصی یا اصلاح تردد (توضیح مدیریت الزامی — بخش ۵.۴ و ۶.۲ PRD)
  const [rejectTarget, setRejectTarget] = useState<{ kind: 'leave' | 'correction'; id: string; title: string } | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectError, setRejectError] = useState('');

  const switchTab = (next: HrTab) => {
    setTab(next);
    if (typeof window !== 'undefined') {
      const u = new URL(window.location.href);
      u.searchParams.set('tab', next);
      window.history.replaceState(null, '', u.toString());
    }
  };

  const todayIso = getTodayIsoTehran();
  const workDays = useMemo(() => workspace.workDays ?? [], [workspace.workDays]);
  const leaveRequests = useMemo(() => workspace.leaveRequests ?? [], [workspace.leaveRequests]);
  const corrections = useMemo(() => workspace.attendanceCorrections ?? [], [workspace.attendanceCorrections]);

  const overview = useMemo(
    () => buildHrTodayOverview(workspace.members, workDays, leaveRequests, corrections, todayIso),
    [workspace.members, workDays, leaveRequests, corrections, todayIso],
  );

  const keys = useMemo(() => identityKeys(user, workspace.members), [user, workspace.members]);
  const myProjects = useMemo(
    () =>
      workspace.projects.filter(
        (p) => p.recordStatus === 'active' && (refersTo(p.owner, keys) || refersTo(p.technicalManager, keys)),
      ),
    [workspace.projects, keys],
  );
  const myOpenActions = useMemo(
    () =>
      workspace.projects
        .filter((p) => p.recordStatus === 'active')
        .flatMap((p) =>
          p.actions
            .filter((a) => (a.status === 'open' || a.status === 'in-progress') && refersTo(a.assigneeId, keys))
            .map((a) => ({ ...a, projectId: p.id, projectName: p.name })),
        )
        .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999')),
    [workspace.projects, keys],
  );

  const myCompletedTodayActions = useMemo(
    () =>
      workspace.projects
        .filter((p) => p.recordStatus === 'active')
        .flatMap((p) =>
          p.actions
            .filter((a) => a.status === 'done' && a.completedAt.slice(0, 10) === todayIso && refersTo(a.assigneeId, keys))
            .map((a) => ({ ...a, projectId: p.id, projectName: p.name })),
        ),
    [workspace.projects, keys, todayIso],
  );

  // خلاصهٔ مرخصی‌های پیش‌نویس، در انتظار و نزدیک برای نمای اول پروفایل (بخش ۷.۲ PRD)
  const myUpcomingAndPendingLeaves = useMemo(() => {
    if (!me) return [];
    return leaveRequests
      .filter(
        (l) =>
          l.memberId === me.id &&
          (l.status === 'draft' || l.status === 'pending' || (l.status === 'approved' && l.toDate >= todayIso)),
      )
      .sort((a, b) => a.fromDate.localeCompare(b.fromDate));
  }, [leaveRequests, me, todayIso]);

  const setMyActionStatus = (projectId: string, actionId: string, nextStatus: ActionStatus) => {
    if (!canEdit) return;
    const prevAct = workspace.projects.find((p) => p.id === projectId)?.actions.find((a) => a.id === actionId);
    const prevStatus: ActionStatus = prevAct?.status ?? 'open';
    const prevCompletedAt = prevAct?.completedAt ?? '';
    const now = new Date().toISOString();
    update((ws) => {
      const proj = ws.projects.find((p) => p.id === projectId);
      const act = proj?.actions.find((a) => a.id === actionId);
      if (!proj || !act) return;
      act.status = nextStatus;
      act.completedAt = nextStatus === 'done' ? todayIso : '';
      proj.updatedAt = now;
    });
    toast(
      nextStatus === 'done'
        ? 'اقدام انجام شد.'
        : nextStatus === 'in-progress'
          ? 'وضعیت اقدام به «در حال انجام» تغییر کرد.'
          : 'وضعیت اقدام به «باز» برگردانده شد.',
      'ok',
      {
        action: {
          label: 'واگرد',
          onClick: () => {
            update((ws) => {
              const proj = ws.projects.find((p) => p.id === projectId);
              const act = proj?.actions.find((a) => a.id === actionId);
              if (!proj || !act) return;
              act.status = prevStatus;
              act.completedAt = prevCompletedAt;
              proj.updatedAt = new Date().toISOString();
            });
          },
        },
      },
    );
  };

  const openNewLeave = () => {
    setEditingLeave(null);
    setLeaveModalOpen(true);
  };

  const openEditDraftLeave = (leave: LeaveRequest) => {
    setEditingLeave(leave);
    setLeaveModalOpen(true);
  };

  const openCorrectionForDate = (isoDate: string) => {
    setCorrInitialDate(isoDate);
    setCorrModalOpen(true);
  };

  const submitDraftLeave = (leave: LeaveRequest) => {
    if (!canEdit) return;
    const now = nowTehranIsoSeconds();
    update((ws) => {
      const target = (ws.leaveRequests ?? []).find((x) => x.id === leave.id);
      if (!target || target.status !== 'draft') return;
      target.status = 'pending';
      target.updatedAt = now;
    });
    toast('پیش‌نویس مرخصی برای تأیید مدیریت ارسال شد.');
  };

  const approveLeave = (leave: LeaveRequest) => {
    if (!isAdmin) return;
    const now = nowTehranIsoSeconds();
    update((ws) => {
      const target = (ws.leaveRequests ?? []).find((x) => x.id === leave.id);
      if (!target) return;
      target.status = 'approved';
      target.reviewerId = me?.id ?? user.username;
      target.reviewedAt = now;
      target.updatedAt = now;
    });
    setSelectedLeaveIds((prev) => prev.filter((id) => id !== leave.id));
    toast(`مرخصی ${memberName(leave.memberId)} تأیید شد.`, 'ok', {
      action: {
        label: 'واگرد',
        onClick: () => {
          update((ws) => {
            const target = (ws.leaveRequests ?? []).find((x) => x.id === leave.id);
            if (!target) return;
            target.status = 'pending';
            target.reviewerId = '';
            target.reviewedAt = '';
          });
        },
      },
    });
  };

  const toggleSelectLeave = (id: string) => {
    setSelectedLeaveIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const bulkApproveLeaves = () => {
    if (!isAdmin || selectedLeaveIds.length === 0) return;
    const ids = [...selectedLeaveIds];
    const now = nowTehranIsoSeconds();
    update((ws) => {
      for (const l of ws.leaveRequests ?? []) {
        if (ids.includes(l.id) && l.status === 'pending') {
          l.status = 'approved';
          l.reviewerId = me?.id ?? user.username;
          l.reviewedAt = now;
          l.updatedAt = now;
        }
      }
    });
    setSelectedLeaveIds([]);
    toast(`${toPersianDigits(ids.length)} درخواست مرخصی یکجا تأیید شد.`, 'ok', {
      action: {
        label: 'واگرد همه',
        onClick: () => {
          update((ws) => {
            for (const l of ws.leaveRequests ?? []) {
              if (ids.includes(l.id)) {
                l.status = 'pending';
                l.reviewerId = '';
                l.reviewedAt = '';
              }
            }
          });
        },
      },
    });
  };

  const cancelLeave = (leave: LeaveRequest) => {
    if (!canEdit) return;
    const now = nowTehranIsoSeconds();
    update((ws) => {
      const target = (ws.leaveRequests ?? []).find((x) => x.id === leave.id);
      if (!target) return;
      target.status = 'cancelled';
      target.updatedAt = now;
    });
  };

  const approveCorrection = (corr: AttendanceCorrectionRequest) => {
    if (!isAdmin) return;
    const now = nowTehranIsoSeconds();
    update((ws) => {
      const target = (ws.attendanceCorrections ?? []).find((x) => x.id === corr.id);
      if (!target) return;
      target.status = 'approved';
      target.reviewerId = me?.id ?? user.username;
      target.reviewedAt = now;
      target.updatedAt = now;

      ws.workDays ??= [];
      const wdIdx = ws.workDays.findIndex(
        (w) => (target.workDayId && w.id === target.workDayId) || (w.memberId === target.memberId && w.date === target.date),
      );
      if (correctionKindOf(target) === 'cancellation') {
        // ابطال: فقط رکورد هدف حذف می‌شود؛ گزارش پایان روز، مرخصی و سایر داده‌ها دست‌نخورده می‌مانند.
        const nextWd = applyApprovedCancellationToWorkDay(wdIdx >= 0 ? ws.workDays[wdIdx] : undefined, target, now);
        if (wdIdx >= 0) {
          if (nextWd) ws.workDays[wdIdx] = nextWd;
          else ws.workDays.splice(wdIdx, 1);
        }
        return;
      }
      const nextWd = applyApprovedCorrectionToWorkDay(
        wdIdx >= 0 ? ws.workDays[wdIdx] : undefined,
        target,
        now,
        createProjectId,
      );
      if (wdIdx >= 0) ws.workDays[wdIdx] = nextWd;
      else ws.workDays.push(nextWd);
    });
  };

  const submitReject = () => {
    if (!rejectTarget) return;
    const note = rejectNote.trim();
    if (!note) {
      setRejectError('برای رد درخواست، نوشتن توضیح مدیریت الزامی است.');
      return;
    }
    const now = nowTehranIsoSeconds();
    update((ws) => {
      if (rejectTarget.kind === 'leave') {
        const target = (ws.leaveRequests ?? []).find((x) => x.id === rejectTarget.id);
        if (!target) return;
        target.status = 'rejected';
        target.managerNote = note;
        target.reviewerId = me?.id ?? user.username;
        target.reviewedAt = now;
        target.updatedAt = now;
      } else {
        const target = (ws.attendanceCorrections ?? []).find((x) => x.id === rejectTarget.id);
        if (!target) return;
        target.status = 'rejected';
        target.managerNote = note;
        target.reviewerId = me?.id ?? user.username;
        target.reviewedAt = now;
        target.updatedAt = now;
      }
    });
    setRejectTarget(null);
    setRejectNote('');
    setRejectError('');
  };

  const visibleLeaves = useMemo(() => {
    const base = [...leaveRequests].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (leaveFilter === 'all') return base;
    return base.filter((l) => l.status === leaveFilter);
  }, [leaveRequests, leaveFilter]);

  const sortedCorrections = useMemo(
    () => [...corrections].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [corrections],
  );

  const pendingLeaves = useMemo(() => leaveRequests.filter((l) => l.status === 'pending'), [leaveRequests]);
  const pendingCorrections = useMemo(() => corrections.filter((c) => c.status === 'pending'), [corrections]);

  const activeMembers = useMemo(
    () =>
      workspace.members.filter(
        (m) => m.active && m.employmentStatus !== 'معلق' && m.employmentStatus !== 'خاتمه‌یافته',
      ),
    [workspace.members],
  );

  const incompleteWorkDays: WorkDay[] = useMemo(
    () =>
      workDays
        .filter((wd) => effectiveWorkDayStatus(wd, todayIso) === 'incomplete')
        .sort((a, b) => b.date.localeCompare(a.date)),
    [workDays, todayIso],
  );

  const correctionEntrySummary = (c: AttendanceCorrectionRequest): string | null => {
    if (!c.entryId) return null;
    const day = workDays.find(
      (d) => (c.workDayId && d.id === c.workDayId) || (d.memberId === c.memberId && d.date === c.date),
    );
    const entry = day?.entries.find((e) => e.id === c.entryId);
    if (entry) return `رکورد هدف: ${ENTRY_TYPE_LABELS[entry.type]} ${formatTimeShort(entry.at)}`;
    // رکورد پس از ابطال حذف شده؛ سابقه از نسخهٔ ثبت‌شده در درخواست خوانده می‌شود.
    if (c.targetEntryType && c.targetEntryAt) {
      return `رکورد هدف: ${ENTRY_TYPE_LABELS[c.targetEntryType]} ${formatTimeShort(c.targetEntryAt)}`;
    }
    return null;
  };

  const tabOptions: Array<{ value: HrTab; label: string; icon: typeof Clock; count?: string }> = [
    { value: 'my-day', label: 'روز کاری من', icon: Clock },
    {
      value: 'leaves',
      label: 'مرخصی‌ها',
      icon: CalendarOff,
      count: toPersianDigits(leaveRequests.filter((l) => l.status === 'pending' || l.status === 'draft').length || leaveRequests.length),
    },
    {
      value: 'corrections',
      label: 'اصلاح / ابطال تردد',
      icon: PencilLine,
      count: toPersianDigits(corrections.filter((c) => c.status === 'pending').length || corrections.length),
    },
    ...(isAdmin
      ? [
          {
            value: 'team' as const,
            label: 'کارتابل مدیریت',
            icon: ShieldCheck,
            count: overview.totalPendingApprovals ? toPersianDigits(overview.totalPendingApprovals) : undefined,
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        icon={UserCheck}
        title="منابع انسانی و حضور و غیاب"
        subtitle={
          <>
            {overview.todayLabel}
            {me ? ` · ${me.name}${me.title ? ` (${me.title})` : ''}` : ''}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/calendar"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-sm font-semibold text-fg transition-colors hover:border-accent hover:text-accent"
            >
              <CalendarDays className="size-4 text-accent" aria-hidden />
              تقویم یکپارچه
            </Link>
            {canEdit && me ? (
              <>
                <Button variant="secondary" icon={PencilLine} onClick={() => openCorrectionForDate(todayIso)}>
                  اصلاح / ابطال تردد
                </Button>
                <Button variant="primary" icon={CalendarPlus} onClick={openNewLeave}>
                  ثبت مرخصی
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <div className="mb-5">
        <Segmented<HrTab> label="بخش‌های منابع انسانی" value={tab} onChange={switchTab} options={tabOptions} />
      </div>

      {/* تب ۱: روز کاری و پروفایل شخصی همکار (بخش ۵ و ۷ PRD) */}
      {tab === 'my-day' ? (
        <div className="flex flex-col gap-5">
          <AttendanceCard onRequestCorrection={canEdit && me ? openCorrectionForDate : undefined} />

          {me ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                compact
                icon={Briefcase}
                label="سمت و بخش"
                value={<span className="text-base">{me.title || 'تعیین نشده'}</span>}
                hint={me.department || 'بخش ثبت نشده'}
                tone="accent"
              />
              <Stat
                compact
                icon={UserCheck}
                label="نوع و وضعیت همکاری"
                value={<span className="text-base">{me.cooperationType || 'ثبت نشده'}</span>}
                hint={me.employmentStatus || 'فعال'}
                tone="ok"
              />
              <Stat
                compact
                icon={Clock}
                label="برنامهٔ ساعت کاری"
                value={<span className="text-base">{summarizeWeeklySchedule(me.weeklySchedule ?? [])}</span>}
                hint={
                  <Link href={`/members/${encodeURIComponent(me.id)}`} className="font-semibold text-accent hover:underline">
                    مشاهدهٔ پروندهٔ کامل
                  </Link>
                }
                tone="info"
              />
              <Stat
                compact
                icon={ListTodo}
                label="اقدام‌های باز من"
                value={toPersianDigits(myOpenActions.length)}
                hint={`${toPersianDigits(myProjects.length)} پروژهٔ فعال`}
                tone={myOpenActions.some((a) => a.deadline && a.deadline < todayIso) ? 'danger' : 'neutral'}
              />
            </div>
          ) : null}

          {me ? (
            <WeeklyHoursWidget member={me} workDays={workDays} leaveRequests={leaveRequests} />
          ) : null}

          <div className="grid gap-5 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <Section title="تقویم حضور و مرخصی من" icon={CalendarDays}>
                {me ? (
                  <AttendanceCalendar
                    memberId={me.id}
                    workDays={workDays}
                    leaveRequests={leaveRequests}
                    corrections={corrections}
                    onSelectCorrectionDate={canEdit ? openCorrectionForDate : undefined}
                    onDirectEditDate={isAdmin ? (d) => setMgrEdit({ memberId: me.id, date: d }) : undefined}
                  />
                ) : (
                  <EmptyState art="calendar" title="عضو متناظر پیدا نشد" text="پس از اتصال حساب شما به عضو تیم، تقویم حضور اینجا دیده می‌شود." />
                )}
              </Section>
            </div>

            <div className="flex flex-col gap-5 xl:col-span-5">
              {/* اقدامات باز من با تغییر وضعیت سریع (بخش ۷.۳ و ۱۰.۳ PRD) */}
              <Section title="اقدامات باز من" icon={ListTodo} count={toPersianDigits(myOpenActions.length)}>
                {myOpenActions.length === 0 ? (
                  <EmptyState art="alerts" title="اقدام بازی ندارید" text="اقدام‌هایی که مسئول آن‌ها هستید اینجا دیده می‌شوند." />
                ) : (
                  <ul className="flex flex-col divide-y divide-line" data-testid="my-open-actions">
                    {myOpenActions.slice(0, 10).map((a) => {
                      const overdue = Boolean(a.deadline && a.deadline < todayIso);
                      const inProgress = a.status === 'in-progress';
                      return (
                        <li key={a.id} className="flex items-start gap-2.5 py-2.5">
                          {canEdit ? (
                            <button
                              type="button"
                              aria-label={`انجام شد: ${a.title}`}
                              title="ثبت به‌عنوان انجام‌شده"
                              onClick={() => setMyActionStatus(a.projectId, a.id, 'done')}
                              className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-ok-soft hover:text-ok"
                            >
                              <Circle className="size-4" aria-hidden />
                            </button>
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/projects/${encodeURIComponent(a.projectId)}?tab=actions`}
                              className="block whitespace-normal break-words text-sm font-bold hover:text-accent"
                            >
                              {a.title}
                            </Link>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                              <span>{a.projectName}</span>
                              {canEdit ? (
                                <button
                                  type="button"
                                  title="تغییر سریع وضعیت بین باز و در حال انجام"
                                  onClick={() =>
                                    setMyActionStatus(a.projectId, a.id, inProgress ? 'open' : 'in-progress')
                                  }
                                  className={cx(
                                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors',
                                    inProgress
                                      ? 'bg-info-soft text-info hover:bg-surface-2'
                                      : 'bg-surface-2 text-muted hover:bg-info-soft hover:text-info',
                                  )}
                                >
                                  <Play className="size-2.5" aria-hidden />
                                  {ACTION_STATUS_LABELS[a.status]}
                                </button>
                              ) : (
                                <Badge tone={inProgress ? 'info' : 'neutral'}>{ACTION_STATUS_LABELS[a.status]}</Badge>
                              )}
                            </div>
                          </div>
                          <Badge tone={overdue ? 'danger' : a.deadline ? 'neutral' : 'warn'}>
                            {a.deadline ? formatJalaliHuman(a.deadline) : 'بدون ددلاین'}
                          </Badge>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {myCompletedTodayActions.length > 0 ? (
                  <details className="mt-3 rounded-2xl border border-line bg-surface-2/40 p-2.5 text-xs">
                    <summary className="flex cursor-pointer items-center gap-1.5 font-semibold text-ok">
                      <CheckCircle2 className="size-3.5" aria-hidden />
                      {toPersianDigits(myCompletedTodayActions.length)} اقدام امروز انجام شد
                    </summary>
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {myCompletedTodayActions.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-2">
                          <span className="min-w-0 whitespace-normal break-words text-muted line-through">
                            {a.title} ({a.projectName})
                          </span>
                          {canEdit ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={RotateCcw}
                              onClick={() => setMyActionStatus(a.projectId, a.id, 'open')}
                            >
                              بازگردانی
                            </Button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </Section>

              {/* خلاصهٔ مرخصی‌های در انتظار و نزدیک (بخش ۷.۲ PRD) */}
              <Section
                title="مرخصی‌های در انتظار و نزدیک"
                icon={CalendarOff}
                count={toPersianDigits(myUpcomingAndPendingLeaves.length)}
                actions={
                  <button
                    type="button"
                    onClick={() => switchTab('leaves')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                  >
                    همهٔ مرخصی‌ها
                    <ArrowLeft className="size-3.5" aria-hidden />
                  </button>
                }
              >
                {myUpcomingAndPendingLeaves.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted">
                    درخواست مرخصی در انتظار یا مرخصی تأییدشدهٔ نزدیکی ندارید.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2" data-testid="my-upcoming-leaves">
                    {myUpcomingAndPendingLeaves.slice(0, 5).map((l) => (
                      <li key={l.id} className="rounded-2xl border border-line bg-surface-2/40 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <b className="text-sm">{l.leaveType}</b>
                            <div className="text-xs text-muted">
                              {formatJalaliHuman(l.fromDate)}
                              {l.toDate !== l.fromDate ? ` تا ${formatJalaliHuman(l.toDate)}` : ''} · {leaveDurationLabel(l)}
                            </div>
                          </div>
                          <Badge tone={LEAVE_TONE[l.status]}>{LEAVE_STATUS_LABELS[l.status]}</Badge>
                        </div>
                        {l.status === 'draft' && canEdit ? (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <Button size="sm" variant="primary" icon={Send} onClick={() => submitDraftLeave(l)}>
                              ارسال برای تأیید
                            </Button>
                            <Button size="sm" variant="secondary" icon={FileEdit} onClick={() => openEditDraftLeave(l)}>
                              ویرایش پیش‌نویس
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </Section>


              {/* دسترسی‌های من از گاوصندوق (بخش ۷.۲ و ۱۳.۴ PRD) */}
              <Section
                title="دسترسی‌های من (گاوصندوق)"
                icon={KeyRound}
                count={toPersianDigits((workspace.vaultCredentials ?? []).length)}
                actions={
                  <Link href="/vault" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                    باز کردن گاوصندوق
                    <ArrowLeft className="size-3.5" aria-hidden />
                  </Link>
                }
              >
                {(workspace.vaultCredentials ?? []).length === 0 ? (
                  <p className="py-2 text-center text-xs text-muted">
                    اعتبارنامه‌ای به شما تخصیص داده نشده است.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {(workspace.vaultCredentials ?? []).slice(0, 4).map((c) => (
                      <li key={c.id}>
                        <Link
                          href="/vault"
                          className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/40 px-3 py-2.5 text-xs hover:border-accent"
                        >
                          <span className="min-w-0">
                            <b className="block whitespace-normal break-words text-sm text-fg">{c.title}</b>
                            <span className="text-muted">{c.kind}</span>
                          </span>
                          <span dir="ltr" className="font-mono text-muted">••••••••</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="پروژه‌های من" icon={FolderKanban} count={toPersianDigits(myProjects.length)}>
                {myProjects.length === 0 ? (
                  <EmptyState art="projects" title="پروژهٔ فعالی ندارید" text="پروژه‌هایی که مالک یا مدیر فنی آن‌ها هستید اینجا می‌آیند." />
                ) : (
                  <ul className="flex flex-col gap-2">
                    {myProjects.map((p) => (
                      <li key={p.id}>
                        <Link
                          href={`/projects/${encodeURIComponent(p.id)}`}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/40 p-3 hover:border-accent"
                        >
                          <div className="min-w-0">
                            <b className="block whitespace-normal break-words text-sm">{p.name}</b>
                            <small className="text-xs text-muted">{p.code}</small>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Badge tone="accent">{refersTo(p.owner, keys) ? 'مالک' : 'مدیر فنی'}</Badge>
                            <Badge tone="neutral">{stageLabel(p.stage)}</Badge>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            </div>
          </div>
        </div>
      ) : null}

      {/* تب ۲: مرخصی‌ها (بخش ۶ PRD، شامل پیش‌نویس) */}
      {tab === 'leaves' ? (
        <Section
          title={isAdmin ? 'همهٔ درخواست‌های مرخصی' : 'مرخصی‌های من'}
          icon={CalendarOff}
          count={toPersianDigits(visibleLeaves.length)}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Segmented<LeaveFilter>
                label="فیلتر وضعیت مرخصی"
                value={leaveFilter}
                onChange={setLeaveFilter}
                options={[
                  { value: 'all', label: 'همه' },
                  { value: 'draft', label: 'پیش‌نویس' },
                  { value: 'pending', label: 'در انتظار' },
                  { value: 'approved', label: 'تأییدشده' },
                  { value: 'rejected', label: 'ردشده' },
                ]}
              />
              {canEdit && me ? (
                <Button variant="primary" size="sm" icon={CalendarPlus} onClick={openNewLeave}>
                  درخواست جدید
                </Button>
              ) : null}
            </div>
          }
        >
          {visibleLeaves.length === 0 ? (
            <EmptyState
              art="calendar"
              title="درخواست مرخصی‌ای ثبت نشده است"
              text="برای ثبت مرخصی روزانه یا ساعتی (یا ذخیره به‌عنوان پیش‌نویس) از دکمهٔ «ثبت مرخصی» استفاده کنید."
            />
          ) : isMobile ? (
            <ul className="flex flex-col gap-3">
              {visibleLeaves.map((leave) => {
                const overlaps = findLeaveAttendanceOverlaps(leave, workDays);
                const isOwn = Boolean(me && leave.memberId === me.id);
                const canEditDraft = leave.status === 'draft' && canEdit && (isOwn || isAdmin);
                const canCancel =
                  (isOwn && (leave.status === 'pending' || leave.status === 'draft')) ||
                  (isAdmin && (leave.status === 'pending' || leave.status === 'approved' || leave.status === 'draft'));
                return (
                  <li key={leave.id} className="rounded-2xl border border-line bg-surface-2/40 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <b className="text-sm">{memberName(leave.memberId)}</b>
                        <div className="text-xs text-muted">
                          {leave.leaveType} · {leaveDurationLabel(leave)}
                        </div>
                      </div>
                      <Badge tone={LEAVE_TONE[leave.status]}>{LEAVE_STATUS_LABELS[leave.status]}</Badge>
                    </div>
                    <div className="mt-2 text-xs text-muted">
                      از {formatJalaliHuman(leave.fromDate)} تا {formatJalaliHuman(leave.toDate)}
                    </div>
                    {leave.memberNote ? <p className="mt-1.5 text-xs">{leave.memberNote}</p> : null}
                    {leave.managerNote ? (
                      <p className="mt-1.5 rounded-xl bg-surface p-2 text-xs text-danger">
                        توضیح مدیریت: {leave.managerNote}
                      </p>
                    ) : null}
                    {overlaps.length > 0 ? (
                      <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-warn">
                        <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                        هم‌پوشانی با حضور ثبت‌شده ({toPersianDigits(overlaps.length)} روز)
                      </p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {canEditDraft ? (
                        <>
                          <Button size="sm" variant="primary" icon={Send} onClick={() => submitDraftLeave(leave)}>
                            ارسال برای تأیید
                          </Button>
                          <Button size="sm" variant="secondary" icon={FileEdit} onClick={() => openEditDraftLeave(leave)}>
                            ویرایش
                          </Button>
                        </>
                      ) : null}
                      {isAdmin && leave.status === 'pending' ? (
                        <>
                          <Button size="sm" variant="primary" icon={Check} onClick={() => approveLeave(leave)}>
                            تأیید
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            icon={X}
                            onClick={() => {
                              setRejectTarget({ kind: 'leave', id: leave.id, title: `رد مرخصی ${memberName(leave.memberId)}` });
                              setRejectNote('');
                              setRejectError('');
                            }}
                          >
                            رد
                          </Button>
                        </>
                      ) : null}
                      {canCancel ? (
                        <Button size="sm" variant="secondary" onClick={() => cancelLeave(leave)}>
                          لغو درخواست
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-line">
              <table className="w-full text-right text-sm">
                <thead className="bg-surface-2 text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2.5">همکار</th>
                    <th className="px-3 py-2.5">نوع</th>
                    <th className="px-3 py-2.5">بازه و مدت</th>
                    <th className="px-3 py-2.5">توضیحات</th>
                    <th className="px-3 py-2.5">وضعیت</th>
                    <th className="px-3 py-2.5">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleLeaves.map((leave) => {
                    const overlaps = findLeaveAttendanceOverlaps(leave, workDays);
                    const isOwn = Boolean(me && leave.memberId === me.id);
                    const canEditDraft = leave.status === 'draft' && canEdit && (isOwn || isAdmin);
                    const canCancel =
                      (isOwn && (leave.status === 'pending' || leave.status === 'draft')) ||
                      (isAdmin && (leave.status === 'pending' || leave.status === 'approved' || leave.status === 'draft'));
                    return (
                      <tr key={leave.id} className="hover:bg-surface-2/40">
                        <td className="px-3 py-3 font-semibold">{memberName(leave.memberId)}</td>
                        <td className="px-3 py-3">{leave.leaveType}</td>
                        <td className="px-3 py-3 text-xs">
                          <div>
                            {formatJalaliHuman(leave.fromDate)}
                            {leave.toDate !== leave.fromDate ? ` تا ${formatJalaliHuman(leave.toDate)}` : ''}
                          </div>
                          <div className="text-muted">{leaveDurationLabel(leave)}</div>
                          {overlaps.length > 0 ? (
                            <span className="mt-1 inline-flex items-center gap-1 font-semibold text-warn">
                              <AlertTriangle className="size-3.5" aria-hidden />
                              هم‌پوشانی حضور
                            </span>
                          ) : null}
                        </td>
                        <td className="max-w-xs px-3 py-3 text-xs">
                          {leave.memberNote ? <p>{leave.memberNote}</p> : <span className="text-muted">—</span>}
                          {leave.managerNote ? (
                            <p className="mt-1 font-medium text-danger">مدیریت: {leave.managerNote}</p>
                          ) : null}
                        </td>
                        <td className="px-3 py-3">
                          <Badge tone={LEAVE_TONE[leave.status]}>{LEAVE_STATUS_LABELS[leave.status]}</Badge>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {canEditDraft ? (
                              <>
                                <Button size="sm" variant="primary" icon={Send} onClick={() => submitDraftLeave(leave)}>
                                  ارسال
                                </Button>
                                <Button size="sm" variant="secondary" icon={FileEdit} onClick={() => openEditDraftLeave(leave)}>
                                  ویرایش
                                </Button>
                              </>
                            ) : null}
                            {isAdmin && leave.status === 'pending' ? (
                              <>
                                <Button size="sm" variant="primary" icon={Check} onClick={() => approveLeave(leave)}>
                                  تأیید
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  icon={X}
                                  onClick={() => {
                                    setRejectTarget({
                                      kind: 'leave',
                                      id: leave.id,
                                      title: `رد مرخصی ${memberName(leave.memberId)}`,
                                    });
                                    setRejectNote('');
                                    setRejectError('');
                                  }}
                                >
                                  رد
                                </Button>
                              </>
                            ) : null}
                            {canCancel ? (
                              <Button size="sm" variant="ghost" onClick={() => cancelLeave(leave)}>
                                لغو
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      ) : null}

      {/* تب ۳: درخواست‌های اصلاح تردد (بخش ۵.۴ PRD) */}
      {tab === 'corrections' ? (
        <Section
          title={isAdmin ? 'همهٔ درخواست‌های اصلاح / ابطال تردد' : 'درخواست‌های اصلاح / ابطال تردد من'}
          icon={PencilLine}
          count={toPersianDigits(sortedCorrections.length)}
          actions={
            canEdit && me ? (
              <Button variant="primary" size="sm" icon={PencilLine} onClick={() => openCorrectionForDate(todayIso)}>
                درخواست اصلاح / ابطال جدید
              </Button>
            ) : null
          }
        >
          {sortedCorrections.length === 0 ? (
            <EmptyState
              art="alerts"
              title="درخواست اصلاح یا ابطال ترددی ثبت نشده است"
              text="اگر زمان ورود یا خروج اشتباه ثبت شده، یا ترددی به‌اشتباه ثبت شده، از دکمهٔ «درخواست اصلاح / ابطال جدید» اقدام کنید."
            />
          ) : (
            <ul className="flex flex-col gap-3">
              {sortedCorrections.map((c) => {
                const targetEntryLabel = correctionEntrySummary(c);
                return (
                  <li key={c.id} className="rounded-2xl border border-line bg-surface-2/40 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <b className="text-sm">{memberName(c.memberId)}</b>
                          <Badge tone="neutral">{formatJalaliHuman(c.date)}</Badge>
                          <Badge tone={correctionKindOf(c) === 'cancellation' ? 'danger' : 'info'}>{CORRECTION_KIND_LABELS[correctionKindOf(c)]}</Badge>
                          {targetEntryLabel ? <Badge tone="accent">{targetEntryLabel}</Badge> : null}
                          {c.proposedCheckIn ? <Badge tone="ok">ورود پیشنهادی: {formatTimeShort(c.proposedCheckIn)}</Badge> : null}
                          {c.proposedCheckOut ? <Badge tone="info">خروج پیشنهادی: {formatTimeShort(c.proposedCheckOut)}</Badge> : null}
                        </div>
                        <p className="mt-2 text-sm text-fg">{c.description}</p>
                        {c.managerNote ? (
                          <p className="mt-1.5 text-xs font-medium text-danger">توضیح مدیریت: {c.managerNote}</p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={CORR_TONE[c.status]}>{CORRECTION_STATUS_LABELS[c.status]}</Badge>
                        {isAdmin && c.status === 'pending' ? (
                          <>
                            <Button size="sm" variant="primary" icon={Check} onClick={() => approveCorrection(c)}>
                              {correctionKindOf(c) === 'cancellation' ? 'تأیید و ابطال' : 'تأیید و اعمال'}
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              icon={X}
                              onClick={() => {
                                setRejectTarget({
                                  kind: 'correction',
                                  id: c.id,
                                  title: `رد ${CORRECTION_KIND_LABELS[correctionKindOf(c)]} ${memberName(c.memberId)}`,
                                });
                                setRejectNote('');
                                setRejectError('');
                              }}
                            >
                              رد
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      ) : null}

      {/* تب ۴: کارتابل مدیریت (بخش ۸ PRD + ابزار اصلاح مستقیم مدیریت) */}
      {tab === 'team' && isAdmin ? (
        <div className="flex flex-col gap-5" data-testid="hr-manager-panel">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <Stat compact icon={CheckCircle2} label="ورود امروز" value={toPersianDigits(overview.checkedInTodayCount)} hint={`از ${toPersianDigits(overview.activeMembersCount)} فعال`} tone="ok" />
            <Stat compact icon={Clock} label="در حال کار" value={toPersianDigits(overview.currentlyWorkingCount)} hint="دارای ورود باز" tone="info" />
            <Stat compact icon={Users} label="بدون ورود امروز" value={toPersianDigits(overview.notCheckedInTodayCount)} tone={overview.notCheckedInTodayCount ? 'warn' : 'ok'} />
            <Stat compact icon={CalendarOff} label="در مرخصی امروز" value={toPersianDigits(overview.onLeaveTodayCount)} tone="neutral" />
            <Stat compact icon={AlertTriangle} label="روزهای ناقص" value={toPersianDigits(overview.incompleteDaysCount)} hint="بدون گزارش/خروج" tone={overview.incompleteDaysCount ? 'danger' : 'ok'} />
            <Stat compact icon={ClipboardCheck} label="در انتظار تأیید" value={toPersianDigits(overview.totalPendingApprovals)} hint={`${toPersianDigits(overview.pendingLeavesCount)} مرخصی · ${toPersianDigits(overview.pendingCorrectionsCount)} تردد`} tone={overview.totalPendingApprovals ? 'accent' : 'ok'} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Section
              title="مرخصی‌های در انتظار تأیید"
              icon={CalendarOff}
              count={toPersianDigits(pendingLeaves.length)}
              actions={
                pendingLeaves.length > 1 ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setSelectedLeaveIds(
                        selectedLeaveIds.length === pendingLeaves.length ? [] : pendingLeaves.map((l) => l.id),
                      )
                    }
                  >
                    {selectedLeaveIds.length === pendingLeaves.length ? 'لغو انتخاب همه' : 'انتخاب همه'}
                  </Button>
                ) : null
              }
            >
              <BulkActionBar
                count={selectedLeaveIds.filter((id) => pendingLeaves.some((l) => l.id === id)).length}
                onClear={() => setSelectedLeaveIds([])}
              >
                <Button size="sm" variant="primary" icon={Check} onClick={bulkApproveLeaves}>
                  تأیید یکجا
                </Button>
              </BulkActionBar>
              {pendingLeaves.length === 0 ? (
                <EmptyState art="alerts" title="درخواست مرخصی منتظری نیست" />
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {pendingLeaves.map((leave) => {
                    const overlaps = findLeaveAttendanceOverlaps(leave, workDays);
                    const checked = selectedLeaveIds.includes(leave.id);
                    return (
                      <li
                        key={leave.id}
                        className={cx(
                          'rounded-2xl border p-3.5 transition-colors',
                          checked ? 'border-accent bg-accent-soft/25' : 'border-line bg-surface-2/40',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <input
                              id={`sel-leave-${leave.id}`}
                              name={`selLeave-${leave.id}`}
                              type="checkbox"
                              aria-label={`انتخاب مرخصی ${memberName(leave.memberId)}`}
                              checked={checked}
                              onChange={() => toggleSelectLeave(leave.id)}
                              className="mt-1 size-4 accent-[var(--accent)]"
                            />
                            <div>
                              <b className="text-sm">{memberName(leave.memberId)}</b>
                              <div className="text-xs text-muted">
                                {leave.leaveType} · {formatJalaliHuman(leave.fromDate)}
                                {leave.toDate !== leave.fromDate ? ` تا ${formatJalaliHuman(leave.toDate)}` : ''} ({leaveDurationLabel(leave)})
                              </div>
                            </div>
                          </div>
                          <Badge tone="warn">در انتظار</Badge>
                        </div>
                        {leave.memberNote ? <p className="mt-1.5 text-xs">{leave.memberNote}</p> : null}
                        {overlaps.length > 0 ? (
                          <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-warn">
                            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                            هشدار هم‌پوشانی با حضور ثبت‌شده ({overlaps.map((d) => formatJalaliHuman(d)).join('، ')})
                          </p>
                        ) : null}
                        <div className="mt-3 flex gap-2">
                          <Button size="sm" variant="primary" icon={Check} onClick={() => approveLeave(leave)}>
                            تأیید مرخصی
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            icon={X}
                            onClick={() => {
                              setRejectTarget({ kind: 'leave', id: leave.id, title: `رد مرخصی ${memberName(leave.memberId)}` });
                              setRejectNote('');
                              setRejectError('');
                            }}
                          >
                            رد با توضیح
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>

            <Section title="اصلاح / ابطال ترددهای در انتظار تأیید" icon={PencilLine} count={toPersianDigits(pendingCorrections.length)}>
              {pendingCorrections.length === 0 ? (
                <EmptyState art="alerts" title="درخواست اصلاح یا ابطال تردد منتظری نیست" />
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {pendingCorrections.map((c) => {
                    const targetEntryLabel = correctionEntrySummary(c);
                    return (
                      <li key={c.id} className="rounded-2xl border border-line bg-surface-2/40 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <b className="text-sm">{memberName(c.memberId)}</b>
                          <Badge tone="neutral">{formatJalaliHuman(c.date)}</Badge>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <Badge tone={correctionKindOf(c) === 'cancellation' ? 'danger' : 'info'}>{CORRECTION_KIND_LABELS[correctionKindOf(c)]}</Badge>
                          {targetEntryLabel ? <Badge tone="accent">{targetEntryLabel}</Badge> : null}
                          {c.proposedCheckIn ? <Badge tone="ok">ورود: {formatTimeShort(c.proposedCheckIn)}</Badge> : null}
                          {c.proposedCheckOut ? <Badge tone="info">خروج: {formatTimeShort(c.proposedCheckOut)}</Badge> : null}
                        </div>
                        <p className="mt-1.5 text-xs">{c.description}</p>
                        <div className="mt-3 flex gap-2">
                          <Button size="sm" variant="primary" icon={Check} onClick={() => approveCorrection(c)}>
                            {correctionKindOf(c) === 'cancellation' ? 'تأیید و ابطال تردد' : 'تأیید و اعمال روی تردد'}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            icon={X}
                            onClick={() => {
                              setRejectTarget({ kind: 'correction', id: c.id, title: `رد ${CORRECTION_KIND_LABELS[correctionKindOf(c)]} ${memberName(c.memberId)}` });
                              setRejectNote('');
                              setRejectError('');
                            }}
                          >
                            رد با توضیح
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>
          </div>

          <Section
            title="وضعیت حضور و گزارش‌های پایان روز تیم"
            icon={Users}
            actions={
              <Segmented<'today' | 'incomplete'>
                label="فیلتر نمای تیم"
                value={teamFilter}
                onChange={setTeamFilter}
                options={[
                  { value: 'today', label: 'وضعیت امروز', count: toPersianDigits(activeMembers.length) },
                  { value: 'incomplete', label: 'روزهای ناقص گذشته', count: toPersianDigits(incompleteWorkDays.length) },
                ]}
              />
            }
          >
            {teamFilter === 'today' ? (
              activeMembers.length === 0 ? (
                <EmptyState art="people" title="همکار فعالی ثبت نشده است" text="از صفحهٔ اعضا همکاران تیم را اضافه کنید." />
              ) : (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {activeMembers.map((m) => {
                    const wd = workDays.find((d) => d.memberId === m.id && d.date === todayIso);
                    const openIn = getOpenCheckIn(wd);
                    const st = wd ? effectiveWorkDayStatus(wd, todayIso) : null;
                    const dur = wd ? computeWorkDayDurationSeconds(wd, openIn ? nowTehranIsoSeconds() : undefined) : 0;
                    return (
                      <div key={m.id} className="rounded-2xl border border-line bg-surface-2/40 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Link href={`/members/${encodeURIComponent(m.id)}`} className="font-bold hover:text-accent">
                              {m.name}
                            </Link>
                            <div className="whitespace-normal break-words text-xs text-muted">
                              {m.title || 'بدون سمت'}
                              {m.cooperationType ? ` · ${m.cooperationType}` : ''}
                            </div>
                          </div>
                          <Badge tone={openIn ? 'ok' : st === 'closed' ? 'info' : wd ? 'warn' : 'neutral'}>
                            {openIn ? 'در حال کار' : st ? WORK_DAY_STATUS_LABELS[st] : 'بدون ورود'}
                          </Badge>
                        </div>
                        {wd ? (
                          <div className="mt-2.5 flex flex-col gap-1.5 text-xs">
                            <div className="text-muted">جمع امروز: {formatDurationHuman(dur)}</div>
                            {wd.eodReport ? (
                              <details className="rounded-xl bg-surface p-2">
                                <summary className="flex cursor-pointer items-center gap-1 font-semibold text-accent">
                                  <FileText className="size-3.5" aria-hidden />
                                  مشاهدهٔ گزارش پایان روز
                                </summary>
                                <p className="mt-1.5 whitespace-pre-wrap text-muted">{wd.eodReport}</p>
                              </details>
                            ) : null}
                          </div>
                        ) : null}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={ShieldCheck}
                            onClick={() => setMgrEdit({ memberId: m.id, date: todayIso })}
                          >
                            ثبت / اصلاح تردد
                          </Button>
                          <Link href={`/members/${encodeURIComponent(m.id)}`} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                            پرونده
                            <ArrowLeft className="size-3.5" aria-hidden />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : incompleteWorkDays.length === 0 ? (
              <EmptyState art="alerts" title="روز کاری ناقصی وجود ندارد" text="همهٔ روزهای کاری گذشته با خروج و گزارش پایان روز بسته شده‌اند." />
            ) : (
              <ul className="flex flex-col gap-2.5">
                {incompleteWorkDays.map((wd) => (
                  <li key={wd.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-danger/30 bg-danger-soft/30 p-3">
                    <div>
                      <b className="text-sm">{memberName(wd.memberId)}</b>
                      <span className="mx-2 text-xs text-muted">{formatJalaliHuman(wd.date)}</span>
                      <div className="mt-1 text-xs text-muted">
                        {getOpenCheckIn(wd) ? 'خروج ثبت نشده' : 'گزارش پایان روز ثبت نشده'} · {toPersianDigits(wd.entries.length)} تردد
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        icon={ShieldCheck}
                        onClick={() => setMgrEdit({ memberId: wd.memberId, date: wd.date })}
                      >
                        تکمیل / اصلاح مستقیم
                      </Button>
                      <Link
                        href={`/members/${encodeURIComponent(wd.memberId)}?tab=attendance`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                      >
                        پرونده
                        <ArrowLeft className="size-3.5" aria-hidden />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      ) : null}

      {me ? (
        <>
          <LeaveDialog
            key={`${editingLeave?.id ?? 'new'}-${leaveModalOpen ? 'open' : 'closed'}`}
            open={leaveModalOpen}
            onClose={() => {
              setLeaveModalOpen(false);
              setEditingLeave(null);
            }}
            targetMemberId={me.id}
            editingLeave={editingLeave}
          />
          <CorrectionDialog
            key={`${corrInitialDate ?? ''}-${corrModalOpen ? 'open' : 'closed'}`}
            open={corrModalOpen}
            onClose={() => setCorrModalOpen(false)}
            targetMemberId={me.id}
            initialDate={corrInitialDate}
          />
        </>
      ) : null}

      {isAdmin && mgrEdit ? (
        <ManagerAttendanceDialog
          key={`${mgrEdit.memberId}-${mgrEdit.date}`}
          open={Boolean(mgrEdit)}
          onClose={() => setMgrEdit(null)}
          memberId={mgrEdit.memberId}
          initialDate={mgrEdit.date}
        />
      ) : null}

      <Dialog
        open={Boolean(rejectTarget)}
        title={rejectTarget?.title ?? 'رد درخواست'}
        onClose={() => setRejectTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>
              انصراف
            </Button>
            <Button variant="danger" icon={X} onClick={submitReject}>
              ثبت رد درخواست
            </Button>
          </>
        }
      >
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submitReject();
          }}
        >
          <Field label="توضیح مدیریت (الزامی) *" htmlFor="reject-manager-note" error={rejectError}>
            <textarea
              id="reject-manager-note"
              name="managerNote"
              rows={3}
              className="field resize-y"
              aria-invalid={Boolean(rejectError) || undefined}
              placeholder="علت رد درخواست را برای همکار بنویسید…"
              value={rejectNote}
              onChange={(e) => {
                setRejectNote(e.target.value);
                if (rejectError) setRejectError('');
              }}
            />
          </Field>
        </form>
      </Dialog>
    </>
  );
}
