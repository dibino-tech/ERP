'use client';

import { useMemo, useState } from 'react';
import { Clock, LogIn, LogOut, Save } from 'lucide-react';
import {
  computeWorkDayDurationSeconds,
  ENTRY_TYPE_LABELS,
  formatDurationHuman,
  formatTimeShort,
  getOpenCheckIn,
  nowTehranIsoSeconds,
} from '../../hr-domain';
import type { AttendanceEntry, WorkDay } from '../../hr-domain';
import { getTodayIsoTehran, toPersianDigits } from '../../jalali';
import { createProjectId } from '../../project-domain';
import { Badge, Button, Field, Section } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';

export function AttendanceCard({
  compact = false,
  onRequestCorrection,
}: {
  compact?: boolean;
  onRequestCorrection?: (isoDate: string) => void;
}) {
  const { workspace, update, canEdit, me } = useWorkspace();
  const toast = useToast();
  const todayIso = getTodayIsoTehran();
  const [eodReport, setEodReport] = useState('');
  const [eodError, setEodError] = useState('');

  const today = useMemo(
    () => (workspace.workDays ?? []).find((d) => d.memberId === me?.id && d.date === todayIso),
    [workspace.workDays, me?.id, todayIso],
  );
  const openIn = getOpenCheckIn(today);
  const duration = computeWorkDayDurationSeconds(today, openIn ? nowTehranIsoSeconds() : undefined);

  const ensureToday = (ws: typeof workspace): WorkDay => {
    ws.workDays ??= [];
    let wd = ws.workDays.find((d) => d.memberId === me!.id && d.date === todayIso);
    if (!wd) {
      wd = {
        id: createProjectId(),
        memberId: me!.id,
        date: todayIso,
        status: 'open',
        entries: [],
        eodReport: '',
      };
      ws.workDays.push(wd);
    }
    return wd;
  };

  const checkIn = () => {
    if (!canEdit || !me) return;
    const now = nowTehranIsoSeconds();
    update((ws) => {
      const wd = ensureToday(ws);
      if (getOpenCheckIn(wd)) return;
      wd.entries.push({ id: createProjectId(), type: 'check-in', at: now });
      wd.status = 'open';
    });
    toast('ورود ثبت شد.');
  };

  const checkOut = () => {
    if (!canEdit || !me) return;
    const now = nowTehranIsoSeconds();
    update((ws) => {
      const wd = ensureToday(ws);
      if (!getOpenCheckIn(wd)) return;
      wd.entries.push({ id: createProjectId(), type: 'check-out', at: now });
    });
    toast('خروج ثبت شد.');
  };

  const closeDay = () => {
    if (!canEdit || !me) return;
    const note = eodReport.trim();
    if (!note) {
      setEodError('برای بستن روز کاری، گزارش پایان روز الزامی است.');
      return;
    }
    setEodError('');
    const now = nowTehranIsoSeconds();
    update((ws) => {
      const wd = ensureToday(ws);
      if (getOpenCheckIn(wd)) {
        wd.entries.push({ id: createProjectId(), type: 'check-out', at: now });
      }
      wd.eodReport = note;
      wd.status = 'closed';
    });
    setEodReport('');
    toast('روز کاری با گزارش پایان روز بسته شد.');
  };

  if (!me) {
    return (
      <Section title="حضور امروز" icon={Clock}>
        <p className="py-4 text-center text-sm text-muted">حساب شما به عضو تیم وصل نیست؛ ثبت تردد ممکن نیست.</p>
      </Section>
    );
  }

  const entries: AttendanceEntry[] = today?.entries ?? [];

  return (
    <Section
      title={compact ? 'حضور امروز' : 'کارت حضور امروز'}
      icon={Clock}
      actions={
        onRequestCorrection ? (
          <Button size="sm" variant="secondary" onClick={() => onRequestCorrection(todayIso)}>
            اصلاح تردد
          </Button>
        ) : null
      }
    >
      <div data-testid="attendance-card" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={openIn ? 'ok' : today?.status === 'closed' ? 'info' : 'neutral'}>
            {openIn ? 'در حال کار' : today?.status === 'closed' ? 'روز بسته‌شده' : 'بدون ورود باز'}
          </Badge>
          <span className="text-xs text-muted">جمع امروز: {formatDurationHuman(duration)}</span>
          <span className="text-xs text-muted">{toPersianDigits(entries.length)} تردد</span>
        </div>

        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" icon={LogIn} disabled={Boolean(openIn)} onClick={checkIn}>
              ثبت ورود
            </Button>
            <Button size="sm" variant="secondary" icon={LogOut} disabled={!openIn} onClick={checkOut}>
              ثبت خروج
            </Button>
          </div>
        ) : null}

        {entries.length > 0 ? (
          <ul className="flex flex-col gap-1.5 text-xs">
            {entries.map((e) => (
              <li key={e.id} className="flex items-center justify-between rounded-xl bg-surface-2/50 px-3 py-1.5">
                <span>{ENTRY_TYPE_LABELS[e.type]}</span>
                <span className="font-semibold tabular-nums">{formatTimeShort(e.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted">هنوز ترددی برای امروز ثبت نشده است.</p>
        )}

        {canEdit && today?.status !== 'closed' ? (
          <form
            noValidate
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              closeDay();
            }}
          >
            <Field label="گزارش پایان روز *" htmlFor="attendance-eod" error={eodError}>
              <textarea
                id="attendance-eod"
                name="eodReport"
                rows={compact ? 2 : 3}
                className="field resize-y"
                placeholder="خلاصهٔ کارهای امروز…"
                value={eodReport || today?.eodReport || ''}
                onChange={(ev) => {
                  setEodReport(ev.target.value);
                  if (eodError) setEodError('');
                }}
              />
            </Field>
            <Button type="submit" size="sm" variant="primary" icon={Save}>
              بستن روز کاری
            </Button>
          </form>
        ) : today?.eodReport ? (
          <p className="whitespace-pre-wrap rounded-xl bg-surface-2/40 p-2.5 text-xs text-muted">{today.eodReport}</p>
        ) : null}
      </div>
    </Section>
  );
}
