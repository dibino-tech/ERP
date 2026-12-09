'use client';

import { useMemo, useState } from 'react';
import { CalendarPlus, FileEdit, TriangleAlert } from 'lucide-react';
import {
  createDefaultHrSettings,
  defaultHrOptionLabel,
  findLeaveAttendanceOverlaps,
  hrGroupOptions,
  leaveDurationLabel,
  normalizeTimeInput,
  nowTehranIsoSeconds,
  timeToMinutes,
} from '../../hr-domain';
import type { LeaveRequest } from '../../hr-domain';
import { formatJalaliHuman, getTodayIsoTehran } from '../../jalali';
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
  editingLeave = null,
}: {
  open: boolean;
  onClose: () => void;
  targetMemberId: string;
  editingLeave?: LeaveRequest | null;
}) {
  const { workspace, update } = useWorkspace();
  const toast = useToast();
  const hrSettings = workspace.hrSettings ?? createDefaultHrSettings();
  const leaveTypeOptions = useMemo(
    () => hrGroupOptions(hrSettings.leaveTypes, editingLeave?.leaveType),
    [hrSettings.leaveTypes, editingLeave?.leaveType],
  );
  const defaultType = useMemo(() => defaultHrOptionLabel(hrSettings.leaveTypes), [hrSettings.leaveTypes]);

  const today = getTodayIsoTehran();
  const [leaveType, setLeaveType] = useState(editingLeave?.leaveType || defaultType);
  const [fromDate, setFromDate] = useState(editingLeave?.fromDate || today);
  const [toDate, setToDate] = useState(editingLeave?.toDate || today);
  const [fullDay, setFullDay] = useState(editingLeave ? editingLeave.fullDay : true);
  const [fromTime, setFromTime] = useState(editingLeave?.fromTime || '09:00');
  const [toTime, setToTime] = useState(editingLeave?.toTime || '12:00');
  const [memberNote, setMemberNote] = useState(editingLeave?.memberNote || '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const overlaps = useMemo(
    () =>
      fromDate && toDate && toDate >= fromDate
        ? findLeaveAttendanceOverlaps({ memberId: targetMemberId, fromDate, toDate }, workspace.workDays ?? [])
        : [],
    [targetMemberId, fromDate, toDate, workspace.workDays],
  );

  const submitWithStatus = (targetStatus: 'draft' | 'pending') => {
    const errs: Record<string, string> = {};
    const typeVal = leaveType.trim() || defaultType;
    if (!typeVal) errs.leaveType = 'نوع مرخصی الزامی است.';
    if (!fromDate) errs.fromDate = 'تاریخ شروع الزامی است.';
    if (!toDate) errs.toDate = 'تاریخ پایان الزامی است.';
    if (fromDate && toDate && toDate < fromDate) errs.toDate = 'تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.';
    if (!fullDay) {
      const s = timeToMinutes(fromTime);
      const e = timeToMinutes(toTime);
      if (s === null) errs.fromTime = 'ساعت شروع معتبر نیست.';
      if (e === null) errs.toTime = 'ساعت پایان معتبر نیست.';
      if (s !== null && e !== null && e <= s) errs.toTime = 'ساعت پایان باید بعد از ساعت شروع باشد.';
    }
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    const now = nowTehranIsoSeconds();
    update((ws) => {
      ws.leaveRequests ??= [];
      if (editingLeave) {
        const target = ws.leaveRequests.find((x) => x.id === editingLeave.id);
        if (target) {
          target.leaveType = typeVal;
          target.fromDate = fromDate;
          target.toDate = toDate;
          target.fullDay = fullDay;
          target.fromTime = fullDay ? '' : normalizeTimeInput(fromTime);
          target.toTime = fullDay ? '' : normalizeTimeInput(toTime);
          target.memberNote = memberNote.trim();
          target.status = targetStatus;
          target.updatedAt = now;
        }
      } else {
        ws.leaveRequests.unshift({
          id: createProjectId(),
          memberId: targetMemberId,
          leaveType: typeVal,
          fromDate,
          toDate,
          fullDay,
          fromTime: fullDay ? '' : normalizeTimeInput(fromTime),
          toTime: fullDay ? '' : normalizeTimeInput(toTime),
          memberNote: memberNote.trim(),
          status: targetStatus,
          reviewerId: '',
          reviewedAt: '',
          managerNote: '',
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    setErrors({});
    toast(targetStatus === 'draft' ? 'درخواست مرخصی به‌عنوان پیش‌نویس ذخیره شد.' : 'درخواست مرخصی برای تأیید مدیریت ارسال شد.');
    onClose();
  };

  return (
    <Dialog
      open={open}
      title={editingLeave ? 'ویرایش پیش‌نویس مرخصی' : 'ثبت درخواست مرخصی'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            انصراف
          </Button>
          <Button variant="secondary" icon={FileEdit} onClick={() => submitWithStatus('draft')}>
            ذخیرهٔ پیش‌نویس
          </Button>
          <Button variant="primary" icon={CalendarPlus} onClick={() => submitWithStatus('pending')}>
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
          submitWithStatus('pending');
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="نوع مرخصی *" htmlFor="leave-type" error={errors.leaveType}>
            <Combobox
              id="leave-type"
              name="leaveType"
              label="نوع مرخصی"
              value={leaveType || defaultType}
              options={leaveTypeOptions}
              invalid={Boolean(errors.leaveType)}
              onChange={(v) => {
                setLeaveType(v);
                setErrors((prev) => ({ ...prev, leaveType: '' }));
              }}
            />
          </Field>
          <Field label="از تاریخ *" htmlFor="leave-from" error={errors.fromDate}>
            <JalaliInput
              id="leave-from"
              label="از تاریخ"
              placeholder="سال/ماه/روز"
              value={fromDate}
              invalid={Boolean(errors.fromDate)}
              onChange={(iso) => {
                setFromDate(iso);
                if (iso && (!toDate || toDate < iso)) setToDate(iso);
                setErrors((prev) => ({ ...prev, fromDate: '', toDate: '' }));
              }}
            />
          </Field>
          <Field label="تا تاریخ *" htmlFor="leave-to" error={errors.toDate}>
            <JalaliInput
              id="leave-to"
              label="تا تاریخ"
              placeholder="سال/ماه/روز"
              value={toDate}
              invalid={Boolean(errors.toDate)}
              onChange={(iso) => {
                setToDate(iso);
                setErrors((prev) => ({ ...prev, toDate: '' }));
              }}
            />
          </Field>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            id="leave-hourly-toggle"
            name="hourlyToggle"
            type="checkbox"
            checked={!fullDay}
            onChange={(e) => {
              const hourly = e.target.checked;
              setFullDay(!hourly);
              if (hourly && fromDate) setToDate(fromDate);
            }}
          />
          مرخصی ساعتی است (تمام‌روز نیست)
        </label>

        {!fullDay ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="از ساعت *" htmlFor="leave-from-time" error={errors.fromTime}>
              <input
                id="leave-from-time"
                name="fromTime"
                type="time"
                dir="ltr"
                className="field"
                value={fromTime}
                onChange={(e) => {
                  setFromTime(e.target.value);
                  setErrors((prev) => ({ ...prev, fromTime: '' }));
                }}
              />
            </Field>
            <Field label="تا ساعت *" htmlFor="leave-to-time" error={errors.toTime}>
              <input
                id="leave-to-time"
                name="toTime"
                type="time"
                dir="ltr"
                className="field"
                value={toTime}
                onChange={(e) => {
                  setToTime(e.target.value);
                  setErrors((prev) => ({ ...prev, toTime: '' }));
                }}
              />
            </Field>
          </div>
        ) : null}

        {fromDate && toDate && toDate >= fromDate ? (
          <div className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
            مدت محاسبه‌شده:{' '}
            <b className="text-fg">
              {leaveDurationLabel({ fromDate, toDate, fullDay, fromTime, toTime })}
            </b>
          </div>
        ) : null}

        {overlaps.length > 0 ? (
          <div role="status" className="flex items-start gap-2 rounded-2xl border border-warn/40 bg-warn-soft p-3 text-xs text-warn">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div>
              <b>هم‌پوشانی با حضور ثبت‌شده:</b> در تاریخ‌های{' '}
              {overlaps.map((d) => formatJalaliHuman(d)).join('، ')} تردد ثبت شده است. سیستم ترددها را خودکار پاک
              نمی‌کند و تصمیم نهایی با مدیریت است.
            </div>
          </div>
        ) : null}

        <Field label="توضیح همکار (اختیاری)" htmlFor="leave-note">
          <textarea
            id="leave-note"
            name="memberNote"
            rows={3}
            className="field resize-y"
            placeholder="توضیح کوتاه دربارهٔ درخواست مرخصی…"
            value={memberNote}
            onChange={(e) => setMemberNote(e.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
