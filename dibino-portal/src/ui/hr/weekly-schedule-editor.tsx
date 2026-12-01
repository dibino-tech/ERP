'use client';

import {
  calculateWeeklyScheduleHours,
  PERSIAN_WEEKDAY_LABELS,
} from '../../hr-domain';
import type { WeeklyWorkDay } from '../../hr-domain';
import { toPersianDigits } from '../../jalali';
import { cx, Field } from '../primitives';

function normalize(value: WeeklyWorkDay[] | undefined): WeeklyWorkDay[] {
  const byDay = new Map((value ?? []).map((d) => [d.dayOfWeek, d]));
  return PERSIAN_WEEKDAY_LABELS.map((_, dayOfWeek) => {
    const cur = byDay.get(dayOfWeek);
    return {
      dayOfWeek,
      enabled: cur?.enabled ?? dayOfWeek < 5,
      startTime: cur?.startTime ?? (dayOfWeek < 5 ? '09:00' : ''),
      endTime: cur?.endTime ?? (dayOfWeek < 5 ? '17:00' : ''),
    };
  });
}

export function WeeklyScheduleEditor({
  value,
  onChange,
  readOnly = false,
}: {
  value: WeeklyWorkDay[];
  onChange: (next: WeeklyWorkDay[]) => void;
  readOnly?: boolean;
}) {
  const days = normalize(value);
  const hours = calculateWeeklyScheduleHours(days);

  const patch = (dayOfWeek: number, partial: Partial<WeeklyWorkDay>) => {
    if (readOnly) return;
    onChange(days.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, ...partial } : d)));
  };

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {days.map((d) => (
          <li
            key={d.dayOfWeek}
            className={cx(
              'grid items-end gap-2 rounded-2xl border border-line bg-surface-2/30 p-3 sm:grid-cols-[7rem_auto_1fr_1fr]',
              !d.enabled && 'opacity-70',
            )}
          >
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                name={`enabled-${d.dayOfWeek}`}
                checked={d.enabled}
                disabled={readOnly}
                onChange={(e) => patch(d.dayOfWeek, { enabled: e.target.checked })}
              />
              {PERSIAN_WEEKDAY_LABELS[d.dayOfWeek]}
            </label>
            <span className="text-xs text-muted">{d.enabled ? 'فعال' : 'تعطیل'}</span>
            <Field label="شروع" htmlFor={`start-${d.dayOfWeek}`}>
              <input
                id={`start-${d.dayOfWeek}`}
                name={`start-${d.dayOfWeek}`}
                dir="ltr"
                className="field"
                placeholder="09:00"
                disabled={readOnly || !d.enabled}
                value={d.startTime}
                onChange={(e) => patch(d.dayOfWeek, { startTime: e.target.value })}
              />
            </Field>
            <Field label="پایان" htmlFor={`end-${d.dayOfWeek}`}>
              <input
                id={`end-${d.dayOfWeek}`}
                name={`end-${d.dayOfWeek}`}
                dir="ltr"
                className="field"
                placeholder="17:00"
                disabled={readOnly || !d.enabled}
                value={d.endTime}
                onChange={(e) => patch(d.dayOfWeek, { endTime: e.target.value })}
              />
            </Field>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">جمع هفتگی برنامه: {toPersianDigits(hours)} ساعت</p>
    </div>
  );
}
