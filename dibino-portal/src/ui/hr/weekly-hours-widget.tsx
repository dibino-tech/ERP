'use client';

import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Clock, TrendingDown, TrendingUp } from 'lucide-react';
import {
  buildWeeklyHoursSummary,
  formatDurationHuman,
  formatTimeShort,
  getOpenCheckIn,
  getPersianWeekdayIndex,
  nowTehranIsoSeconds,
} from '../../hr-domain';
import type { LeaveRequest, WeeklyDayState, WorkDay } from '../../hr-domain';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../jalali';
import type { WorkspaceMember } from '../../types';
import { Badge, cx, Section } from '../primitives';

function shortHours(minutes: number): string {
  if (minutes <= 0) return '۰';
  const h = Math.round((minutes / 60) * 10) / 10;
  return toPersianDigits(h);
}

function formatHoursColon(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return toPersianDigits(`${h}:${String(m).padStart(2, '0')}`);
}

const STATE_BAR_CLASS: Record<WeeklyDayState, string> = {
  working: 'bg-ok',
  closed: 'bg-accent bg-brand-vertical',
  incomplete: 'bg-danger',
  'on-leave': 'bg-warn',
  absent: 'bg-surface-2',
  upcoming: 'bg-surface-2',
  off: 'bg-surface-2/60',
};

const STATE_LABEL: Record<WeeklyDayState, string> = {
  working: 'در حال کار',
  closed: 'بسته‌شده',
  incomplete: 'روز ناقص',
  'on-leave': 'مرخصی تأییدشده',
  absent: 'بدون تردد',
  upcoming: 'پیش‌رو',
  off: 'تعطیل',
};

/**
 * ویجت ساعات کار هفتهٔ جاری در برابر شیفت برنامه‌ریزی‌شده (شنبه تا جمعه).
 */
