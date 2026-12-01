'use client';

import { Clock, RotateCcw, Sparkles } from 'lucide-react';
import {
  calculateWeeklyScheduleHours,
  createDefaultWeeklySchedule,
  createEmptyWeeklySchedule,
  createPartTimeWeeklySchedule,
  timeToMinutes,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
} from '../../hr-domain';
import type { WeeklyWorkDay } from '../../hr-domain';
import { toPersianDigits } from '../../jalali';
import { Badge, Button, cx } from '../primitives';

export function WeeklyScheduleEditor({
  value,
  onChange,
  readOnly = false,
}: {
  value: WeeklyWorkDay[];
  onChange: (next: WeeklyWorkDay[]) => void;
  readOnly?: boolean;
}) {
  const days = WEEKDAY_ORDER.map(
    (dayOfWeek) => value.find((d) => d.dayOfWeek === dayOfWeek) ?? { dayOfWeek, working: false, startTime: '', endTime: '' },
  );
  const totalHours = calculateWeeklyScheduleHours(days);

  const patchDay = (dayOfWeek: WeeklyWorkDay['dayOfWeek'], patch: Partial<WeeklyWorkDay>) => {
    if (readOnly) return;
    onChange(
      days.map((d) => {
        if (d.dayOfWeek !== dayOfWeek) return d;
        const next = { ...d, ...patch };
        if (!next.working) return { ...next, startTime: '', endTime: '' };
        return { ...next, startTime: next.startTime || '09:00', endTime: next.endTime || '18:00' };
      }),
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent" icon={Clock}>
            جمع هفتگی: {toPersianDigits(totalHours)} ساعت
          </Badge>
          <Badge tone="neutral">{toPersianDigits(days.filter((d) => d.working).length)} روز کاری</Badge>
        </div>
        {!readOnly ? (
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" icon={Sparkles} onClick={() => onChange(createDefaultWeeklySchedule())}>
              الگوی استاندارد (۹ تا ۱۸)
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onChange(createPartTimeWeeklySchedule())}>
              پارت‌تایم (۲۴ ساعت)
            </Button>
            <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onChange(createEmptyWeeklySchedule())}>
              پاک‌سازی
            </Button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {days.map((d) => {
          const s = timeToMinutes(d.startTime);
          const e = timeToMinutes(d.endTime);
          const invalidRange = d.working && s !== null && e !== null && e <= s;
          const hours = d.working && s !== null && e !== null && e > s ? Math.round(((e - s) / 60) * 10) / 10 : 0;

          return (
            <div
              key={d.dayOfWeek}
              className={cx(
                'rounded-2xl border p-3 transition-colors',
                d.working ? 'border-line bg-surface' : 'border-line/60 bg-surface-2/50 opacity-80',
              )}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <b className="text-sm">{WEEKDAY_LABELS[d.dayOfWeek]}</b>
                {readOnly ? (
                  <Badge tone={d.working ? 'ok' : 'neutral'}>{d.working ? `${toPersianDigits(hours)} ساعت` : 'تعطیل'}</Badge>
                ) : (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={d.working}
                    onClick={() => patchDay(d.dayOfWeek, { working: !d.working })}
                    className={cx(
                      'rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors',
                      d.working ? 'bg-ok-soft text-ok' : 'bg-surface-2 text-muted',
                    )}
                  >
                    {d.working ? 'کاری' : 'تعطیل'}
                  </button>
                )}
              </div>

              {d.working ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor={`sched-start-${d.dayOfWeek}`} className="mb-1 block text-[11px] text-muted">
                      شروع
                    </label>
                    <input
                      id={`sched-start-${d.dayOfWeek}`}
                      name={`sched-start-${d.dayOfWeek}`}
                      type="time"
                      dir="ltr"
                      disabled={readOnly}
                      className="field !min-h-9 !px-2 text-center text-xs"
                      value={d.startTime}
                      onChange={(ev) => patchDay(d.dayOfWeek, { startTime: ev.target.value })}
                    />
                  </div>
                  <div>
                    <label htmlFor={`sched-end-${d.dayOfWeek}`} className="mb-1 block text-[11px] text-muted">
                      پایان
                    </label>
                    <input
                      id={`sched-end-${d.dayOfWeek}`}
                      name={`sched-end-${d.dayOfWeek}`}
                      type="time"
                      dir="ltr"
                      disabled={readOnly}
                      aria-invalid={invalidRange || undefined}
                      className="field !min-h-9 !px-2 text-center text-xs"
                      value={d.endTime}
                      onChange={(ev) => patchDay(d.dayOfWeek, { endTime: ev.target.value })}
                    />
                  </div>
                  {invalidRange ? (
                    <p role="alert" className="col-span-2 text-[11px] font-medium text-danger">
                      ساعت پایان باید بعد از شروع باشد.
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="py-2 text-xs text-muted">روز غیرکاری</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
