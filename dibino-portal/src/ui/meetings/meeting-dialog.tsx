'use client';

import { useMemo, useState } from 'react';
import { Building2, Plus, Repeat, User, UserPlus, Video, X } from 'lucide-react';
import {
  ATTENDEE_KIND_LABELS,
  createDefaultModuleSettings,
  generateRecurringDates,
  MEETING_DELIVERY_LABELS,
  MEETING_KIND_LABELS,
  MEETING_MANUAL_STATUS_LABELS,
  MEETING_SCHEDULE_LABELS,
} from '../../erp-domain';
import type {
  ErpMeeting,
  MeetingAttendee,
  MeetingDeliveryMode,
  MeetingKind,
  MeetingManualStatus,
  MeetingScheduleMode,
} from '../../erp-domain';
import {
  defaultHrOptionLabel,
  getPersianWeekdayIndex,
  hrGroupOptions,
  normalizeTimeInput,
  nowTehranIsoSeconds,
  TIME_RE,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
} from '../../hr-domain';
import type { WeekdayIndex } from '../../hr-domain';
import { getTodayIsoTehran, toPersianDigits } from '../../jalali';
import { createProjectId, isHttpUrl } from '../../project-domain';
import { Combobox } from '../combobox';
import { Dialog } from '../dialog';
import { JalaliInput } from '../jalali-input';
import { Badge, Button, cx, Field } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';