export function WeeklyHoursWidget({
  member,
  workDays,
  leaveRequests,
  title = 'عملکرد ساعات هفتهٔ جاری',
  variant = 'default',
}: {
  member: WorkspaceMember;
  workDays: WorkDay[];
  leaveRequests: LeaveRequest[];
  title?: string;
  variant?: 'default' | 'clean';
}) {
  const todayIso = getTodayIsoTehran();
  const hasOpenToday = useMemo(
    () => Boolean(getOpenCheckIn(workDays.find((d) => d.memberId === member.id && d.date === todayIso))),
    [workDays, member.id, todayIso],
  );
  const [nowIso, setNowIso] = useState(() => nowTehranIsoSeconds());
  useEffect(() => {
    if (!hasOpenToday) return;
    const id = window.setInterval(() => setNowIso(nowTehranIsoSeconds()), 60_000);
    return () => window.clearInterval(id);
  }, [hasOpenToday]);

  const summary = useMemo(
    () => buildWeeklyHoursSummary(member, workDays, leaveRequests, todayIso, nowIso),
    [member, workDays, leaveRequests, todayIso, nowIso],
  );

  const maxDayMinutes = useMemo(
    () => Math.max(60, ...summary.days.map((d) => Math.max(d.plannedMinutes, d.workedMinutes))),
    [summary.days],
  );

  if (variant === 'clean') {
    const todayIdx = getPersianWeekdayIndex(todayIso);
    const todayShift = (member.weeklySchedule ?? []).find((d) => d.dayOfWeek === todayIdx)
      ?? (member.weeklySchedule ?? []).find((d) => d.working && d.startTime && d.endTime);
    const shiftPill =
      todayShift?.working && todayShift.startTime && todayShift.endTime
        ? `شیفت: ${formatTimeShort(todayShift.startTime)} تا ${formatTimeShort(todayShift.endTime)}`
        : null;

    return (
      <section className="card p-5" data-testid="weekly-hours-widget">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-fg">{title}</h2>
          {shiftPill ? (
            <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent">
              {shiftPill}
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {summary.days.map((d) => {
            const workedPct = d.workedMinutes > 0 ? Math.min(100, Math.max(12, Math.round((d.workedMinutes / maxDayMinutes) * 100))) : 0;
            const isHalfDay = d.state === 'upcoming' && d.plannedMinutes > 0 && d.plannedMinutes <= 300;
            const footerLabel =
              d.state === 'working'
                ? 'در حال کار'
                : d.state === 'on-leave'
                  ? 'مرخصی'
                  : d.workedMinutes > 0
                    ? formatHoursColon(d.workedMinutes)
                    : d.state === 'off'
                      ? 'تعطیل'
                      : isHalfDay
                        ? 'نیم‌روز'
                        : d.state === 'upcoming'
                          ? 'پیش‌رو'
                          : '—';

            return (
              <div
                key={d.date}
                title={`${d.weekdayLabel} · ${STATE_LABEL[d.state]}`}
                className={cx(
                  'flex flex-col items-center justify-between rounded-2xl bg-surface-2/80 px-1.5 py-2.5 text-center transition-colors',
                  d.isToday && 'ring-2 ring-accent',
                  d.state === 'on-leave' && 'border border-dashed border-info/70',
                  d.state === 'off' && 'opacity-50',
                )}
              >
                <span className={cx('text-xs font-bold', d.isToday ? 'text-accent' : 'text-fg')}>
                  {d.weekdayLabel}
                </span>

                <div className="my-2 flex h-12 w-full items-end justify-center">
                  {workedPct > 0 ? (
                    <span
                      data-grow-y
                      className={cx(
                        'block w-5 rounded-t-lg rounded-b-sm transition-[height]',
                        d.state === 'incomplete'
                          ? 'bg-danger'
                          : 'bg-accent bg-brand-vertical',
                      )}
                      style={{ height: `${workedPct}%` }}
                    />
                  ) : null}
                </div>

                {d.state === 'on-leave' ? (
                  <span className="rounded-full bg-info-soft px-2 py-0.5 text-[10px] font-semibold text-info">
                    مرخصی
                  </span>
                ) : (
                  <span className={cx('text-[11px] font-medium tabular-nums', d.isToday ? 'text-fg' : 'text-muted')}>
                    {footerLabel}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  const deltaAbs = Math.abs(summary.deltaToDateMinutes);
  const deltaBadge =
    summary.plannedToDateMinutes === 0 ? null : summary.deltaToDateMinutes >= 15 ? (
      <Badge tone="ok" icon={TrendingUp} className="max-w-full whitespace-normal!">
        {formatDurationHuman(deltaAbs * 60)} اضافه‌کار / جلوتر از برنامه
      </Badge>
    ) : summary.deltaToDateMinutes <= -15 ? (
      <Badge tone="warn" icon={TrendingDown} className="max-w-full whitespace-normal!">
        {formatDurationHuman(deltaAbs * 60)} کسری نسبت به برنامه تا امروز
      </Badge>
    ) : (
      <Badge tone="info" icon={Clock}>
        مطابق برنامهٔ هفتگی
      </Badge>
    );

  return (
    <Section
      title={title}
      icon={BarChart3}
      count={
        summary.totalPlannedWeekMinutes > 0
          ? `${toPersianDigits(summary.weekProgressPct)}٪ هفته`
          : `${shortHours(summary.totalWorkedMinutes)} ساعت`
      }
      actions={deltaBadge}
    >
      <div className="flex flex-col gap-4" data-testid="weekly-hours-widget">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-xs text-muted">
              هفتهٔ {formatJalaliHuman(summary.weekStart)} تا {formatJalaliHuman(summary.weekEnd)}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <b className="text-2xl font-extrabold tabular-nums">
                {formatDurationHuman(summary.totalWorkedMinutes * 60)}
              </b>
              {summary.totalPlannedWeekMinutes > 0 ? (
                <span className="text-xs text-muted">
                  از {formatDurationHuman(summary.totalPlannedWeekMinutes * 60)} برنامهٔ هفته
                </span>
              ) : null}
            </div>
          </div>
          {summary.totalPlannedWeekMinutes > 0 ? (
            <div className="w-full max-w-xs">
              <div className="mb-1 flex justify-between text-[11px] text-muted">
                <span>پیشرفت ساعات هفته</span>
                <b className="text-fg">{toPersianDigits(summary.weekProgressPct)}٪</b>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                <div
                  data-grow-x
                  className="h-full rounded-full bg-accent bg-brand transition-[width]"
                  style={{ width: `${summary.weekProgressPct}%` }}
                />
              </div>
            </div>
          ) : null}
        </div>

        {/* نمودار ستونی ۷ روز هفته (شنبه تا جمعه) */}
        <div className="grid grid-cols-7 gap-2 pt-2">
          {summary.days.map((d) => {
            const workedPct = Math.min(100, Math.round((d.workedMinutes / maxDayMinutes) * 100));
            const plannedPct = Math.min(100, Math.round((d.plannedMinutes / maxDayMinutes) * 100));
            return (
              <div
                key={d.date}
                className={cx(
                  'flex flex-col items-center gap-1.5 rounded-2xl border p-2 transition-colors',
                  d.isToday ? 'border-accent/60 bg-accent-soft/25' : 'border-line/70 bg-surface-2/30',
                )}
                title={`${d.weekdayLabel} (${formatJalaliHuman(d.date)}) · ${STATE_LABEL[d.state]} · کارکرد: ${formatDurationHuman(d.workedMinutes * 60)}${d.plannedMinutes > 0 ? ` / شیفت: ${formatDurationHuman(d.plannedMinutes * 60)}` : ''}`}
              >
                <span className="text-[11px] font-bold tabular-nums text-fg">
                  {d.state === 'on-leave'
                    ? 'مرخصی'
                    : d.workedMinutes > 0
                      ? `${shortHours(d.workedMinutes)}س`
                      : d.state === 'off'
                        ? 'تعطیل'
                        : '—'}
                </span>

                <div className="relative flex h-24 w-full max-w-[34px] items-end overflow-hidden rounded-lg bg-surface">
                  {/* خط‌چین هدف شیفت */}
                  {plannedPct > 0 ? (
                    <div
                      className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-accent/60"
                      style={{ bottom: `${plannedPct}%` }}
                    />
                  ) : null}

                  {/* ستون کارکرد واقعی یا مرخصی */}
                  {d.state === 'on-leave' ? (
                    <div className="h-full w-full bg-warn-soft/80" />
                  ) : workedPct > 0 ? (
                    <div
                      data-grow-y
                      className={cx('w-full rounded-t-md transition-[height]', STATE_BAR_CLASS[d.state])}
                      style={{ height: `${workedPct}%` }}
                    />
                  ) : null}
                </div>

                <span className={cx('text-[11px] font-semibold', d.isToday ? 'text-accent' : 'text-muted')}>
                  {d.weekdayShort}
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-dashed border-accent/70" />
            خط شیفت برنامه‌ریزی‌شده
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm bg-accent" />
            بسته‌شده
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm bg-ok" />
            در حال کار
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm bg-warn" />
            مرخصی
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm bg-danger" />
            ناقص
          </span>
        </div>
      </div>
    </Section>
  );
}
