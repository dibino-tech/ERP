'use client';

import { useState } from 'react';
import { Save, Send } from 'lucide-react';
import { createDefaultHrSettings, hrGroupOptions, nowTehranIsoSeconds } from '../../hr-domain';
import type { LeaveRequest, LeaveStatus } from '../../hr-domain';
import { createProjectId } from '../../project-domain';
import { Combobox } from '../combobox';
import { Dialog } from '../dialog';
import { JalaliInput } from '../jalali-input';
import { Button, Field } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';

export function LeaveDialog({
  open,
  onClose,
  targetMemberId,
  editingLeave,
}: {
  open: boolean;
  onClose: () => void;
  targetMemberId: string;
  editingLeave?: LeaveRequest | null;
}) {
  const { workspace, update, canEdit } = useWorkspace();
  const toast = useToast();
  const hr = workspace.hrSettings ?? createDefaultHrSettings();

  const [leaveType, setLeaveType] = useState(editingLeave?.leaveType ?? hr.leaveTypes[0] ?? 'استحقاقی');
  const [fromDate, setFromDate] = useState(editingLeave?.fromDate ?? '');
  const [toDate, setToDate] = useState(editingLeave?.toDate ?? '');
  const [fromTime, setFromTime] = useState(editingLeave?.fromTime ?? '');
  const [toTime, setToTime] = useState(editingLeave?.toTime ?? '');
  const [memberNote, setMemberNote] = useState(editingLeave?.memberNote ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = (status: LeaveStatus) => {
    if (!canEdit) return;
    const fe: Record<string, string> = {};
    if (!leaveType.trim()) fe.leaveType = 'نوع مرخصی الزامی است.';
    if (!fromDate) fe.fromDate = 'تاریخ شروع الزامی است.';
    if (!toDate) fe.toDate = 'تاریخ پایان الزامی است.';
    if (fromDate && toDate && toDate < fromDate) fe.toDate = 'تاریخ پایان نمی‌تواند قبل از شروع باشد.';
    setErrors(fe);
    if (Object.keys(fe).length) return;

    const now = nowTehranIsoSeconds();
    update((ws) => {
      ws.leaveRequests ??= [];
      if (editingLeave) {
        const target = ws.leaveRequests.find((x) => x.id === editingLeave.id);
        if (!target || (target.status !== 'draft' && editingLeave.status === 'draft')) return;
        if (target.status !== 'draft') return;
        target.leaveType = leaveType.trim();
        target.fromDate = fromDate;
        target.toDate = toDate;
        target.fromTime = fromTime.trim();
        target.toTime = toTime.trim();
        target.memberNote = memberNote.trim();
        target.status = status;
        target.updatedAt = now;
      } else {
        ws.leaveRequests.push({
          id: createProjectId(),
          memberId: targetMemberId,
          leaveType: leaveType.trim(),
          fromDate,
          toDate,
          fromTime: fromTime.trim(),
          toTime: toTime.trim(),
          status,
          memberNote: memberNote.trim(),
          managerNote: '',
          reviewerId: '',
          reviewedAt: '',
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    toast(status === 'draft' ? 'پیش‌نویس مرخصی ذخیره شد.' : 'درخواست مرخصی ارسال شد.');
    onClose();
  };

  return (
    <Dialog
      open={open}
      title={editingLeave ? 'ویرایش پیش‌نویس مرخصی' : 'ثبت درخواست مرخصی'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            انصراف
          </Button>
          <Button variant="secondary" icon={Save} onClick={() => save('draft')}>
            ذخیره پیش‌نویس
          </Button>
          <Button variant="primary" icon={Send} onClick={() => save('pending')}>
            ارسال برای تأیید
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save('pending');
        }}
      >
        <Field label="نوع مرخصی *" htmlFor="leave-type" error={errors.leaveType}>
          <Combobox
            id="leave-type"
            name="leaveType"
            label="نوع مرخصی"
            value={leaveType}
            options={hrGroupOptions(hr.leaveTypes, leaveType)}
            onChange={setLeaveType}
            allowCustom
          />
        </Field>
        <div className="hidden sm:block" />
        <Field label="از تاریخ *" htmlFor="leave-from" error={errors.fromDate}>
          <JalaliInput id="leave-from" label="از تاریخ" placeholder="سال/ماه/روز" value={fromDate} onChange={setFromDate} />
        </Field>
        <Field label="تا تاریخ *" htmlFor="leave-to" error={errors.toDate}>
          <JalaliInput id="leave-to" label="تا تاریخ" placeholder="سال/ماه/روز" value={toDate} onChange={setToDate} />
        </Field>
        <Field label="از ساعت (اختیاری، برای مرخصی ساعتی)" htmlFor="leave-from-time">
          <input
            id="leave-from-time"
            name="fromTime"
            dir="ltr"
            className="field"
            placeholder="09:00"
            value={fromTime}
            onChange={(e) => setFromTime(e.target.value)}
          />
        </Field>
        <Field label="تا ساعت (اختیاری)" htmlFor="leave-to-time">
          <input
            id="leave-to-time"
            name="toTime"
            dir="ltr"
            className="field"
            placeholder="13:00"
            value={toTime}
            onChange={(e) => setToTime(e.target.value)}
          />
        </Field>
        <Field label="توضیح همکار" htmlFor="leave-note" className="sm:col-span-2">
          <textarea
            id="leave-note"
            name="memberNote"
            rows={3}
            className="field resize-y"
            value={memberNote}
            onChange={(e) => setMemberNote(e.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
