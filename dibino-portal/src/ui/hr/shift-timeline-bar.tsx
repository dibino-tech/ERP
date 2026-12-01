'use client';

import { computeWorkDayDurationSeconds, formatDurationHuman, formatTimeShort, getOpenCheckIn } from '../../hr-domain';
import type { WeeklyWorkDay, WorkDay } from '../../hr-domain';
import { nowTehranIsoSeconds } from '../../hr-domain';
import { toPersianDigits } from '../../jalali';
import { cx } from '../primitives';

function minutesOf(isoOrHm: string): number | null {
  const m = String(isoOrHm).match(/T(\d{2}):(\d{2})/) || String(isoOrHm).match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function ShiftTimelineBar({
  workDay,
  shift,
  isToday = false,
}: {
  workDay: WorkDay;
  shift?: WeeklyWorkDay;
  isToday?: boolean;
}) {
  const open = getOpenCheckIn(workDay);
  const duration = computeWorkDayDurationSeconds(workDay, open && isToday ? nowTehranIsoSeconds() : undefined);
  const shiftStart = shift?.enabled ? minutesOf(shift.startTime) : null;
  const shiftEnd = shift?.enabled ? minutesOf(shift.endTime) : null;
  const dayStart = 7 * 60;
  const dayEnd = 22 * 60;
  const span = dayEnd - dayStart;

  const blocks = workDay.entries
    .map((e) => {
      const m = minutesOf(e.at);
      if (m === null) return null;
      return { type: e.type, at: e.at, pct: Math.min(100, Math.max(0, ((m - dayStart) / span) * 100)) };
    })
    .filter(Boolean) as Array<{ type: string; at: string; pct: number }>;

  return (
    <div className="mt-2.5">
      <div className="relative h-3 overflow-hidden rounded-full bg-surface-2">
        {shiftStart !== null && shiftEnd !== null && shiftEnd > shiftStart ? (
          <span
            className="absolute inset-y-0 rounded-full bg-accent-soft"
            style={{
              right: `${100 - ((shiftEnd - dayStart) / span) * 100}%`,
              width: `${((shiftEnd - shiftStart) / span) * 100}%`,
            }}
            title="بازهٔ شیفت برنامه‌ریزی‌شده"
          />
        ) : null}
        {blocks.map((b, i) => (
          <span
            key={`${b.at}-${i}`}
            className={cx('absolute top-0 h-full w-1 rounded-full', b.type === 'check-in' ? 'bg-ok' : 'bg-info')}
            style={{ right: `${100 - b.pct}%` }}
            title={`${b.type === 'check-in' ? 'ورود' : 'خروج'} ${formatTimeShort(b.at)}`}
          />
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-muted">
        <span>مدت: {formatDurationHuman(duration)}</span>
        {shift?.enabled ? (
          <span>
            شیفت: {toPersianDigits(shift.startTime)}–{toPersianDigits(shift.endTime)}
          </span>
        ) : null}
        {workDay.entries.map((e) => (
          <span key={e.id}>
            {e.type === 'check-in' ? 'ورود' : 'خروج'} {formatTimeShort(e.at)}
          </span>
        ))}
      </div>
    </div>
  );
}
