'use client';

import { useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import { formatTimeShort, nowTehranIsoSeconds } from '../../hr-domain';
import { getTodayIsoTehran } from '../../jalali';
import { createProjectId } from '../../project-domain';
import { Combobox } from '../combobox';
import { Dialog } from '../dialog';
import { JalaliInput } from '../jalali-input';
import { Button, Field } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';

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
  const { workspace, update, canEdit } = useWorkspace();
  const toast = useToast();
  const [date, setDate] = useState(initialDate || getTodayIsoTehran());
  const [entryId, setEntryId] = useState('');
  const [proposedCheckIn, setProposedCheckIn] = useState('');
  const [proposedCheckOut, setProposedCheckOut] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const workDay = useMemo(
    () => (workspace.workDays ?? []).find((d) => d.memberId === targetMemberId && d.date === date),
    [workspace.workDays, targetMemberId, date],
  );

  const entryOptions = useMemo(
    () =>
      (workDay?.entries ?? []).map((e) => ({
        value: e.id,
        label: `${e.type === 'check-in' ? 'ورود' : 'خروج'} ${formatTimeShort(e.at)}`,
      })),
    [workDay],
  );

  const submit = () => {
    if (!canEdit) return;
    const fe: Record<string, string> = {};
    if (!date) fe.date = 'تاریخ الزامی است.';
    if (!proposedCheckIn.trim() && !proposedCheckOut.trim() && !entryId) {
      fe.proposedCheckIn = 'حداقل یک زمان پیشنهادی یا رکورد هدف لازم است.';
    }
    if (!description.trim()) fe.description = 'توضیح درخواست الزامی است.';
    setErrors(fe);
    if (Object.keys(fe).length) return;

    const now = nowTehranIsoSeconds();
    update((ws) => {
      ws.attendanceCorrections ??= [];
      ws.attendanceCorrections.push({
        id: createProjectId(),
        memberId: targetMemberId,
        date,
        workDayId: workDay?.id ?? '',
        entryId,
        proposedCheckIn: proposedCheckIn.trim(),
        proposedCheckOut: proposedCheckOut.trim(),
        description: description.trim(),
        status: 'pending',
        managerNote: '',
        reviewerId: '',
        reviewedAt: '',
        createdAt: now,
        updatedAt: now,
      });
    });
    toast('درخواست اصلاح تردد ارسال شد.');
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
          <Button variant="primary" icon={Send} onClick={submit}>
            ارسال درخواست
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="تاریخ *" htmlFor="corr-date" error={errors.date}>
          <JalaliInput id="corr-date" label="تاریخ" placeholder="سال/ماه/روز" value={date} onChange={setDate} />
        </Field>
        <Field label="رکورد هدف (اختیاری)" htmlFor="corr-entry">
          <Combobox
            id="corr-entry"
            name="entryId"
            label="رکورد هدف"
            clearable
            value={entryId}
            options={entryOptions}
            onChange={setEntryId}
            placeholder={entryOptions.length ? 'انتخاب تردد' : 'ترددی در این روز نیست'}
          />
        </Field>
        <Field label="ورود پیشنهادی" htmlFor="corr-in" error={errors.proposedCheckIn}>
          <input
            id="corr-in"
            name="proposedCheckIn"
            dir="ltr"
            className="field"
            placeholder="09:15 یا ISO"
            value={proposedCheckIn}
            onChange={(e) => setProposedCheckIn(e.target.value)}
          />
        </Field>
        <Field label="خروج پیشنهادی" htmlFor="corr-out">
          <input
            id="corr-out"
            name="proposedCheckOut"
            dir="ltr"
            className="field"
            placeholder="17:30 یا ISO"
            value={proposedCheckOut}
            onChange={(e) => setProposedCheckOut(e.target.value)}
          />
        </Field>
        <Field label="توضیح *" htmlFor="corr-desc" error={errors.description} className="sm:col-span-2">
          <textarea
            id="corr-desc"
            name="description"
            rows={3}
            className="field resize-y"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
