'use client';

import { useMemo, useState } from 'react';
import { PencilLine } from 'lucide-react';
import { ENTRY_TYPE_LABELS, formatTimeShort, nowTehranIsoSeconds, TIME_RE } from '../../hr-domain';
import { getTodayIsoTehran } from '../../jalali';
import { createProjectId } from '../../project-domain';
import { Combobox } from '../combobox';
import { Dialog } from '../dialog';
import { JalaliInput } from '../jalali-input';
import { Badge, Button, Field } from '../primitives';
import { useWorkspace } from '../workspace-context';

function extractHHmm(at: string): string {
  const m = at.match(/T(\d{2}:\d{2})/);
  return m ? m[1]! : '';
}

export function CorrectionDialog({
  open,
  onClose,
  targetMemberId,
  initialDate,
}: {
  open: boolean;
  onClose: () => void;
  targetMemberId: string;
  initialDate?: string;
}) {
  const { workspace, update } = useWorkspace();
  const [date, setDate] = useState(initialDate || getTodayIsoTehran());
  const [entryId, setEntryId] = useState('');
  const [proposedCheckIn, setProposedCheckIn] = useState('');
  const [proposedCheckOut, setProposedCheckOut] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const existingDay = useMemo(
    () => (workspace.workDays ?? []).find((d) => d.memberId === targetMemberId && d.date === date),
    [workspace.workDays, targetMemberId, date],
  );

  const sortedEntries = useMemo(
    () => [...(existingDay?.entries ?? [])].sort((a, b) => a.at.localeCompare(b.at)),
    [existingDay],
  );

  const entryOptions = useMemo(
    () => [
      { value: '', label: 'اصلاح کلی روز / افزودن رکورد جدید' },
      ...sortedEntries.map((e, idx) => ({
        value: e.id,
        label: `ردیف ${idx + 1}: ${ENTRY_TYPE_LABELS[e.type]} ساعت ${formatTimeShort(e.at)}`,
      })),
    ],
    [sortedEntries],
  );

  const selectedEntry = useMemo(() => sortedEntries.find((e) => e.id === entryId) ?? null, [sortedEntries, entryId]);

  const handleEntryChange = (nextId: string) => {
    setEntryId(nextId);
    const picked = sortedEntries.find((e) => e.id === nextId);
    if (!picked) return;
    const hhmm = extractHHmm(picked.at);
    if (picked.type === 'check-in') {
      setProposedCheckIn(hhmm);
      setProposedCheckOut('');
    } else {
      setProposedCheckOut(hhmm);
      setProposedCheckIn('');
    }
    setErrors((prev) => ({ ...prev, proposedCheckIn: '', proposedCheckOut: '' }));
  };

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!date) errs.date = 'انتخاب تاریخ الزامی است.';
    if (proposedCheckIn && !TIME_RE.test(proposedCheckIn)) errs.proposedCheckIn = 'ساعت ورود معتبر نیست.';
    if (proposedCheckOut && !TIME_RE.test(proposedCheckOut)) errs.proposedCheckOut = 'ساعت خروج معتبر نیست.';
    if (selectedEntry?.type === 'check-in' && !proposedCheckIn) {
      errs.proposedCheckIn = 'برای رکورد ورود انتخاب‌شده، زمان پیشنهادی ورود را وارد کنید.';
    } else if (selectedEntry?.type === 'check-out' && !proposedCheckOut) {
      errs.proposedCheckOut = 'برای رکورد خروج انتخاب‌شده، زمان پیشنهادی خروج را وارد کنید.';
    } else if (!proposedCheckIn && !proposedCheckOut) {
      errs.proposedCheckIn = 'حداقل یکی از زمان‌های پیشنهادی ورود یا خروج را وارد کنید.';
    }
    if (!description.trim()) errs.description = 'نوشتن شرح اصلاح درخواستی الزامی است.';
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    const now = nowTehranIsoSeconds();
    update((ws) => {
      ws.attendanceCorrections ??= [];
      ws.attendanceCorrections.unshift({
        id: createProjectId(),
        memberId: targetMemberId,
        date,
        workDayId: existingDay?.id ?? '',
        entryId: selectedEntry?.id ?? '',
        description: description.trim(),
        proposedCheckIn: proposedCheckIn.trim(),
        proposedCheckOut: proposedCheckOut.trim(),
        status: 'pending',
        reviewerId: '',
        reviewedAt: '',
        managerNote: '',
        createdAt: now,
        updatedAt: now,
      });
    });
    setErrors({});
    setEntryId('');
    setProposedCheckIn('');
    setProposedCheckOut('');
    setDescription('');
    onClose();
  };

  return (
    <Dialog
      open={open}
      title="درخواست اصلاح تردد"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            انصراف
          </Button>
          <Button variant="primary" icon={PencilLine} onClick={submit}>
            ارسال برای تأیید مدیریت
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-xs text-muted">
          تا زمان تأیید مدیریت، رکورد تردد قبلی تغییر نمی‌کند. پس از تأیید، زمان پیشنهادی روی همان رکورد یا روز کاری اعمال
          می‌شود.
        </p>

        <Field label="تاریخ روز کاری *" htmlFor="corr-date" error={errors.date}>
          <JalaliInput
            id="corr-date"
            label="تاریخ روز کاری"
            placeholder="سال/ماه/روز"
            value={date}
            invalid={Boolean(errors.date)}
            onChange={(iso) => {
              setDate(iso);
              setEntryId('');
              setErrors((prev) => ({ ...prev, date: '' }));
            }}
          />
        </Field>

        <div className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          <span className="font-semibold text-muted">ترددهای فعلی این روز: </span>
          {sortedEntries.length > 0 ? (
            <span className="inline-flex flex-wrap gap-1.5">
              {sortedEntries.map((e) => (
                <Badge key={e.id} tone={e.id === entryId ? 'accent' : e.type === 'check-in' ? 'ok' : 'neutral'}>
                  {ENTRY_TYPE_LABELS[e.type]} {formatTimeShort(e.at)}
                </Badge>
              ))}
            </span>
          ) : (
            <span className="text-muted">ترددی ثبت نشده است</span>
          )}
        </div>

        {sortedEntries.length > 0 ? (
          <Field
            label="رکورد تردد مورد نظر برای اصلاح (اختیاری)"
            htmlFor="corr-entry-id"
            hint="اگر رکورد خاصی را انتخاب کنید، پس از تأیید دقیقاً همان رکورد اصلاح می‌شود."
          >
            <Combobox
              id="corr-entry-id"
              name="entryId"
              label="رکورد تردد مورد نظر"
              value={entryId}
              options={entryOptions}
              onChange={handleEntryChange}
            />
          </Field>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <Field
            label={selectedEntry?.type === 'check-in' ? 'زمان پیشنهادی ورود *' : 'زمان پیشنهادی ورود (اختیاری)'}
            htmlFor="corr-in"
            error={errors.proposedCheckIn}
          >
            <input
              id="corr-in"
              name="proposedCheckIn"
              type="time"
              dir="ltr"
              disabled={selectedEntry?.type === 'check-out'}
              className="field"
              value={proposedCheckIn}
              onChange={(e) => {
                setProposedCheckIn(e.target.value);
                setErrors((prev) => ({ ...prev, proposedCheckIn: '' }));
              }}
            />
          </Field>
          <Field
            label={selectedEntry?.type === 'check-out' ? 'زمان پیشنهادی خروج *' : 'زمان پیشنهادی خروج (اختیاری)'}
            htmlFor="corr-out"
            error={errors.proposedCheckOut}
          >
            <input
              id="corr-out"
              name="proposedCheckOut"
              type="time"
              dir="ltr"
              disabled={selectedEntry?.type === 'check-in'}
              className="field"
              value={proposedCheckOut}
              onChange={(e) => {
                setProposedCheckOut(e.target.value);
                setErrors((prev) => ({ ...prev, proposedCheckOut: '' }));
              }}
            />
          </Field>
        </div>

        <Field label="شرح اصلاح درخواستی *" htmlFor="corr-desc" error={errors.description}>
          <textarea
            id="corr-desc"
            name="description"
            rows={3}
            className="field resize-y"
            aria-invalid={Boolean(errors.description) || undefined}
            placeholder="مثلاً: ورود را ۰۹:۱۵ ثبت کنید؛ فراموش کردم دکمهٔ ورود را بزنم."
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setErrors((prev) => ({ ...prev, description: '' }));
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}
