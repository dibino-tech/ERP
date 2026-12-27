'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CheckCheck,
  CheckCircle2,
  Clock,
  FileText,
  LogIn,
  LogOut,
  PauseCircle,
  PencilLine,
  Sparkles,
  Timer,
} from 'lucide-react';
import {
  computeWorkDayDurationSeconds,
  effectiveWorkDayStatus,
  formatDurationClock,
  formatDurationHuman,
  formatTimeShort,
  getOpenCheckIn,
  getPersianWeekdayIndex,
  nowTehranIsoSeconds,
  timeToMinutes,
  WORK_DAY_STATUS_LABELS,
  workDayIntervals,
} from '../../hr-domain';
import type { WeeklyWorkDay, WorkDay } from '../../hr-domain';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../jalali';
import { createProjectId } from '../../project-domain';
import { Dialog } from '../dialog';
import { ShiftTimelineBar } from './shift-timeline-bar';
import { Badge, Button, cx, Field } from '../primitives';
import { useWorkspace } from '../workspace-context';

const CLEAN_TICKS = [8, 10, 12, 14, 16, 18];

function CleanTimelineBar({
  workDay,
  shift,
  nowIso,
}: {
  workDay?: WorkDay | null;
  shift?: WeeklyWorkDay | null;
  nowIso: string;
}) {
  const intervals = useMemo(() => workDayIntervals(workDay, nowIso), [workDay, nowIso]);
  const shiftStart = shift?.working ? timeToMinutes(shift.startTime) : 9 * 60;
  const shiftEnd = shift?.working ? timeToMinutes(shift.endTime) : 17 * 60;
  const m = nowIso.match(/T(\d{2}):(\d{2})/);
  const nowMin = m ? Number(m[1]) * 60 + Number(m[2]) : null;

  const rangeStart = 8 * 60;
  const rangeEnd = 18 * 60;
  const span = rangeEnd - rangeStart;
  const toPct = (min: number) => Math.max(0, Math.min(100, ((min - rangeStart) / span) * 100));

  return (
    <div className="mt-4" data-testid="clean-shift-timeline">
      <div dir="ltr" className="relative h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
        {shiftStart !== null && shiftEnd !== null && shiftEnd > shiftStart ? (
          <span
            className="absolute inset-y-0 rounded-full bg-accent/15"
            style={{
              left: `${toPct(shiftStart)}%`,
              width: `${Math.max(2, toPct(shiftEnd) - toPct(shiftStart))}%`,
            }}
          />
        ) : null}
        {intervals.map((iv, idx) => (
          <span
            key={idx}
            className={cx(
              'absolute inset-y-0 rounded-full transition-all',
              iv.active ? 'bg-accent bg-brand' : 'bg-accent/70',
            )}
            style={{
              left: `${toPct(iv.startMinute)}%`,
              width: `${Math.max(1.5, toPct(iv.endMinute) - toPct(iv.startMinute))}%`,
            }}
          />
        ))}
        {nowMin !== null && nowMin >= rangeStart && nowMin <= rangeEnd ? (
          <span
            className="absolute -inset-y-0.5 w-0.5 rounded-full bg-fg/80"
            style={{ left: `${toPct(nowMin)}%` }}
          />
        ) : null}
      </div>
      <div dir="ltr" className="mt-1.5 flex items-center justify-between text-[11px] text-muted tabular-nums">
        {CLEAN_TICKS.map((h) => (
          <span key={h}>{toPersianDigits(`${h}:00`)}</span>
        ))}
      </div>
    </div>
  );
}

