'use client';

import { useMemo } from 'react';
import {
  formatDurationHuman,
  formatTimeShort,
  timeToMinutes,
  workDayIntervals,
} from '../../hr-domain';
import type { WeeklyWorkDay, WorkDay } from '../../hr-domain';
import { toPersianDigits } from '../../jalali';
import { cx } from '../primitives';

function minuteToLabel(min: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return toPersianDigits(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
}

function nowMinuteFromIso(nowIso?: string): number | null {
  if (!nowIso) return null;
  const m = nowIso.match(/T(\d{2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * نوار تایم‌لاین بصری روز کاری:
 * نمایش گرافیکی شیفت برنامه‌ریزی‌شده، بازه‌های حضور ثبت‌شده، وقفه‌های خروج موقت و نشانگر زمان اکنون.
 */
export function ShiftTimelineBar({
  workDay,
  shift,
  nowIso,
  isToday = false,
}: {
  workDay?: WorkDay | null;
  shift?: WeeklyWorkDay | null;
  nowIso?: string;
  isToday?: boolean;
}) {
  const intervals = useMemo(
    () => workDayIntervals(workDay, isToday ? nowIso : undefined),
    [workDay, isToday, nowIso],
  );

  const shiftStart = shift?.working ? timeToMinutes(shift.startTime) : null;
  const shiftEnd = shift?.working ? timeToMinutes(shift.endTime) : null;
  const nowMin = isToday ? nowMinuteFromIso(nowIso) : null;

  const { rangeStart, rangeEnd, ticks } = useMemo(() => {
    const candidates: number[] = [];
    if (shiftStart !== null) candidates.push(shiftStart);
    if (shiftEnd !== null) candidates.push(shiftEnd);
    for (const iv of intervals) {
      candidates.push(iv.startMinute, iv.endMinute);
    }
    if (nowMin !== null && (intervals.length > 0 || shiftStart !== null)) {
      candidates.push(nowMin);
    }

    const minVal = candidates.length ? Math.min(...candidates) : 8 * 60;
    const maxVal = candidates.length ? Math.max(...candidates) : 18 * 60;

    // گرد کردن به ساعت کامل با ۱ ساعت حاشیه برای خوانایی
    const startHour = Math.max(0, Math.min(8, Math.floor(minVal / 60) - 1));
    const endHour = Math.min(24, Math.max(19, Math.ceil(maxVal / 60) + 1));
    const rs = startHour * 60;
    const re = Math.max(rs + 4 * 60, endHour * 60);

    const spanHours = (re - rs) / 60;
    const stepHours = spanHours > 14 ? 3 : 2;
    const t: number[] = [];
    for (let h = startHour; h <= Math.floor(re / 60); h += stepHours) {
      t.push(h * 60);
    }
    if (t[t.length - 1] !== re) t.push(re);
    return { rangeStart: rs, rangeEnd: re, ticks: t };
  }, [shiftStart, shiftEnd, intervals, nowMin]);

  const span = Math.max(60, rangeEnd - rangeStart);
  const toPct = (min: number) => Math.max(0, Math.min(100, ((min - rangeStart) / span) * 100));

  const breaks = useMemo(() => {
    const out: Array<{ start: number; end: number; minutes: number }> = [];
    for (let i = 0; i < intervals.length - 1; i += 1) {
      const a = intervals[i]!;
      const b = intervals[i + 1]!;
      if (b.startMinute > a.endMinute) {
        out.push({ start: a.endMinute, end: b.startMinute, minutes: b.startMinute - a.endMinute });
      }
    }
    return out;
  }, [intervals]);

  const hasShiftBand = shiftStart !== null && shiftEnd !== null && shiftEnd > shiftStart;
  if (!hasShiftBand && intervals.length === 0) return null;

  return (
    <div className="mt-4 rounded-2xl border border-line bg-surface-2/50 p-3.5" data-testid="shift-timeline-bar">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-fg">نوار تایم‌لاین روز کاری</span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
          {hasShiftBand ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-sm border border-dashed border-accent/70 bg-accent-soft" />
              شیفت ({formatTimeShort(shift!.startTime)} تا {formatTimeShort(shift!.endTime)})
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-full bg-accent" />
            حضور ثبت‌شده
          </span>
          {intervals.some((iv) => iv.active) ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-full bg-ok" />
              بازهٔ جاری
            </span>
          ) : null}
          {breaks.length > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-sm bg-warn-soft border border-warn/50" />
              وقفهٔ خروج موقت
            </span>
          ) : null}
        </div>
      </div>

      {/* نوار گرافیکی چپ‌به‌راست برای خوانش طبیعی ساعت از صبح به شب */}
      <div dir="ltr" className="relative h-9 w-full overflow-hidden rounded-xl border border-line bg-surface">
        {/* خطوط راهنمای عمودی ساعت‌ها */}
        {ticks.map((min) => (
          <div
            key={min}
            className="pointer-events-none absolute inset-y-0 w-px bg-line/60"
            style={{ left: `${toPct(min)}%` }}
          />
        ))}

        {/* محدودهٔ شیفت برنامه‌ریزی‌شده */}
        {hasShiftBand ? (
          <div
            title={`شیفت برنامه‌ریزی‌شده: ${formatTimeShort(shift!.startTime)} تا ${formatTimeShort(shift!.endTime)}`}
            className="absolute inset-y-1 rounded-lg border border-dashed border-accent/50 bg-accent-soft/45"
            style={{
              left: `${toPct(shiftStart!)}%`,
              width: `${Math.max(1, toPct(shiftEnd!) - toPct(shiftStart!))}%`,
            }}
          />
        ) : null}

        {/* بازه‌های وقفه بین خروج موقت و ورود بعدی */}
        {breaks.map((br, idx) => (
          <div
            key={`br-${idx}`}
            title={`وقفهٔ خروج موقت: ${minuteToLabel(br.start)} تا ${minuteToLabel(br.end)} (${formatDurationHuman(br.minutes * 60)})`}
            className="absolute top-3 h-3 rounded-sm border border-warn/40 bg-warn-soft/80"
            style={{
              left: `${toPct(br.start)}%`,
              width: `${Math.max(0.8, toPct(br.end) - toPct(br.start))}%`,
            }}
          />
        ))}

        {/* بازه‌های حضور واقعی */}
        {intervals.map((iv) => {
          const left = toPct(iv.startMinute);
          const width = Math.max(1.2, toPct(iv.endMinute) - left);
          const tip = iv.checkOut
            ? `حضور: ${formatTimeShort(iv.checkIn.at)} تا ${formatTimeShort(iv.checkOut.at)} (${formatDurationHuman(iv.durationSeconds)})`
            : `ورود باز از ${formatTimeShort(iv.checkIn.at)} (${formatDurationHuman(iv.durationSeconds)})`;
          return (
            <div
              key={iv.checkIn.id}
              title={tip}
              className={cx(
                'absolute top-2 h-5 rounded-full shadow-xs transition-all',
                iv.active ? 'bg-ok' : 'bg-accent',
              )}
              style={{ left: `${left}%`, width: `${width}%` }}
            />
          );
        })}

        {/* نشانگر زمان کنونی به وقت تهران */}
        {nowMin !== null && nowMin >= rangeStart && nowMin <= rangeEnd ? (
          <div
            title={`زمان اکنون: ${minuteToLabel(nowMin)}`}
            className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-danger"
            style={{ left: `${toPct(nowMin)}%` }}
          >
            <span className="absolute -left-[3px] top-0.5 block size-2 rounded-full bg-danger" />
          </div>
        ) : null}
      </div>

      {/* مقیاس ساعت زیر نوار */}
      <div dir="ltr" className="relative mt-1.5 h-4 w-full text-[11px] font-medium text-muted">
        {ticks.map((min, idx) => {
          const pct = toPct(min);
          const align = idx === 0 ? 'translate-x-0' : idx === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2';
          return (
            <span key={min} className={cx('absolute top-0 tabular-nums', align)} style={{ left: `${pct}%` }}>
              {minuteToLabel(min)}
            </span>
          );
        })}
      </div>
    </div>
  );
}