export function MeetingDialog({
  open,
  onClose,
  editing = null,
  defaultProjectId = '',
  defaultDate = '',
}: {
  open: boolean;
  onClose: () => void;
  editing?: ErpMeeting | null;
  defaultProjectId?: string;
  defaultDate?: string;
}) {
  const { workspace, update, user, me, access, can } = useWorkspace();
  const isAdmin = can('meetings.manage_team');
  const toast = useToast();
  const modSettings = workspace.moduleSettings ?? createDefaultModuleSettings();
  const recurrenceOptions = useMemo(
    () => hrGroupOptions(modSettings.meetingRecurrencePatterns, editing?.recurrencePattern),
    [modSettings.meetingRecurrencePatterns, editing?.recurrencePattern],
  );
  const defaultPattern = useMemo(
    () => defaultHrOptionLabel(modSettings.meetingRecurrencePatterns) || 'هفتگی',
    [modSettings.meetingRecurrencePatterns],
  );

  const allowedProjects = useMemo(
    () =>
      workspace.projects.filter(
        (p) => p.recordStatus === 'active' && (isAdmin || access.fullProjectIds.includes(p.id)),
      ),
    [workspace.projects, isAdmin, access.fullProjectIds],
  );

  const today = defaultDate || getTodayIsoTehran();
  const [title, setTitle] = useState(editing?.title ?? '');
  const [kind, setKind] = useState<MeetingKind>(
    editing?.kind ?? (defaultProjectId ? 'project' : isAdmin ? 'team' : 'project'),
  );
  const [projectId, setProjectId] = useState(editing?.projectId ?? defaultProjectId ?? allowedProjects[0]?.id ?? '');
  const [scheduleMode, setScheduleMode] = useState<MeetingScheduleMode>(editing?.scheduleMode ?? 'one-off');
  const [recurrencePattern, setRecurrencePattern] = useState(editing?.recurrencePattern || defaultPattern);
  const [recurrenceDays, setRecurrenceDays] = useState<WeekdayIndex[]>(
    editing?.recurrenceDays?.length ? editing.recurrenceDays : [getPersianWeekdayIndex(today)],
  );
  const [repeatUntil, setRepeatUntil] = useState(editing?.repeatUntil ?? '');
  const [date, setDate] = useState(editing?.date || today);
  const [startTime, setStartTime] = useState(editing?.startTime || '10:00');
  const [endTime, setEndTime] = useState(editing?.endTime || '');
  const [deliveryMode, setDeliveryMode] = useState<MeetingDeliveryMode>(editing?.deliveryMode ?? 'online');
  const [onlineUrl, setOnlineUrl] = useState(editing?.onlineUrl ?? '');
  const [location, setLocation] = useState(editing?.location ?? '');
  const [attendees, setAttendees] = useState<MeetingAttendee[]>(editing?.attendees ?? []);
  const [manualStatus, setManualStatus] = useState<MeetingManualStatus>(editing?.manualStatus ?? '');
  const [outcome, setOutcome] = useState(editing?.outcome ?? '');
  const [minutesUrl, setMinutesUrl] = useState(editing?.minutesUrl ?? '');
  const [notHeldReason, setNotHeldReason] = useState(editing?.notHeldReason ?? '');

  const [pickMemberId, setPickMemberId] = useState('');
  const [pickCustomerId, setPickCustomerId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestDescription, setGuestDescription] = useState('');
  const [guestError, setGuestError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const memberOptions = useMemo(
    () => workspace.members.filter((m) => m.active).map((m) => ({ value: m.id, label: m.name })),
    [workspace.members],
  );
  const customerOptions = useMemo(
    () =>
      workspace.customers
        .filter((c) => c.status === 'active')
        .map((c) => ({ value: c.id, label: c.representative ? `${c.name} (${c.representative})` : c.name })),
    [workspace.customers],
  );
  const projectOptions = useMemo(
    () => allowedProjects.map((p) => ({ value: p.id, label: `${p.name} (${p.code})` })),
    [allowedProjects],
  );

  const memberName = (id: string) => workspace.members.find((m) => m.id === id)?.name ?? id;
  const customerName = (id: string) => workspace.customers.find((c) => c.id === id)?.name ?? id;

  const toggleRecDay = (day: WeekdayIndex) => {
    setRecurrenceDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()));
  };

  const addMemberAttendee = (id: string) => {
    setPickMemberId('');
    if (!id || attendees.some((a) => a.kind === 'member' && a.memberId === id)) return;
    setAttendees((prev) => [
      ...prev,
      { id: createProjectId(), kind: 'member', memberId: id, customerId: '', guestName: '', guestDescription: '' },
    ]);
  };

  const addCustomerAttendee = (id: string) => {
    setPickCustomerId('');
    if (!id || attendees.some((a) => a.kind === 'customer' && a.customerId === id)) return;
    setAttendees((prev) => [
      ...prev,
      { id: createProjectId(), kind: 'customer', memberId: '', customerId: id, guestName: '', guestDescription: '' },
    ]);
  };

  const addGuestAttendee = () => {
    if (!guestName.trim() || !guestDescription.trim()) {
      setGuestError('برای مهمان تایپی، نوشتن هم نام و هم توضیح هویت (مثلاً مشاور حقوقی مشتری) الزامی است.');
      return;
    }
    setGuestError('');
    setAttendees((prev) => [
      ...prev,
      {
        id: createProjectId(),
        kind: 'guest',
        memberId: '',
        customerId: '',
        guestName: guestName.trim(),
        guestDescription: guestDescription.trim(),
      },
    ]);
    setGuestName('');
    setGuestDescription('');
  };

  const previewCount = useMemo(() => {
    if (editing || scheduleMode !== 'recurring' || !date) return 1;
    return generateRecurringDates(date, recurrencePattern, recurrenceDays, repeatUntil, 12).length;
  }, [editing, scheduleMode, date, recurrencePattern, recurrenceDays, repeatUntil]);

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = 'عنوان جلسه الزامی است.';
    if (kind === 'project' && !projectId) errs.projectId = 'برای جلسهٔ پروژه، انتخاب پروژه الزامی است.';
    if (kind === 'team' && !isAdmin) errs.kind = 'ساخت جلسهٔ تیمی فقط برای مدیر سامانه مجاز است.';
    if (!date) errs.date = 'تاریخ جلسه الزامی است.';
    if (!TIME_RE.test(normalizeTimeInput(startTime))) errs.startTime = 'ساعت شروع معتبر نیست (HH:mm).';
    if (endTime.trim() && !TIME_RE.test(normalizeTimeInput(endTime))) errs.endTime = 'ساعت پایان معتبر نیست (HH:mm).';
    if (deliveryMode === 'online') {
      if (!onlineUrl.trim()) errs.onlineUrl = 'برای جلسهٔ آنلاین ثبت لینک جلسه الزامی است.';
      else if (!isHttpUrl(onlineUrl.trim())) errs.onlineUrl = 'لینک جلسه باید با http یا https شروع شود.';
    }
    if (minutesUrl.trim() && !isHttpUrl(minutesUrl.trim())) {
      errs.minutesUrl = 'لینک صورت‌جلسه باید با http یا https شروع شود.';
    }
    if (scheduleMode === 'recurring' && recurrencePattern !== 'ماهانه' && recurrenceDays.length === 0) {
      errs.recurrenceDays = 'حداقل یک روز هفته برای تکرار انتخاب کنید.';
    }
    if (manualStatus === 'held' && !outcome.trim() && !minutesUrl.trim()) {
      errs.outcome = 'وقتی جلسه «برگزار شد» است، نتیجه یا لینک صورت‌جلسه الزامی است.';
    }
    if (manualStatus === 'not-held' && !notHeldReason.trim()) {
      errs.notHeldReason = 'وقتی جلسه «برگزار نشد» است، نوشتن علت الزامی است.';
    }
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    const now = nowTehranIsoSeconds();
    if (editing) {
      update((ws) => {
        ws.erpMeetings ??= [];
        const target = ws.erpMeetings.find((m) => m.id === editing.id);
        if (!target) return;
        target.title = title.trim();
        target.kind = kind;
        target.projectId = kind === 'project' ? projectId : projectId || '';
        target.date = date;
        target.startTime = normalizeTimeInput(startTime);
        target.endTime = normalizeTimeInput(endTime);
        target.deliveryMode = deliveryMode;
        target.onlineUrl = deliveryMode === 'online' ? onlineUrl.trim() : '';
        target.location = deliveryMode === 'in-person' ? location.trim() : '';
        target.attendees = attendees;
        target.manualStatus = manualStatus;
        target.outcome = outcome.trim();
        target.minutesUrl = minutesUrl.trim();
        target.notHeldReason = notHeldReason.trim();
        target.updatedAt = now;
      });
      toast('جلسه به‌روزرسانی شد.');
      onClose();
      return;
    }

    const dates =
      scheduleMode === 'recurring'
        ? generateRecurringDates(date, recurrencePattern, recurrenceDays, repeatUntil, 12)
        : [date];
    const seriesId = scheduleMode === 'recurring' ? createProjectId() : '';

    update((ws) => {
      ws.erpMeetings ??= [];
      for (const occDate of dates) {
        ws.erpMeetings.push({
          id: createProjectId(),
          title: title.trim(),
          kind,
          projectId: kind === 'project' ? projectId : projectId || '',
          scheduleMode,
          recurrencePattern: scheduleMode === 'recurring' ? recurrencePattern : '',
          recurrenceDays: scheduleMode === 'recurring' ? recurrenceDays : [],
          repeatUntil: scheduleMode === 'recurring' ? repeatUntil : '',
          seriesId,
          seriesStopped: false,
          date: occDate,
          startTime: normalizeTimeInput(startTime),
          endTime: normalizeTimeInput(endTime),
          deliveryMode,
          onlineUrl: deliveryMode === 'online' ? onlineUrl.trim() : '',
          location: deliveryMode === 'in-person' ? location.trim() : '',
          attendees: attendees.map((a) => ({ ...a, id: createProjectId() })),
          manualStatus: dates.length === 1 ? manualStatus : '',
          outcome: dates.length === 1 ? outcome.trim() : '',
          minutesUrl: dates.length === 1 ? minutesUrl.trim() : '',
          notHeldReason: dates.length === 1 ? notHeldReason.trim() : '',
          createdBy: me?.id ?? user.username,
          createdAt: now,
          updatedAt: now,
        });
      }
    });

    toast(
      dates.length > 1
        ? `${toPersianDigits(dates.length)} نوبت جلسهٔ دوره‌ای ثبت شد.`
        : 'جلسه با موفقیت ثبت شد.',
    );
    onClose();
  };

  return (
    <Dialog
      open={open}
      title={editing ? 'ویرایش جلسه' : 'ثبت جلسهٔ جدید'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            انصراف
          </Button>
          <Button variant="primary" icon={Video} onClick={submit}>
            {editing
              ? 'ذخیرهٔ تغییرات'
              : scheduleMode === 'recurring'
                ? `ثبت ${toPersianDigits(previewCount)} نوبت جلسه`
                : 'ذخیرهٔ جلسه'}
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
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="عنوان جلسه *" htmlFor="meet-title" error={errors.title}>
            <input
              id="meet-title"
              name="title"
              className="field"
              aria-invalid={Boolean(errors.title) || undefined}
              placeholder="مثلاً: Pulse هفتگی پروژه یا جلسهٔ تیم محصول"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setErrors((p) => ({ ...p, title: '' }));
              }}
            />
          </Field>

          <Field label="گونهٔ جلسه *" htmlFor="meet-kind" error={errors.kind}>
            <Combobox
              id="meet-kind"
              name="kind"
              label="گونهٔ جلسه"
              disabled={!isAdmin || Boolean(defaultProjectId)}
              value={kind}
              options={(Object.keys(MEETING_KIND_LABELS) as MeetingKind[])
                .filter((k) => isAdmin || k === 'project')
                .map((k) => ({ value: k, label: MEETING_KIND_LABELS[k] }))}
              onChange={(v) => setKind((v as MeetingKind) || 'project')}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={kind === 'project' ? 'پروژهٔ مرتبط *' : 'پروژهٔ مرتبط (اختیاری)'}
            htmlFor="meet-project"
            error={errors.projectId}
          >
            <Combobox
              id="meet-project"
              name="projectId"
              label="پروژهٔ مرتبط"
              clearable={kind === 'team'}
              disabled={Boolean(defaultProjectId) && !editing}
              value={projectId}
              options={projectOptions}
              invalid={Boolean(errors.projectId)}
              onChange={(v) => {
                setProjectId(v);
                setErrors((p) => ({ ...p, projectId: '' }));
              }}
            />
          </Field>

          {!editing ? (
            <Field label="موردی یا دوره‌ای *" htmlFor="meet-schedule-mode">
              <Combobox
                id="meet-schedule-mode"
                name="scheduleMode"
                label="موردی یا دوره‌ای"
                disabled={!isAdmin}
                value={scheduleMode}
                options={(Object.keys(MEETING_SCHEDULE_LABELS) as MeetingScheduleMode[]).map((k) => ({
                  value: k,
                  label: MEETING_SCHEDULE_LABELS[k],
                }))}
                onChange={(v) => setScheduleMode((v as MeetingScheduleMode) || 'one-off')}
              />
            </Field>
          ) : (
            <div className="flex items-end pb-1">
              <Badge tone="neutral" icon={Repeat}>
                {editing.scheduleMode === 'recurring'
                  ? `نوبت مستقل از سری ${editing.recurrencePattern || 'دوره‌ای'}`
                  : 'جلسهٔ موردی'}
              </Badge>
            </div>
          )}
        </div>

        {!editing && scheduleMode === 'recurring' ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/50 p-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="الگوی تکرار *" htmlFor="meet-rec-pattern">
                <Combobox
                  id="meet-rec-pattern"
                  name="recurrencePattern"
                  label="الگوی تکرار"
                  value={recurrencePattern}
                  options={recurrenceOptions}
                  onChange={(v) => setRecurrencePattern(v || defaultPattern)}
                />
              </Field>
              <Field label="تا تاریخ تکرار (اختیاری)" htmlFor="meet-rec-until" hint="اگر خالی باشد ۱۲ نوبت آینده ساخته می‌شود">
                <JalaliInput
                  id="meet-rec-until"
                  label="تا تاریخ تکرار"
                  placeholder="سال/ماه/روز"
                  value={repeatUntil}
                  onChange={setRepeatUntil}
                />
              </Field>
            </div>

            {recurrencePattern !== 'ماهانه' ? (
              <div>
                <div className="mb-1.5 text-xs font-semibold text-muted">روزهای تکرار در هفته *</div>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_ORDER.map((day) => {
                    const active = recurrenceDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleRecDay(day)}
                        className={cx(
                          'rounded-xl px-2.5 py-1 text-xs font-semibold transition-colors',
                          active ? 'bg-accent text-on-accent' : 'border border-line bg-surface text-muted hover:text-fg',
                        )}
                      >
                        {WEEKDAY_LABELS[day]}
                      </button>
                    );
                  })}
                </div>
                {errors.recurrenceDays ? (
                  <p role="alert" className="mt-1 text-xs font-medium text-danger">
                    {errors.recurrenceDays}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={scheduleMode === 'recurring' && !editing ? 'تاریخ اولین جلسه *' : 'تاریخ *'} htmlFor="meet-date" error={errors.date}>
            <JalaliInput
              id="meet-date"
              label="تاریخ جلسه"
              placeholder="سال/ماه/روز"
              value={date}
              invalid={Boolean(errors.date)}
              onChange={(iso) => {
                setDate(iso);
                setErrors((p) => ({ ...p, date: '' }));
              }}
            />
          </Field>
          <Field label="ساعت شروع *" htmlFor="meet-start" error={errors.startTime}>
            <input
              id="meet-start"
              name="startTime"
              type="time"
              dir="ltr"
              className="field"
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                setErrors((p) => ({ ...p, startTime: '' }));
              }}
            />
          </Field>
          <Field label="ساعت پایان (اختیاری)" htmlFor="meet-end" error={errors.endTime}>
            <input
              id="meet-end"
              name="endTime"
              type="time"
              dir="ltr"
              className="field"
              value={endTime}
              onChange={(e) => {
                setEndTime(e.target.value);
                setErrors((p) => ({ ...p, endTime: '' }));
              }}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="نوع برگزاری *" htmlFor="meet-delivery">
            <Combobox
              id="meet-delivery"
              name="deliveryMode"
              label="نوع برگزاری"
              value={deliveryMode}
              options={(Object.keys(MEETING_DELIVERY_LABELS) as MeetingDeliveryMode[]).map((k) => ({
                value: k,
                label: MEETING_DELIVERY_LABELS[k],
              }))}
              onChange={(v) => setDeliveryMode((v as MeetingDeliveryMode) || 'online')}
            />
          </Field>
          {deliveryMode === 'online' ? (
            <Field label="لینک جلسه *" htmlFor="meet-url" error={errors.onlineUrl} className="sm:col-span-2">
              <input
                id="meet-url"
                name="onlineUrl"
                dir="ltr"
                className="field"
                aria-invalid={Boolean(errors.onlineUrl) || undefined}
                placeholder="https://meet.google.com/..."
                value={onlineUrl}
                onChange={(e) => {
                  setOnlineUrl(e.target.value);
                  setErrors((p) => ({ ...p, onlineUrl: '' }));
                }}
              />
            </Field>
          ) : deliveryMode === 'in-person' ? (
            <Field label="محل برگزاری (اختیاری)" htmlFor="meet-location" className="sm:col-span-2">
              <input
                id="meet-location"
                name="location"
                className="field"
                placeholder="دفتر دیبینو یا نشانی جلسه حضوری"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </Field>
          ) : (
            <div className="flex items-end pb-2 text-xs text-muted sm:col-span-2">
              جلسه به‌صورت تماس تلفنی برگزار می‌شود.
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/40 p-3.5">
          <div className="flex items-center justify-between">
            <b className="text-xs font-bold text-fg">حاضرین جلسه ({toPersianDigits(attendees.length)})</b>
            <span className="text-[11px] text-muted">همکار، مشتری یا مهمان تایپی با توضیح هویت</span>
          </div>

          {attendees.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {attendees.map((a) => (
                <span
                  key={a.id}
                  className={cx(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
                    a.kind === 'member'
                      ? 'bg-ok-soft text-ok'
                      : a.kind === 'customer'
                        ? 'bg-info-soft text-info'
                        : 'bg-warn-soft text-warn',
                  )}
                >
                  {a.kind === 'member' ? (
                    <User className="size-3" aria-hidden />
                  ) : a.kind === 'customer' ? (
                    <Building2 className="size-3" aria-hidden />
                  ) : (
                    <UserPlus className="size-3" aria-hidden />
                  )}
                  <span>
                    {a.kind === 'member'
                      ? `${memberName(a.memberId)} · ${ATTENDEE_KIND_LABELS.member}`
                      : a.kind === 'customer'
                        ? `${customerName(a.customerId)} · ${ATTENDEE_KIND_LABELS.customer}`
                        : `${a.guestName} (${a.guestDescription})`}
                  </span>
                  <button
                    type="button"
                    aria-label="حذف حاضر"
                    onClick={() => setAttendees((prev) => prev.filter((x) => x.id !== a.id))}
                    className="rounded-full p-0.5 hover:bg-black/10"
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="افزودن همکار" htmlFor="meet-add-member">
              <Combobox
                id="meet-add-member"
                name="pickMember"
                label="انتخاب همکار"
                placeholder="جست‌وجو و انتخاب همکار…"
                value={pickMemberId}
                options={memberOptions}
                onChange={addMemberAttendee}
              />
            </Field>
            <Field label="افزودن مشتری" htmlFor="meet-add-customer">
              <Combobox
                id="meet-add-customer"
                name="pickCustomer"
                label="انتخاب مشتری"
                placeholder="جست‌وجو و انتخاب مشتری…"
                value={pickCustomerId}
                options={customerOptions}
                onChange={addCustomerAttendee}
              />
            </Field>
          </div>

          <div className="grid gap-2 sm:grid-cols-[1fr_1.3fr_auto] sm:items-end">
            <Field label="نام مهمان تایپی" htmlFor="meet-guest-name">
              <input
                id="meet-guest-name"
                name="guestName"
                className="field"
                placeholder="نام فرد خارج از سیستم"
                value={guestName}
                onChange={(e) => {
                  setGuestName(e.target.value);
                  if (guestError) setGuestError('');
                }}
              />
            </Field>
            <Field label="توضیح هویت (اجباری برای مهمان)" htmlFor="meet-guest-desc">
              <input
                id="meet-guest-desc"
                name="guestDescription"
                className="field"
                placeholder="مثلاً: مشاور حقوقی مشتری"
                value={guestDescription}
                onChange={(e) => {
                  setGuestDescription(e.target.value);
                  if (guestError) setGuestError('');
                }}
              />
            </Field>
            <Button size="sm" variant="secondary" icon={Plus} onClick={addGuestAttendee} className="min-h-10">
              افزودن مهمان
            </Button>
          </div>
          {guestError ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {guestError}
            </p>
          ) : null}
        </div>

        {editing || scheduleMode === 'one-off' ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/40 p-3.5">
            <Field label="تعیین وضعیت دستی (پس از موعد)" htmlFor="meet-manual-status">
              <Combobox
                id="meet-manual-status"
                name="manualStatus"
                label="وضعیت دستی جلسه"
                clearable
                placeholder="خودکار (در انتظار برگزاری / تعیین وضعیت)"
                value={manualStatus}
                options={(Object.keys(MEETING_MANUAL_STATUS_LABELS) as Array<Exclude<MeetingManualStatus, ''>>).map(
                  (k) => ({ value: k, label: MEETING_MANUAL_STATUS_LABELS[k] }),
                )}
                onChange={(v) => {
                  setManualStatus((v as MeetingManualStatus) || '');
                  setErrors((p) => ({ ...p, outcome: '', notHeldReason: '' }));
                }}
              />
            </Field>

            {manualStatus === 'held' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="خلاصهٔ نتیجه *" htmlFor="meet-outcome" error={errors.outcome}>
                  <textarea
                    id="meet-outcome"
                    name="outcome"
                    rows={2}
                    className="field resize-y"
                    placeholder="تصمیم‌های کلیدی جلسه…"
                    value={outcome}
                    onChange={(e) => {
                      setOutcome(e.target.value);
                      setErrors((p) => ({ ...p, outcome: '' }));
                    }}
                  />
                </Field>
                <Field label="لینک صورت‌جلسه (گوگل‌درایو / داک)" htmlFor="meet-minutes-url" error={errors.minutesUrl}>
                  <input
                    id="meet-minutes-url"
                    name="minutesUrl"
                    dir="ltr"
                    className="field"
                    placeholder="https://docs.google.com/..."
                    value={minutesUrl}
                    onChange={(e) => {
                      setMinutesUrl(e.target.value);
                      setErrors((p) => ({ ...p, minutesUrl: '', outcome: '' }));
                    }}
                  />
                </Field>
              </div>
            ) : null}

            {manualStatus === 'not-held' ? (
              <Field label="علت برگزار نشدن *" htmlFor="meet-not-held-reason" error={errors.notHeldReason}>
                <textarea
                  id="meet-not-held-reason"
                  name="notHeldReason"
                  rows={2}
                  className="field resize-y"
                  placeholder="چرا این جلسه برگزار نشد؟"
                  value={notHeldReason}
                  onChange={(e) => {
                    setNotHeldReason(e.target.value);
                    setErrors((p) => ({ ...p, notHeldReason: '' }));
                  }}
                />
              </Field>
            ) : null}
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
