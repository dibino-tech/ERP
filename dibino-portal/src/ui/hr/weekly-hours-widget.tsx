'use client';

import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Clock, TrendingDown, TrendingUp } from 'lucide-react';
import {
  buildWeeklyHoursSummary,
  formatDurationHuman,
  getOpenCheckIn,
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
}: {
  member: WorkspaceMember;
  workDays: WorkDay[];
  leaveRequests: LeaveRequest[];
  title?: string;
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
            <div className="mt-1 flex flex-wrap items-baseline gap-2">
              <b className="text-xl font-extrabold text-fg">
                {summary.totalWorkedMinutes > 0 ? formatDurationHuman(summary.totalWorkedMinutes * 60) : '۰ ساعت'}
              </b>
              {summary.totalPlannedWeekMinutes > 0 ? (
                <span className="text-xs text-muted">
                  از {formatDurationHuman(summary.totalPlannedWeekMinutes * 60)} برنامهٔ کل هفته
                  {summary.plannedToDateMinutes > 0
                    ? ` (برنامه تا امروز: ${formatDurationHuman(summary.plannedToDateMinutes * 60)})`
                    : ''}
                </span>
              ) : (
                <span className="text-xs text-muted">الگوی ساعت کاری هفتگی ثبت نشده است</span>
              )}
            </div>
          </div>
        </div>

        {summary.totalPlannedWeekMinutes > 0 ? (
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className={cx(
                'h-full rounded-full transition-[width]',
                summary.deltaToDateMinutes >= 0 ? 'bg-ok' : 'bg-accent',
              )}
              data-grow-x
              style={{ width: `${Math.min(100, summary.weekProgressPct)}%` }}
            />
          </div>
        ) : null}

        {/* نمودار میله‌ای ۷ روزه از شنبه تا جمعه */}
        <div className="grid grid-cols-7 gap-2 pt-1">
          {summary.days.map((d) => {
            const workedPct = d.workedMinutes > 0 ? Math.max(8, Math.round((d.workedMinutes / maxDayMinutes) * 100)) : 0;
            const plannedPct = d.plannedMinutes > 0 ? Math.round((d.plannedMinutes / maxDayMinutes) * 100) : 0;
            const tip = `${d.weekdayLabel} (${formatJalaliHuman(d.date)}) · کارکرد: ${
              d.workedMinutes > 0 ? formatDurationHuman(d.workedMinutes * 60) : '۰'
            }${d.plannedMinutes > 0 ? ` · شیفت: ${formatDurationHuman(d.plannedMinutes * 60)}` : ''} · ${STATE_LABEL[d.state]}`;

            return (
              <div
                key={d.date}
                title={tip}
                className={cx(
                  'flex flex-col items-center gap-1.5 rounded-2xl border p-2 transition-colors',
                  d.isToday ? 'border-accent bg-accent-soft/30' : 'border-line/70 bg-surface-2/35',
                )}
              >
                <span className="text-[11px] font-bold tabular-nums text-fg">
                  {d.state === 'on-leave' ? 'مرخصی' : d.workedMinutes > 0 ? `${shortHours(d.workedMinutes)}س` : '—'}
                </span>

                <div className="relative flex h-20 w-full max-w-8 items-end justify-center overflow-hidden rounded-lg bg-surface">
                  {/* خط هدف شیفت روزانه */}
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
