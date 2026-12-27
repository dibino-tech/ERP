'use client';

import { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react';
import {
  getPersianWeekdayIndex,
  normalizeTimeInput,
  nowTehranIsoSeconds,
  TIME_RE,
  WORK_DAY_STATUS_LABELS,
} from '../../hr-domain';
import type { AttendanceEntrySource, AttendanceEntryType, WorkDay, WorkDayStatus } from '../../hr-domain';
import { formatJalaliHuman, getTodayIsoTehran } from '../../jalali';
import { createProjectId } from '../../project-domain';
import { Combobox } from '../combobox';
import { Dialog } from '../dialog';
import { JalaliInput } from '../jalali-input';
import { Button, Field, IconButton } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';

interface EditableEntry {
  id: string;
  type: AttendanceEntryType;
  time: string;
  source: AttendanceEntrySource;
  note: string;
}

const TYPE_OPTIONS = [
  { value: 'check-in', label: 'ورود' },
  { value: 'check-out', label: 'خروج' },
];

const STATUS_OPTIONS = (Object.keys(WORK_DAY_STATUS_LABELS) as WorkDayStatus[]).map((value) => ({
  value,
  label: WORK_DAY_STATUS_LABELS[value],
}));

function extractHHmm(at: string): string {
  const m = at.match(/T(\d{2}:\d{2})/);
  return m ? m[1]! : '';
}

function toEditableEntries(day: WorkDay | undefined): EditableEntry[] {
  if (!day) return [];
  return [...day.entries]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((e) => ({
      id: e.id,
      type: e.type,
      time: extractHHmm(e.at),
      source: e.source,
      note: e.note,
    }));
}

/**
 * ابزار ثبت یا اصلاح مستقیم تردد توسط مدیریت (بخش ۲.۱ و ۵.۵ PRD):
 * امکان ویرایش رکوردهای ورود/خروج، بستن روزهای ناقص یا بازگشایی یک روز کاری برای هر همکار.
 */
export function ManagerAttendanceDialog({
  open,
  onClose,
  memberId,
  initialDate,
}: {
  open: boolean;
  onClose: () => void;
  memberId: string;
  initialDate?: string;
}) {
  const { workspace, update, can } = useWorkspace();
  const isAdmin = can('hr.manage');
  const toast = useToast();

  const member = useMemo(() => workspace.members.find((m) => m.id === memberId), [workspace.members, memberId]);
  const [date, setDate] = useState(initialDate || getTodayIsoTehran());

  const existingDay = useMemo(
    () => (workspace.workDays ?? []).find((d) => d.memberId === memberId && d.date === date),
    [workspace.workDays, memberId, date],
  );

  const [loadedKey, setLoadedKey] = useState(`${memberId}::${date}`);
  const [entries, setEntries] = useState<EditableEntry[]>(() => toEditableEntries(existingDay));
  const [status, setStatus] = useState<WorkDayStatus>(() => existingDay?.status ?? 'in-progress');
  const [eodReport, setEodReport] = useState(() => existingDay?.eodReport ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // وقتی تاریخ در دیالوگ عوض می‌شود، داده‌های همان روز کاری بارگذاری شود
  const currentKey = `${memberId}::${date}`;
  if (loadedKey !== currentKey) {
    setLoadedKey(currentKey);
    setEntries(toEditableEntries(existingDay));
    setStatus(existingDay?.status ?? 'in-progress');
    setEodReport(existingDay?.eodReport ?? '');
    setErrors({});
  }

  if (!isAdmin || !member) return null;

  const addEntry = (type: AttendanceEntryType) => {
    const weekday = getPersianWeekdayIndex(date);
    const shift = (member.weeklySchedule ?? []).find((s) => s.dayOfWeek === weekday);
    const defaultTime =
      type === 'check-in'
        ? (shift?.working && shift.startTime ? shift.startTime : '09:00')
        : (shift?.working && shift.endTime ? shift.endTime : '18:00');
    setEntries((prev) => [
      ...prev,
      { id: createProjectId(), type, time: defaultTime, source: 'manager', note: 'ثبت مستقیم مدیریت' },
    ]);
    setErrors((prev) => ({ ...prev, entries: '' }));
  };

  const quickCompleteIncompleteDay = () => {
    const weekday = getPersianWeekdayIndex(date);
    const shift = (member.weeklySchedule ?? []).find((s) => s.dayOfWeek === weekday);
    const endDefault = shift?.working && shift.endTime ? shift.endTime : '18:00';
    const sorted = [...entries].sort((a, b) => a.time.localeCompare(b.time));
    const last = sorted[sorted.length - 1];
    const nextEntries =
      last && last.type === 'check-in'
        ? [
            ...sorted,
            {
              id: createProjectId(),
              type: 'check-out' as const,
              time: endDefault,
              source: 'manager' as const,
              note: 'بستن روز ناقص توسط مدیریت',
            },
          ]
        : sorted;
    setEntries(nextEntries);
    if (!eodReport.trim()) {
      setEodReport('تکمیل و بسته شده به‌صورت مستقیم توسط مدیریت.');
    }
    setStatus('closed');
    setErrors({});
  };

  const save = () => {
    const errs: Record<string, string> = {};
    if (!date) errs.date = 'انتخاب تاریخ الزامی است.';
    for (let i = 0; i < entries.length; i += 1) {
      if (!TIME_RE.test(normalizeTimeInput(entries[i]!.time))) {
        errs.entries = `زمان ردیف ${i + 1} معتبر نیست (HH:mm).`;
        break;
      }
    }
    if (status === 'closed' && !eodReport.trim()) {
      errs.eodReport = 'برای بستن روز کاری، ثبت متن گزارش پایان روز الزامی است.';
    }
    const sortedEntries = [...entries].sort((a, b) => a.time.localeCompare(b.time));
    if (status === 'closed' && sortedEntries.length > 0 && sortedEntries[sortedEntries.length - 1]!.type === 'check-in') {
      errs.entries = 'برای بستن روز کاری، آخرین رکورد نمی‌تواند «ورود باز» باشد؛ یک «خروج» اضافه کنید.';
    }
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    const now = nowTehranIsoSeconds();
    const mapped = sortedEntries.map((e) => ({
      id: e.id,
      type: e.type,
      at: `${date}T${normalizeTimeInput(e.time)}:00`,
      source: e.source,
      note: e.note.trim(),
    }));

    update((ws) => {
      ws.workDays ??= [];
      const idx = ws.workDays.findIndex((d) => d.memberId === memberId && d.date === date);
      const nextDay: WorkDay = {
        id: idx >= 0 ? ws.workDays[idx]!.id : createProjectId(),
        memberId,
        date,
        status,
        entries: mapped,
        eodReport: eodReport.trim(),
        eodSubmittedAt: eodReport.trim() ? (idx >= 0 && ws.workDays[idx]!.eodSubmittedAt ? ws.workDays[idx]!.eodSubmittedAt : now) : '',
        updatedAt: now,
      };
      if (idx >= 0) ws.workDays[idx] = nextDay;
      else ws.workDays.push(nextDay);
    });

    toast(`تردد ${member.name} برای ${formatJalaliHuman(date)} ذخیره شد.`);
    onClose();
  };

  return (
    <Dialog
      open={open}
      title={`ثبت و اصلاح مستقیم تردد — ${member.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            انصراف
          </Button>
          <Button variant="primary" icon={Save} onClick={save}>
            ذخیرهٔ تردد
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/60 p-3 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-fg">
            <ShieldCheck className="size-4 text-accent" aria-hidden />
            اصلاح مستقیم مدیریت (بدون نیاز به ثبت درخواست)
          </span>
          <Button size="sm" variant="secondary" icon={CheckCircle2} onClick={quickCompleteIncompleteDay}>
            تکمیل و بستن سریع روز
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="تاریخ روز کاری *" htmlFor="mgr-att-date" error={errors.date}>
            <JalaliInput
              id="mgr-att-date"
              label="تاریخ روز کاری"
              placeholder="سال/ماه/روز"
              value={date}
              invalid={Boolean(errors.date)}
              onChange={(iso) => {
                setDate(iso);
                setErrors((prev) => ({ ...prev, date: '' }));
              }}
            />
          </Field>
          <Field label="وضعیت روز کاری *" htmlFor="mgr-att-status">
            <Combobox
              id="mgr-att-status"
              name="workDayStatus"
              label="وضعیت روز کاری"
              value={status}
              options={STATUS_OPTIONS}
              onChange={(v) => setStatus((v as WorkDayStatus) || 'in-progress')}
            />
          </Field>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted">رکوردهای ورود و خروج این روز</span>
            <div className="flex gap-1.5">
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => addEntry('check-in')}>
                افزودن ورود
              </Button>
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => addEntry('check-out')}>
                افزودن خروج
              </Button>
            </div>
          </div>

          {entries.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-3 text-center text-xs text-muted">
              ترددی ثبت نشده است؛ با دکمه‌های بالا ورود یا خروج اضافه کنید.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {entries.map((entry, idx) => (
                <li
                  key={entry.id}
                  className="grid grid-cols-1 gap-2 rounded-2xl border border-line bg-surface-2/40 p-2.5 sm:grid-cols-[120px_110px_1fr_auto] sm:items-center"
                >
                  <Combobox
                    id={`mgr-entry-type-${idx}`}
                    name={`mgrEntryType-${idx}`}
                    label="نوع تردد"
                    value={entry.type}
                    options={TYPE_OPTIONS}
                    onChange={(v) =>
                      setEntries((prev) =>
                        prev.map((x) =>
                          x.id === entry.id ? { ...x, type: (v as AttendanceEntryType) || 'check-in', source: 'manager' } : x,
                        ),
                      )
                    }
                  />
                  <input
                    id={`mgr-entry-time-${idx}`}
                    name={`mgrEntryTime-${idx}`}
                    type="time"
                    dir="ltr"
                    className="field !min-h-10 text-center"
                    value={entry.time}
                    onChange={(ev) =>
                      setEntries((prev) =>
                        prev.map((x) => (x.id === entry.id ? { ...x, time: ev.target.value, source: 'manager' } : x)),
                      )
                    }
                  />
                  <input
                    id={`mgr-entry-note-${idx}`}
                    name={`mgrEntryNote-${idx}`}
                    className="field !min-h-10 text-xs"
                    placeholder="یادداشت (اختیاری)"
                    value={entry.note}
                    onChange={(ev) =>
                      setEntries((prev) =>
                        prev.map((x) => (x.id === entry.id ? { ...x, note: ev.target.value, source: 'manager' } : x)),
                      )
                    }
                  />
                  <IconButton
                    icon={Trash2}
                    label="حذف رکورد"
                    className="size-9 text-danger hover:bg-danger-soft hover:text-danger"
                    onClick={() => setEntries((prev) => prev.filter((x) => x.id !== entry.id))}
                  />
                </li>
              ))}
            </ul>
          )}

          {errors.entries ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {errors.entries}
            </p>
          ) : null}
        </div>

        <Field label="گزارش پایان روز" htmlFor="mgr-att-eod" error={errors.eodReport}>
          <textarea
            id="mgr-att-eod"
            name="eodReport"
            rows={3}
            className="field resize-y"
            aria-invalid={Boolean(errors.eodReport) || undefined}
            placeholder="گزارش کار انجام‌شده در این روز (برای وضعیت «بسته‌شده» الزامی است)…"
            value={eodReport}
            onChange={(e) => {
              setEodReport(e.target.value);
              setErrors((prev) => ({ ...prev, eodReport: '' }));
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}
