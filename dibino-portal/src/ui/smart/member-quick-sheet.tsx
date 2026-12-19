'use client';

import Link from 'next/link';
import { ArrowLeft, Briefcase, Clock, ListTodo, Mail, Phone, UserCheck, UserRoundCog } from 'lucide-react';
import {
  computeWorkDayDurationSeconds,
  effectiveWorkDayStatus,
  formatDurationHuman,
  formatTimeShort,
  getOpenCheckIn,
  nowTehranIsoSeconds,
  summarizeWeeklySchedule,
  WORK_DAY_STATUS_LABELS,
} from '../../hr-domain';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../jalali';
import { Sheet } from '../sheet';
import { Badge } from '../primitives';
import { useWorkspace } from '../workspace-context';

export function MemberQuickSheet({
  memberId,
  onClose,
}: {
  memberId: string | null;
  onClose: () => void;
}) {
  const { workspace } = useWorkspace();
  const member = memberId ? workspace.members.find((m) => m.id === memberId) ?? null : null;

  if (!member) return null;

  const todayIso = getTodayIsoTehran();
  const todayWd = (workspace.workDays ?? []).find((d) => d.memberId === member.id && d.date === todayIso);
  const openIn = getOpenCheckIn(todayWd);
  const st = todayWd ? effectiveWorkDayStatus(todayWd, todayIso) : null;
  const dur = todayWd ? computeWorkDayDurationSeconds(todayWd, openIn ? nowTehranIsoSeconds() : undefined) : 0;

  const openActions = workspace.projects
    .filter((p) => p.recordStatus === 'active')
    .flatMap((p) =>
      p.actions
        .filter((a) => (a.status === 'open' || a.status === 'in-progress') && (a.assigneeId === member.id || a.assigneeId === member.name))
        .map((a) => ({ ...a, projectId: p.id, projectName: p.name })),
    );

  return (
    <Sheet
      open={Boolean(member)}
      title={member.name}
      subtitle={`${member.title || 'سمت تعیین نشده'}${member.department ? ` · ${member.department}` : ''}`}
      onClose={onClose}
      footer={
        <Link
          href={`/members/${encodeURIComponent(member.id)}`}
          onClick={onClose}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-strong"
        >
          <UserRoundCog className="size-3.5" aria-hidden />
          باز کردن پروندهٔ کامل همکار
          <ArrowLeft className="size-3.5" aria-hidden />
        </Link>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={member.active ? 'ok' : 'danger'}>{member.employmentStatus || (member.active ? 'فعال' : 'غیرفعال')}</Badge>
          {member.cooperationType ? <Badge tone="info" icon={Briefcase}>{member.cooperationType}</Badge> : null}
          <Badge tone={openIn ? 'ok' : st === 'closed' ? 'info' : 'neutral'} icon={UserCheck}>
            {openIn ? `در حال کار (از ${formatTimeShort(openIn.at)})` : st ? WORK_DAY_STATUS_LABELS[st] : 'بدون ورود امروز'}
          </Badge>
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-line bg-surface-2/50 p-3.5 text-xs">
          <div>
            <dt className="text-muted">برنامهٔ هفتگی</dt>
            <dd className="mt-0.5 flex items-center gap-1 font-bold text-fg">
              <Clock className="size-3.5 text-accent" aria-hidden />
              {summarizeWeeklySchedule(member.weeklySchedule ?? [])}
            </dd>
          </div>
          <div>
            <dt className="text-muted">جمع حضور امروز</dt>
            <dd className="mt-0.5 font-bold text-fg">{dur > 0 ? formatDurationHuman(dur) : '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">ایمیل کاری</dt>
            <dd dir="ltr" className="mt-0.5 flex items-center justify-end gap-1 truncate font-semibold text-fg">
              <Mail className="size-3.5 shrink-0 text-muted" aria-hidden />
              {member.email || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-muted">تلفن</dt>
            <dd dir="ltr" className="mt-0.5 flex items-center justify-end gap-1 font-semibold text-fg">
              <Phone className="size-3.5 shrink-0 text-muted" aria-hidden />
              {member.phone || '—'}
            </dd>
          </div>
        </dl>

        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-fg">
            <ListTodo className="size-4 text-accent" aria-hidden />
            اقدام‌های باز ({toPersianDigits(openActions.length)})
          </h3>
          {openActions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line p-3 text-center text-xs text-muted">
              اقدام بازی به این همکار اختصاص نیافته است.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {openActions.slice(0, 6).map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/projects/${encodeURIComponent(a.projectId)}?tab=actions`}
                    onClick={onClose}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/40 px-3 py-2 text-xs hover:border-accent"
                  >
                    <div className="min-w-0">
                      <b className="block whitespace-normal break-words text-fg">{a.title}</b>
                      <span className="text-[11px] text-muted">{a.projectName}</span>
                    </div>
                    <Badge tone={a.deadline && a.deadline < todayIso ? 'danger' : 'neutral'}>
                      {a.deadline ? formatJalaliHuman(a.deadline) : 'بی‌ددلاین'}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Sheet>
  );
}