export function AttendanceCard({
  compact = false,
  variant = 'default',
  onRequestCorrection,
}: {
  compact?: boolean;
  variant?: 'default' | 'clean';
  onRequestCorrection?: (date: string) => void;
}) {
  const { workspace, update, me, can } = useWorkspace();
  const canEdit = can('hr.self') || can('hr.manage');
  const [nowIso, setNowIso] = useState(() => nowTehranIsoSeconds());
  const [eodOpen, setEodOpen] = useState(false);
  const [eodText, setEodText] = useState('');
  const [eodError, setEodError] = useState('');

  const todayIso = getTodayIsoTehran();
  const todayWorkDay: WorkDay | undefined = useMemo(
    () => (me ? (workspace.workDays ?? []).find((d) => d.memberId === me.id && d.date === todayIso) : undefined),
    [workspace.workDays, me, todayIso],
  );

  const openEntry = getOpenCheckIn(todayWorkDay);
  const status = todayWorkDay ? effectiveWorkDayStatus(todayWorkDay, todayIso) : null;
  const isClosed = status === 'closed';

  useEffect(() => {
    if (!openEntry) return;
    const timer = window.setInterval(() => setNowIso(nowTehranIsoSeconds()), 1000);
    return () => window.clearInterval(timer);
  }, [openEntry]);

  if (!me) {
    return (
      <div className="card flex flex-wrap items-center justify-between gap-3 p-5" data-testid="attendance-card">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-warn-soft text-warn">
            <Clock className="size-5" aria-hidden />
          </span>
          <div>
            <b className="block text-sm">حساب شما به عضو تیم متصل نشده است</b>
            <small className="text-xs text-muted">
              برای ثبت حضور و مرخصی، مدیر سامانه باید نام کاربری شما را در پروندهٔ اعضا ثبت کند.
            </small>
          </div>
        </div>
      </div>
    );
  }

  const totalSeconds = todayWorkDay
    ? computeWorkDayDurationSeconds(todayWorkDay, openEntry ? nowIso : undefined)
    : 0;
  const weekdayIdx = getPersianWeekdayIndex(todayIso);
  const todayShift = (me.weeklySchedule ?? []).find((d) => d.dayOfWeek === weekdayIdx);
  const shiftMinutes =
    todayShift?.working && todayShift.startTime && todayShift.endTime
      ? Math.max(0, (timeToMinutes(todayShift.endTime) ?? 0) - (timeToMinutes(todayShift.startTime) ?? 0))
      : 0;
  const progressPct =
    shiftMinutes > 0 ? Math.min(100, Math.round((totalSeconds / (shiftMinutes * 60)) * 100)) : 0;

  const handleCheckIn = () => {
    if (!canEdit || openEntry || isClosed) return;
    const ts = nowTehranIsoSeconds();
    update((ws) => {
      ws.workDays ??= [];
      let day = ws.workDays.find((d) => d.memberId === me.id && d.date === todayIso);
      if (!day) {
        day = {
          id: createProjectId(),
          memberId: me.id,
          date: todayIso,
          entries: [],
          eodReport: '',
          eodSubmittedAt: '',
          status: 'in-progress',
          updatedAt: ts,
        };
        ws.workDays.push(day);
      }
      day.entries.push({ id: createProjectId(), type: 'check-in', at: ts, source: 'self', note: '' });
      day.status = 'in-progress';
      day.updatedAt = ts;
    });
  };

  const handleCheckOut = () => {
    if (!canEdit || !openEntry || isClosed) return;
    const ts = nowTehranIsoSeconds();
    update((ws) => {
      const day = (ws.workDays ?? []).find((d) => d.memberId === me.id && d.date === todayIso);
      if (!day) return;
      day.entries.push({ id: createProjectId(), type: 'check-out', at: ts, source: 'self', note: '' });
      day.updatedAt = ts;
    });
  };

  const submitEodAndClose = () => {
    const trimmed = eodText.trim();
    if (trimmed.length < 10) {
      setEodError('برای بستن روز کاری، شرح کارهای امروز (حداقل ۱۰ نویسه) الزامی است.');
      return;
    }
    const ts = nowTehranIsoSeconds();
    update((ws) => {
      const day = (ws.workDays ?? []).find((d) => d.memberId === me.id && d.date === todayIso);
      if (!day) return;
      if (getOpenCheckIn(day)) {
        day.entries.push({
          id: createProjectId(),
          type: 'check-out',
          at: ts,
          source: 'self',
          note: 'خروج نهایی همراه گزارش پایان روز',
        });
      }
      day.eodReport = trimmed;
      day.eodSubmittedAt = ts;
      day.status = 'closed';
      day.updatedAt = ts;
    });
    setEodError('');
    setEodOpen(false);
  };

  const canCloseDay = Boolean(canEdit && !isClosed && todayWorkDay && todayWorkDay.entries.length > 0);

  const eodDialog = (
    <Dialog
      open={eodOpen}
      title="پایان روز و ثبت گزارش کار"
      onClose={() => setEodOpen(false)}
      footer={
        <>
          <Button variant="secondary" onClick={() => setEodOpen(false)}>
            انصراف
          </Button>
          <Button variant="primary" icon={variant === 'clean' ? LogOut : Sparkles} onClick={submitEodAndClose}>
            خروج نهایی همراه گزارش پایان روز
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          submitEodAndClose();
        }}
      >
        <p className="text-xs text-muted">
          برای بستن روز کاری ({formatJalaliHuman(todayIso)}) نوشتن شرح کارهای انجام‌شده (حداقل ۱۰ نویسه) الزامی است.
        </p>
        <Field label="امروز روی چه چیزهایی کار کردید؟" htmlFor="eod-report-input" error={eodError}>
          <textarea
            id="eod-report-input"
            name="eodReport"
            rows={6}
            className="field min-h-36 resize-y"
            aria-invalid={Boolean(eodError) || undefined}
            placeholder="شرح کارهای انجام‌شده، موارد در دست بررسی و قدم بعدی…"
            value={eodText}
            onChange={(e) => {
              setEodText(e.target.value);
              if (eodError) setEodError('');
            }}
          />
        </Field>
      </form>
    </Dialog>
  );

  if (variant === 'clean') {
    const shiftSubtitle = todayShift?.working
      ? `جمع حضور امروز · شیفت: ${formatTimeShort(todayShift.startTime)} تا ${formatTimeShort(todayShift.endTime)}`
      : `جمع حضور امروز · ${formatJalaliHuman(todayIso)}`;

    return (
      <>
        <section className="card p-5" data-testid="attendance-card">
          {/* سربرگ: عنوان تایمر + نشانگر وضعیت */}
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-fg">
              <Timer className="size-5 text-accent" aria-hidden />
              تایمر زنده
            </h2>
            {openEntry ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-3 py-1 text-xs font-semibold text-ok">
                <span className="size-2 rounded-full bg-ok" aria-hidden />
                در حال کار
              </span>
            ) : isClosed ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                <CheckCheck className="size-3.5" aria-hidden />
                روز کاری بسته شد
              </span>
            ) : todayWorkDay && todayWorkDay.entries.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-3 py-1 text-xs font-semibold text-warn">
                <span className="size-2 rounded-full bg-warn" aria-hidden />
                خروج موقت
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted">
                <span className="size-2 rounded-full bg-muted" aria-hidden />
                آمادهٔ شروع روز کاری
              </span>
            )}
          </div>

          {/* ساعت زنده بزرگ */}
          <div className="mt-5 text-center" data-testid="live-timer">
            <div dir="ltr" className="text-4xl font-black tracking-tight tabular-nums text-fg sm:text-[2.75rem]">
              {formatDurationClock(totalSeconds)}
            </div>
            <p className="mt-1.5 text-xs text-muted">{shiftSubtitle}</p>
          </div>

          {/* نوار تایم‌لاین تمیز */}
          <CleanTimelineBar workDay={todayWorkDay} shift={todayShift} nowIso={nowIso} />

          {/* دکمه‌های ورود / خروج و پایان روز */}
          {canEdit ? (
            <div className="mt-5 flex flex-col gap-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  variant="primary"
                  icon={LogIn}
                  disabled={Boolean(openEntry) || isClosed}
                  onClick={handleCheckIn}
                  className="w-full"
                >
                  ورود
                </Button>
                <Button
                  variant="secondary"
                  icon={LogOut}
                  disabled={!openEntry || isClosed}
                  onClick={handleCheckOut}
                  className="w-full"
                >
                  خروج
                </Button>
              </div>
              <Button
                variant="secondary"
                icon={FileText}
                disabled={!canCloseDay}
                onClick={() => {
                  setEodText(todayWorkDay?.eodReport || '');
                  setEodError('');
                  setEodOpen(true);
                }}
                className="w-full"
              >
                پایان روز و ثبت گزارش کار
              </Button>
            </div>
          ) : null}

          {isClosed && todayWorkDay?.eodReport ? (
            <div className="mt-4 rounded-2xl border border-line/80 bg-surface-2/50 p-3 text-xs">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-fg">
                <FileText className="size-3.5 text-accent" aria-hidden />
                گزارش پایان روز ({formatTimeShort(todayWorkDay.eodSubmittedAt)})
              </div>
              <p className="whitespace-pre-wrap leading-6 text-muted">{todayWorkDay.eodReport}</p>
            </div>
          ) : null}
        </section>

        {eodDialog}
      </>
    );
  }

  return (
    <>
      <section className={cx('card overflow-hidden', compact ? 'p-3.5' : 'p-5')} data-testid="attendance-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <span
              className={cx(
                'grid shrink-0 place-items-center rounded-2xl',
                compact ? 'size-11' : 'size-14',
                openEntry ? 'bg-ok-soft text-ok' : isClosed ? 'bg-info-soft text-info' : 'bg-accent-soft text-accent',
              )}
            >
              {isClosed ? <CheckCircle2 className="size-6" aria-hidden /> : <Clock className="size-6" aria-hidden />}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <b className={compact ? 'text-sm' : 'text-base'}>
                  {openEntry
                    ? 'در حال کار'
                    : isClosed
                      ? 'روز کاری بسته شد'
                      : todayWorkDay
                        ? 'خروج موقت ثبت شده'
                        : 'آمادهٔ شروع روز کاری'}
                </b>
                {status ? (
                  <Badge tone={isClosed ? 'info' : openEntry ? 'ok' : 'warn'}>{WORK_DAY_STATUS_LABELS[status]}</Badge>
                ) : null}
                {todayShift?.working ? (
                  <Badge tone="neutral">
                    شیفت امروز: {formatTimeShort(todayShift.startTime)} تا {formatTimeShort(todayShift.endTime)}
                  </Badge>
                ) : (
                  <Badge tone="neutral">خارج از شیفت ثابت</Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-muted">
                {formatJalaliHuman(todayIso)}
                {openEntry ? ` · ورود جاری از ${formatTimeShort(openEntry.at)}` : ''}
                {totalSeconds > 0 ? ` · جمع امروز: ${formatDurationHuman(totalSeconds)}` : ''}
              </p>
              {!compact && shiftMinutes > 0 ? (
                <div className="mt-2.5 flex items-center gap-2">
                  <div className="h-2 w-48 overflow-hidden rounded-full bg-surface-2">
                    <div data-grow-x className="h-full rounded-full bg-accent bg-brand transition-[width]" style={{ width: `${progressPct}%` }} />
                  </div>
                  <span className="text-xs font-semibold text-muted">{toPersianDigits(progressPct)}٪ شیفت</span>
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {openEntry || totalSeconds > 0 ? (
              <div className="rounded-2xl border border-line bg-surface-2 px-4 py-2 text-center" data-testid="live-timer">
                <div dir="ltr" className="text-2xl font-extrabold tabular-nums tracking-wide text-fg sm:text-3xl">
                  {formatDurationClock(totalSeconds)}
                </div>
                <span className="block text-[11px] text-muted">{openEntry ? 'تایمر زنده' : 'جمع حضور امروز'}</span>
              </div>
            ) : null}

            {canEdit && !isClosed ? (
              <>
                {!openEntry ? (
                  <Button variant="primary" icon={LogIn} onClick={handleCheckIn}>
                    ثبت ورود
                  </Button>
                ) : (
                  <Button variant="secondary" icon={PauseCircle} onClick={handleCheckOut}>
                    خروج موقت
                  </Button>
                )}
                {todayWorkDay && todayWorkDay.entries.length > 0 ? (
                  <Button
                    variant={openEntry ? 'primary' : 'secondary'}
                    icon={LogOut}
                    onClick={() => {
                      setEodText(todayWorkDay.eodReport || '');
                      setEodError('');
                      setEodOpen(true);
                    }}
                  >
                    پایان روز و گزارش
                  </Button>
                ) : null}
              </>
            ) : null}

            {onRequestCorrection ? (
              <Button variant="ghost" size="sm" icon={PencilLine} onClick={() => onRequestCorrection(todayIso)}>
                اصلاح / ابطال تردد
              </Button>
            ) : null}
          </div>
        </div>

        {!compact ? (
          <ShiftTimelineBar workDay={todayWorkDay} shift={todayShift} nowIso={nowIso} isToday />
        ) : null}

        {!compact && todayWorkDay && todayWorkDay.entries.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <span className="text-xs font-semibold text-muted">ترددهای امروز:</span>
            {todayWorkDay.entries.map((entry) => (
              <Badge key={entry.id} tone={entry.type === 'check-in' ? 'ok' : 'neutral'}>
                {entry.type === 'check-in' ? 'ورود' : 'خروج'} {formatTimeShort(entry.at)}
              </Badge>
            ))}
          </div>
        ) : null}

        {!compact && isClosed && todayWorkDay?.eodReport ? (
          <div className="mt-3 rounded-2xl border border-line bg-surface-2/60 p-3 text-xs">
            <div className="mb-1 flex items-center gap-1.5 font-bold text-fg">
              <FileText className="size-3.5 text-accent" aria-hidden />
              گزارش پایان روز ثبت‌شده ({formatTimeShort(todayWorkDay.eodSubmittedAt)})
            </div>
            <p className="whitespace-pre-wrap text-muted">{todayWorkDay.eodReport}</p>
          </div>
        ) : null}
      </section>

      {eodDialog}
    </>
  );
}
