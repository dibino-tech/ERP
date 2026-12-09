'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, PencilLine, ShieldCheck } from 'lucide-react';
import {
  CORRECTION_STATUS_LABELS,
  effectiveWorkDayStatus,
  LEAVE_STATUS_LABELS,
  WORK_DAY_STATUS_LABELS,
} from '../../hr-domain';
import type { AttendanceCorrectionRequest, LeaveRequest, WorkDay } from '../../hr-domain';
import {
  formatJalaliHuman,
  getTodayIsoTehran,
  gregorianToJalali,
  jalaliMonthLength,
  jalaliToGregorian,
  JALALI_MONTHS,
  JALALI_WEEKDAYS,
  toPersianDigits,
} from '../../jalali';
import { Badge, Button, cx, IconButton } from '../primitives';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function jalaliMonthMatrix(jy: number, jm: number): Array<Array<string | null>> {
  const dim = jalaliMonthLength(jy, jm);
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, 1);
  const first = new Date(Date.UTC(gy, gm - 1, gd));
  // شنبه=۰
  const js = first.getUTCDay(); // Sun=0
  const start = (js + 1) % 7;
  const cells: Array<string | null> = Array.from({ length: start }, () => null);
  for (let d = 1; d <= dim; d++) {
    const [y, m, day] = jalaliToGregorian(jy, jm, d);
    cells.push(`${y}-${pad(m)}-${pad(day)}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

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
  const today = getTodayIsoTehran();
  const [jy, jm] = gregorianToJalali(Number(today.slice(0, 4)), Number(today.slice(5, 7)), Number(today.slice(8, 10)));
  const [cursor, setCursor] = useState({ jy, jm });
  const [selected, setSelected] = useState(today);

  const rows = useMemo(() => jalaliMonthMatrix(cursor.jy, cursor.jm), [cursor]);

  const byDate = useMemo(() => {
    const map = new Map<string, { wd?: WorkDay; leaves: LeaveRequest[]; corrs: AttendanceCorrectionRequest[] }>();
    for (const wd of workDays.filter((w) => w.memberId === memberId)) {
      map.set(wd.date, { ...(map.get(wd.date) ?? { leaves: [], corrs: [] }), wd });
    }
    for (const l of leaveRequests.filter((x) => x.memberId === memberId && x.status !== 'cancelled' && x.status !== 'rejected')) {
      const from = l.fromDate.slice(0, 10);
      const to = l.toDate.slice(0, 10);
      for (let d = new Date(`${from}T12:00:00Z`); d <= new Date(`${to}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
        const iso = d.toISOString().slice(0, 10);
        const cur = map.get(iso) ?? { leaves: [], corrs: [] };
        cur.leaves = [...cur.leaves, l];
        map.set(iso, cur);
      }
    }
    for (const c of corrections.filter((x) => x.memberId === memberId)) {
      const cur = map.get(c.date) ?? { leaves: [], corrs: [] };
      cur.corrs = [...cur.corrs, c];
      map.set(c.date, cur);
    }
    return map;
  }, [workDays, leaveRequests, corrections, memberId]);

  const selectedInfo = byDate.get(selected);

  const shiftMonth = (delta: number) => {
    let { jy: y, jm: m } = cursor;
    m += delta;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setCursor({ jy: y, jm: m });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <IconButton icon={ChevronRight} label="ماه قبل" onClick={() => shiftMonth(-1)} />
        <b className="text-sm">
          {JALALI_MONTHS[cursor.jm - 1]} {toPersianDigits(cursor.jy)}
        </b>
        <IconButton icon={ChevronLeft} label="ماه بعد" onClick={() => shiftMonth(1)} />
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
        {JALALI_WEEKDAYS.map((d) => (
          <span key={d} className="py-1 font-semibold">
            {d}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {rows.flat().map((iso, idx) => {
          if (!iso) return <span key={`e-${idx}`} className="min-h-12" />;
          const info = byDate.get(iso);
          const st = info?.wd ? effectiveWorkDayStatus(info.wd, today) : null;
          const hasLeave = Boolean(info?.leaves.length);
          const hasCorr = Boolean(info?.corrs.some((c) => c.status === 'pending'));
          const dayNum = Number(iso.slice(8, 10));
          const [, , jd] = gregorianToJalali(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), dayNum);
          return (
            <button
              key={iso}
              type="button"
              onClick={() => setSelected(iso)}
              className={cx(
                'min-h-12 rounded-xl border px-1 py-1.5 text-xs transition-colors',
                selected === iso ? 'border-accent bg-accent-soft' : 'border-line bg-surface-2/30 hover:border-accent/50',
                iso === today ? 'ring-1 ring-accent/40' : '',
              )}
            >
              <span className="block font-bold">{toPersianDigits(jd)}</span>
              <span className="mt-0.5 flex flex-wrap justify-center gap-0.5">
                {st ? (
                  <span
                    className={cx(
                      'size-1.5 rounded-full',
                      st === 'closed' ? 'bg-ok' : st === 'incomplete' ? 'bg-danger' : 'bg-info',
                    )}
                    title={WORK_DAY_STATUS_LABELS[st]}
                  />
                ) : null}
                {hasLeave ? <span className="size-1.5 rounded-full bg-warn" title="مرخصی" /> : null}
                {hasCorr ? <span className="size-1.5 rounded-full bg-accent" title="اصلاح در انتظار" /> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl border border-line bg-surface-2/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b className="text-sm">{formatJalaliHuman(selected)}</b>
          <div className="flex flex-wrap gap-1.5">
            {onSelectCorrectionDate ? (
              <Button size="sm" variant="secondary" icon={PencilLine} onClick={() => onSelectCorrectionDate(selected)}>
                اصلاح
              </Button>
            ) : null}
            {onDirectEditDate ? (
              <Button size="sm" variant="primary" icon={ShieldCheck} onClick={() => onDirectEditDate(selected)}>
                ویرایش مستقیم
              </Button>
            ) : null}
          </div>
        </div>
        <div className="mt-2 flex flex-col gap-1.5 text-xs text-muted">
          {selectedInfo?.wd ? (
            <Badge tone={effectiveWorkDayStatus(selectedInfo.wd, today) === 'incomplete' ? 'danger' : 'ok'}>
              {WORK_DAY_STATUS_LABELS[effectiveWorkDayStatus(selectedInfo.wd, today)]} · {toPersianDigits(selectedInfo.wd.entries.length)} تردد
            </Badge>
          ) : (
            <span>حضور ثبت نشده</span>
          )}
          {selectedInfo?.leaves.map((l) => (
            <Badge key={l.id} tone="warn">
              مرخصی {l.leaveType} · {LEAVE_STATUS_LABELS[l.status]}
            </Badge>
          ))}
          {selectedInfo?.corrs.map((c) => (
            <Badge key={c.id} tone="accent">
              اصلاح تردد · {CORRECTION_STATUS_LABELS[c.status]}
            </Badge>
          ))}
        </div>
      </div>
    </div>
  );
}
