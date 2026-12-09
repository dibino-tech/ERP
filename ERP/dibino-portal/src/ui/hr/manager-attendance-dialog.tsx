'use client';

import { useMemo, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { ENTRY_TYPE_LABELS, nowTehranIsoSeconds } from '../../hr-domain';
import type { AttendanceEntry, AttendanceEntryType, WorkDay } from '../../hr-domain';
import { getTodayIsoTehran } from '../../jalali';
import { createProjectId } from '../../project-domain';
import { Combobox } from '../combobox';
import { Dialog } from '../dialog';
import { JalaliInput } from '../jalali-input';
import { Button, Field } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';

type DraftEntry = { id: string; type: AttendanceEntryType; at: string };

export function ManagerAttendanceDialog({
  open,
  onClose,
  memberId,
  initialDate,
}: {
  open: boolean;
  onClose: () => void;
  memberId: string;
  initialDate: string;
}) {
  const { workspace, update, isAdmin, memberName } = useWorkspace();
  const toast = useToast();
  const [date, setDate] = useState(initialDate || getTodayIsoTehran());
  const existing = useMemo(
    () => (workspace.workDays ?? []).find((d) => d.memberId === memberId && d.date === date),
    [workspace.workDays, memberId, date],
  );
  const [entries, setEntries] = useState<DraftEntry[]>(
    () =>
      (existing?.entries ?? []).map((e) => ({ ...e })) || [],
  );
  const [eodReport, setEodReport] = useState(existing?.eodReport ?? '');
  const [status, setStatus] = useState<'open' | 'closed'>(existing?.status === 'closed' ? 'closed' : 'open');
  const [error, setError] = useState('');

  // همگام‌سازی هنگام تغییر تاریخ
  const syncFromExisting = (nextDate: string) => {
    const wd = (workspace.workDays ?? []).find((d) => d.memberId === memberId && d.date === nextDate);
    setEntries((wd?.entries ?? []).map((e) => ({ ...e })));
    setEodReport(wd?.eodReport ?? '');
    setStatus(wd?.status === 'closed' ? 'closed' : 'open');
    setDate(nextDate);
    setError('');
  };

  const save = () => {
    if (!isAdmin) return;
    if (status === 'closed' && !eodReport.trim()) {
      setError('بستن روز کاری بدون گزارش پایان روز مجاز نیست.');
      return;
    }
    setError('');
    update((ws) => {
      ws.workDays ??= [];
      const idx = ws.workDays.findIndex((d) => d.memberId === memberId && d.date === date);
      const next: WorkDay = {
        id: existing?.id || createProjectId(),
        memberId,
        date,
        status: status === 'closed' ? 'closed' : 'open',
        entries: entries
          .filter((e) => e.at.trim())
          .map(
            (e): AttendanceEntry => ({
              id: e.id || createProjectId(),
              type: e.type,
              at: e.at.trim().includes('T') ? e.at.trim() : `${date}T${e.at.trim()}:00+03:30`,
            }),
          ),
        eodReport: eodReport.trim(),
      };
      if (idx >= 0) ws.workDays[idx] = next;
      else ws.workDays.push(next);
    });
    toast('تردد با دسترسی مدیریت ذخیره شد.');
    onClose();
  };

  return (
    <Dialog
      open={open}
      title={`ثبت / اصلاح مستقیم تردد — ${memberName(memberId)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            انصراف
          </Button>
          <Button variant="primary" icon={Save} onClick={save}>
            ذخیره
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="تاریخ" htmlFor="mgr-date">
          <JalaliInput
            id="mgr-date"
            label="تاریخ"
            placeholder="سال/ماه/روز"
            value={date}
            onChange={syncFromExisting}
          />
        </Field>
        <Field label="وضعیت روز" htmlFor="mgr-status">
          <Combobox
            id="mgr-status"
            name="status"
            label="وضعیت روز"
            value={status}
            options={[
              { value: 'open', label: 'باز' },
              { value: 'closed', label: 'بسته‌شده' },
            ]}
            onChange={(v) => setStatus(v === 'closed' ? 'closed' : 'open')}
          />
        </Field>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <b className="text-sm">ترددها</b>
            <Button
              size="sm"
              variant="secondary"
              icon={Plus}
              onClick={() =>
                setEntries((prev) => [
                  ...prev,
                  { id: createProjectId(), type: 'check-in', at: nowTehranIsoSeconds() },
                ])
              }
            >
              افزودن
            </Button>
          </div>
          {entries.length === 0 ? (
            <p className="text-xs text-muted">ترددی ثبت نشده است.</p>
          ) : (
            entries.map((e, i) => (
              <div key={e.id} className="grid gap-2 rounded-2xl border border-line p-2.5 sm:grid-cols-[1fr_1fr_auto]">
                <Field label="نوع" htmlFor={`mgr-type-${e.id}`}>
                  <Combobox
                    id={`mgr-type-${e.id}`}
                    name={`type-${e.id}`}
                    label="نوع"
                    value={e.type}
                    options={[
                      { value: 'check-in', label: ENTRY_TYPE_LABELS['check-in'] },
                      { value: 'check-out', label: ENTRY_TYPE_LABELS['check-out'] },
                    ]}
                    onChange={(v) =>
                      setEntries((prev) =>
                        prev.map((x, idx) => (idx === i ? { ...x, type: v === 'check-out' ? 'check-out' : 'check-in' } : x)),
                      )
                    }
                  />
                </Field>
                <Field label="زمان" htmlFor={`mgr-at-${e.id}`}>
                  <input
                    id={`mgr-at-${e.id}`}
                    name={`at-${e.id}`}
                    dir="ltr"
                    className="field"
                    value={e.at}
                    onChange={(ev) =>
                      setEntries((prev) => prev.map((x, idx) => (idx === i ? { ...x, at: ev.target.value } : x)))
                    }
                  />
                </Field>
                <div className="flex items-end">
                  <Button
                    size="sm"
                    variant="danger"
                    icon={Trash2}
                    onClick={() => setEntries((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    حذف
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        <Field label="گزارش پایان روز" htmlFor="mgr-eod" error={error}>
          <textarea
            id="mgr-eod"
            name="eodReport"
            rows={3}
            className="field resize-y"
            value={eodReport}
            onChange={(e) => {
              setEodReport(e.target.value);
              if (error) setError('');
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}
