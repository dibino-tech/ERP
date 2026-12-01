'use client';

import type { ReactNode } from 'react';
import { Briefcase, Clock, FolderKanban, ListTodo, UserCheck } from 'lucide-react';
import { HEALTH_LABELS } from '../../dashboard';
import type { ProjectHealth, ProjectRow } from '../../dashboard';
import {
  effectiveWorkDayStatus,
  formatTimeShort,
  getOpenCheckIn,
  summarizeWeeklySchedule,
  WORK_DAY_STATUS_LABELS,
} from '../../hr-domain';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../jalali';
import { stageLabel, tarazLabel } from '../../labels';
import { HoverCard } from '../hover-card';
import { Badge } from '../primitives';
import type { Tone } from '../primitives';
import { useWorkspace } from '../workspace-context';

const HEALTH_TONE: Record<ProjectHealth, Tone> = {
  critical: 'danger',
  'at-risk': 'warn',
  healthy: 'ok',
  paused: 'neutral',
  done: 'info',
};

export function ProjectHoverCard({
  project,
  children,
}: {
  project: ProjectRow;
  children: ReactNode;
}) {
  const { memberName } = useWorkspace();
  return (
    <HoverCard
      width={300}
      trigger={children}
      content={
        <div className="flex flex-col gap-2.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-bold text-fg">
                <FolderKanban className="size-3.5 shrink-0 text-accent" aria-hidden />
                <span className="truncate">{project.name}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                <span dir="ltr">{project.code}</span> · {project.customer || 'بدون مشتری'}
              </div>
            </div>
            <Badge tone={HEALTH_TONE[project.health]}>{HEALTH_LABELS[project.health]}</Badge>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2/60 p-2">
            <div>
              <span className="block text-[10px] text-muted">مرحله</span>
              <b className="text-fg">{stageLabel(project.stage)}</b>
            </div>
            <div>
              <span className="block text-[10px] text-muted">مالک</span>
              <b className="text-fg">{project.owner ? memberName(project.owner) : '—'}</b>
            </div>
            <div>
              <span className="block text-[10px] text-muted">اقدام باز</span>
              <b className={project.overdueActions ? 'text-danger' : 'text-fg'}>
                {toPersianDigits(project.openActions)}
                {project.overdueActions ? ` (${toPersianDigits(project.overdueActions)} معوق)` : ''}
              </b>
            </div>
            <div>
              <span className="block text-[10px] text-muted">امتیاز اولویت</span>
              <b className="text-accent">{project.score === null ? '—' : toPersianDigits(project.score)}</b>
            </div>
          </div>

          {project.progress !== null ? (
            <div className="flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-accent" style={{ width: `${project.progress}%` }} />
              </div>
              <span className="text-[11px] font-bold text-muted">{toPersianDigits(project.progress)}٪</span>
            </div>
          ) : null}

          <div className="flex items-center justify-between text-[11px] text-muted">
            <span>{tarazLabel(project.orderStatus)}</span>
            {project.next?.date ? <span>موعد بعدی: {formatJalaliHuman(project.next.date)}</span> : null}
          </div>
        </div>
      }
    />
  );
}

export function MemberHoverCard({
  memberId,
  children,
}: {
  memberId: string;
  children: ReactNode;
}) {
  const { workspace } = useWorkspace();
  const member = workspace.members.find((m) => m.id === memberId || m.name === memberId);
  if (!member) return <>{children}</>;

  const todayIso = getTodayIsoTehran();
  const wd = (workspace.workDays ?? []).find((d) => d.memberId === member.id && d.date === todayIso);
  const openIn = getOpenCheckIn(wd);
  const st = wd ? effectiveWorkDayStatus(wd, todayIso) : null;
  const openActionsCount = workspace.projects
    .filter((p) => p.recordStatus === 'active')
    .reduce(
      (sum, p) =>
        sum +
        p.actions.filter(
          (a) => (a.status === 'open' || a.status === 'in-progress') && (a.assigneeId === member.id || a.assigneeId === member.name),
        ).length,
      0,
    );

  return (
    <HoverCard
      width={280}
      trigger={children}
      content={
        <div className="flex flex-col gap-2.5 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent">
              {member.name.slice(0, 1) || '؟'}
            </span>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-sm text-fg">{member.name}</b>
              <span className="block truncate text-[11px] text-muted">
                {member.title || 'سمت تعیین نشده'}
                {member.department ? ` · ${member.department}` : ''}
              </span>
            </div>
            <Badge tone={openIn ? 'ok' : st === 'closed' ? 'info' : 'neutral'}>
              {openIn ? 'در حال کار' : st ? WORK_DAY_STATUS_LABELS[st] : 'بدون ورود'}
            </Badge>
          </div>

          <div className="flex flex-col gap-1.5 rounded-xl bg-surface-2/60 p-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-muted">
                <UserCheck className="size-3.5" aria-hidden />
                وضعیت امروز:
              </span>
              <b className="text-fg">
                {openIn ? `ورود از ${formatTimeShort(openIn.at)}` : st ? WORK_DAY_STATUS_LABELS[st] : 'ورود ثبت نشده'}
              </b>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-muted">
                <Briefcase className="size-3.5" aria-hidden />
                نوع همکاری:
              </span>
              <b className="text-fg">{member.cooperationType || 'ثبت نشده'}</b>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-muted">
                <Clock className="size-3.5" aria-hidden />
                ساعت کاری:
              </span>
              <b className="text-fg">{summarizeWeeklySchedule(member.weeklySchedule ?? [])}</b>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-muted">
                <ListTodo className="size-3.5" aria-hidden />
                اقدام‌های باز:
              </span>
              <b className="text-accent">{toPersianDigits(openActionsCount)} مورد</b>
            </div>
          </div>
        </div>
      }
    />
  );
}
