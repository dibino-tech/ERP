'use client';

import { useMemo } from 'react';
import { Clock3 } from 'lucide-react';
import {
  calculateWeeklyScheduleHours,
  computeWorkDayDurationSeconds,
  formatDurationHuman,
} from '../../hr-domain';
import type { LeaveRequest, WorkDay } from '../../hr-domain';
import { getTodayIsoTehran, toPersianDigits } from '../../jalali';
import type { WorkspaceMember } from '../../types';
import { Badge, Section, Stat } from '../primitives';

function weekStartSaturday(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00+03:30`);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tehran', weekday: 'short' }).formatToParts(d);
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Sat';
  const map: Record<string, number> = { Sat: 0, Sun: 1, Mon: 2, Tue: 3, Wed: 4, Thu: 5, Fri: 6 };
  const idx = map[wd] ?? 0;
  d.setUTCDate(d.getUTCDate() - idx);
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function WeeklyHoursWidget({
  member,
  workDays,
  leaveRequests,
  title,
}: {
  member: WorkspaceMember;
  workDays: WorkDay[];
  leaveRequests: LeaveRequest[];
  title?: string;
}) {
  const today = getTodayIsoTehran();
  const start = weekStartSaturday(today);
  const end = addDays(start, 6);

  const stats = useMemo(() => {
    const days = workDays.filter((w) => w.memberId === member.id && w.date >= start && w.date <= end);
    const worked = days.reduce((sum, w) => sum + computeWorkDayDurationSeconds(w), 0);
    const planned = calculateWeeklyScheduleHours(member.weeklySchedule ?? []);
    const plannedSec = Math.round(planned * 3600);
    const leaveDays = leaveRequests.filter(
      (l) =>
        l.memberId === member.id &&
        l.status === 'approved' &&
        l.fromDate <= end &&
        l.toDate >= start,
    ).length;
    return { worked, plannedSec, leaveDays, dayCount: days.length };
  }, [workDays, leaveRequests, member, start, end]);

  return (
    <Section title={title ?? 'ساعات هفتهٔ جاری'} icon={Clock3} count={toPersianDigits(stats.dayCount)}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat compact icon={Clock3} label="حضور ثبت‌شده" value={formatDurationHuman(stats.worked)} tone="ok" />
        <Stat
          compact
          icon={Clock3}
          label="برنامهٔ هفتگی"
          value={formatDurationHuman(stats.plannedSec)}
          hint={member.weeklyCapacityHours != null ? `ظرفیت: ${toPersianDigits(member.weeklyCapacityHours)} ساعت` : undefined}
          tone="info"
        />
        <Stat
          compact
          icon={Clock3}
          label="مرخصی تأییدشده در هفته"
          value={toPersianDigits(stats.leaveDays)}
          tone={stats.leaveDays ? 'warn' : 'neutral'}
        />
      </div>
      <div className="mt-2">
        <Badge tone="neutral">
          از شنبه تا جمعه · {toPersianDigits(start.slice(5))} تا {toPersianDigits(end.slice(5))}
        </Badge>
      </div>
    </Section>
  );
}
