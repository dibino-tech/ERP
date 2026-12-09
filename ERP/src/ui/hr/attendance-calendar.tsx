'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, PencilLine, ShieldCheck } from 'lucide-react';
import {
  computeWorkDayDurationSeconds,
  effectiveWorkDayStatus,
  formatDurationHuman,
  formatTimeShort,
  leaveCoversDate,
  LEAVE_STATUS_LABELS,
} from '../../hr-domain';
import type { AttendanceCorrectionRequest, LeaveRequest, WorkDay } from '../../hr-domain';
import {
  formatJalaliHuman,
  getTodayIsoTehran,
  gregorianToJalali,
  JALALI_MONTHS,
  JALALI_WEEKDAYS,
  jalaliMonthLength,
  jalaliToGregorian,
  toPersianDigits,
} from '../../jalali';
import { Badge, Button, cx } from '../primitives';
import { useIsMobile } from '../use-mobile';

const pad = (n: number) => String(n).padStart(2, '0');

export function AttendanceCalendar({
  memberId,
  workDays,
  leaveRequests,
  corrections,
  onSelectCorrectionDate,
  onDirectEditDate,
}: {
  memberId: string;
  workDays: WorkDay[];
  leaveRequests: LeaveRequest[];
  corrections: AttendanceCorrectionRequest[];
  onSelectCorrectionDate?: (isoDate: string) => void;
  onDirectEditDate?: (isoDate: string) => void;
}) {
  const isMobile = useIsMobile();
  const todayIso = getTodayIsoTehran();
  const [gy, gm, gd] = todayIso.split('-').map(Number) as [number, number, number];
  const [initY, initM] = gregorianToJalali(gy, gm, gd);
  const [view, setView] = useState({ y: initY, m: initM });
  const [selectedDate, setSelectedDate] = useState(todayIso);

  const memberDays = useMemo(
    () => new Map(workDays.filter((d) => d.memberId === memberId).map((d) => [d.date, d])),
    [workDays, memberId],
  );
  const memberLeaves = useMemo(
    () => leaveRequests.filter((l) => l.memberId === memberId && l.status !== 'cancelled'),
    [leaveRequests, memberId],
  );
  const memberCorrs = useMemo(
    () => corrections.filter((c) => c.memberId === memberId && c.status === 'pending'),
    [corrections, memberId],
  );

  const monthDays = useMemo(() => {
    const len = jalaliMonthLength(view.y, view.m);
    const out: Array<{ jd: number; iso: string; weekday: number }> = [];
    for (let jd = 1; jd <= len; jd += 1) {
      const [y, m, d] = jalaliToGregorian(view.y, view.m, jd);
      const iso = `${y}-${pad(m)}-${pad(d)}`;
      const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      out.push({ jd, iso, weekday: (jsDay + 1) % 7 });
    }
    return out;
  }, [view.y, view.m]);

  const leadingBlanks = monthDays[0]?.weekday ?? 0;
  const shiftMonth = (delta: number) =>
    setView((v) => {
      const next = v.m + delta;
      if (next < 1) return { y: v.y - 1, m: 12 };
      if (next > 12) return { y: v.y + 1, m: 1 };
      return { y: v.y, m: next };
    });

  const selectedDay = memberDays.get(selectedDate);
  const selectedLeaves = memberLeaves.filter((l) => leaveCoversDate(l, selectedDate));
  const mobileActiveDays = monthDays.filter(
    ({ iso }) =>
      iso === todayIso ||
      iso === selectedDate ||
      memberDays.has(iso) ||
      memberLeaves.some((l) => leaveCoversDate(l, iso)) ||
      memberCorrs.some((c) => c.date === iso),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" icon={ChevronRight} onClick={() => shiftMonth(-1)}>
            ماه قبل
          </Button>
          <b className="min-w-28 text-center text-sm">
            {JALALI_MONTHS[view.m - 1]} {toPersianDigits(view.y)}
          </b>
          <Button size="sm" variant="secondary" icon={ChevronLeft} onClick={() => shiftMonth(1)}>
            ماه بعد
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <Badge tone="info">حضور</Badge>
          <Badge tone="warn">مرخصی</Badge>
          <Badge tone="danger">روز ناقص</Badge>
          <Badge tone="accent">در انتظار اصلاح</Badge>
        </div>
      </div>

      {isMobile ? (
        <ul className="flex flex-col gap-2">
          {mobileActiveDays.map(({ jd, iso }) => {
            const wd = memberDays.get(iso);
            const lv = memberLeaves.find((l) => leaveCoversDate(l, iso));
            const hasCorr = memberCorrs.some((c) => c.date === iso);
            const st = wd ? effectiveWorkDayStatus(wd, todayIso) : null;
            return (
              <li key={iso}>
                <button
                  type="button"
                  onClick={() => setSelectedDate(iso)}
                  className={cx(
                    'flex w-full items-center justify-between gap-2 rounded-2xl border p-3 text-right',
                    selectedDate === iso ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface-2/40',
                  )}
                >
                  <span className="text-sm font-bold">
                    {toPersianDigits(jd)} {JALALI_MONTHS[view.m - 1]}
                  </span>
                  <span className="flex flex-wrap justify-end gap-1">
                    {wd ? (
                      <Badge tone={st === 'incomplete' ? 'danger' : 'info'}>
                        {st === 'incomplete' ? 'روز ناقص' : formatDurationHuman(computeWorkDayDurationSeconds(wd))}
                      </Badge>
                    ) : null}
                    {lv ? (
                      <Badge tone="warn">
                        {lv.leaveType} · {LEAVE_STATUS_LABELS[lv.status]}
                      </Badge>
                    ) : null}
                    {hasCorr ? <Badge tone="accent">در انتظار اصلاح</Badge> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="grid grid-cols-7 gap-1.5">
          {JALALI_WEEKDAYS.map((w) => (
            <div key={w} className="py-1 text-center text-xs font-bold text-muted">
              {w}
            </div>
          ))}
          {Array.from({ length: leadingBlanks }).map((_, i) => (
            <div key={`b-${i}`} />
          ))}
          {monthDays.map(({ jd, iso }) => {
            const wd = memberDays.get(iso);
            const lv = memberLeaves.find((l) => leaveCoversDate(l, iso));
            const hasPendingCorr = memberCorrs.some((c) => c.date === iso);
            const st = wd ? effectiveWorkDayStatus(wd, todayIso) : null;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDate(iso)}
                className={cx(
                  'flex min-h-20 flex-col items-stretch gap-1 rounded-2xl border p-2 text-right transition-colors',
                  iso === todayIso ? 'border-accent bg-accent-soft/30' : 'border-line bg-surface hover:border-accent/60',
                  selectedDate === iso && 'ring-2 ring-accent',
                )}
              >
                <span className="text-xs font-bold">{toPersianDigits(jd)}</span>
                {wd ? (
                  <span
                    className={cx(
                      'truncate rounded-lg px-1.5 py-0.5 text-[11px] font-semibold',
                      st === 'incomplete' ? 'bg-danger-soft text-danger' : 'bg-info-soft text-info',
                    )}
                  >
                    {st === 'incomplete' ? 'روز ناقص' : formatDurationHuman(computeWorkDayDurationSeconds(wd))}
                  </span>
                ) : null}
                {lv ? (
                  <span className="truncate rounded-lg bg-warn-soft px-1.5 py-0.5 text-[11px] font-semibold text-warn">
                    مرخصی ({LEAVE_STATUS_LABELS[lv.status]})
                  </span>
                ) : null}
                {hasPendingCorr ? (
                  <span className="truncate rounded-lg bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                    در انتظار اصلاح
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-line bg-surface-2/50 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <CalendarDays className="size-4 text-accent" aria-hidden />
            جزئیات {formatJalaliHuman(selectedDate)}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {onDirectEditDate ? (
              <Button size="sm" variant="primary" icon={ShieldCheck} onClick={() => onDirectEditDate(selectedDate)}>
                ثبت / اصلاح مستقیم این روز
              </Button>
            ) : null}
            {onSelectCorrectionDate ? (
              <Button size="sm" variant="secondary" icon={PencilLine} onClick={() => onSelectCorrectionDate(selectedDate)}>
                درخواست اصلاح / ابطال تردد این روز
              </Button>
            ) : null}
          </div>
        </div>
        {selectedDay ? (
          <div className="mt-2.5 flex flex-col gap-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {selectedDay.entries.map((e) => (
                <Badge key={e.id} tone={e.type === 'check-in' ? 'ok' : 'neutral'}>
                  {e.type === 'check-in' ? 'ورود' : 'خروج'} {formatTimeShort(e.at)}
                </Badge>
              ))}
            </div>
            {selectedDay.eodReport ? (
              <p className="whitespace-pre-wrap rounded-xl bg-surface p-2.5 text-muted">{selectedDay.eodReport}</p>
            ) : (
              <p className="text-muted">گزارش پایان روز برای این تاریخ ثبت نشده است.</p>
            )}
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted">ترددی برای این روز ثبت نشده است.</p>
        )}
        {selectedLeaves.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {selectedLeaves.map((l) => (
              <Badge key={l.id} tone="warn">
                مرخصی {l.leaveType} · {LEAVE_STATUS_LABELS[l.status]}
              </Badge>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
