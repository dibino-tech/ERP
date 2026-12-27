'use client';

import { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  CalendarDays,
  CalendarOff,
  Clock,
  FileText,
  Save,
  ShieldCheck,
  UserRoundCog,
} from 'lucide-react';
import {
  calculateWeeklyScheduleHours,
  computeWorkDayDurationSeconds,
  createDefaultHrSettings,
  effectiveWorkDayStatus,
  formatDurationHuman,
  getPersianWeekdayIndex,
  hrGroupOptions,
  LEAVE_STATUS_LABELS,
  leaveDurationLabel,
  summarizeWeeklySchedule,
  WORK_DAY_STATUS_LABELS,
} from '../../../../src/hr-domain';
import type { WeeklyWorkDay } from '../../../../src/hr-domain';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../../../src/jalali';
import { roleSelectOptions } from '../../../../src/labels';
import { ALL_PERMISSIONS, findRoleById } from '../../../../src/roles';
import { Combobox } from '../../../../src/ui/combobox';
import { EmptyState } from '../../../../src/ui/empty-state';
import { AttendanceCalendar } from '../../../../src/ui/hr/attendance-calendar';
import { ManagerAttendanceDialog } from '../../../../src/ui/hr/manager-attendance-dialog';
import { ShiftTimelineBar } from '../../../../src/ui/hr/shift-timeline-bar';
import { WeeklyHoursWidget } from '../../../../src/ui/hr/weekly-hours-widget';
import { WeeklyScheduleEditor } from '../../../../src/ui/hr/weekly-schedule-editor';
import { JalaliInput } from '../../../../src/ui/jalali-input';
import { Badge, Button, Field, PageHeader, Section, Segmented } from '../../../../src/ui/primitives';
import { useToast } from '../../../../src/ui/toast';
import { useWorkspace } from '../../../../src/ui/workspace-context';

type ProfileTab = 'profile' | 'attendance' | 'leaves';

export default function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const memberId = decodeURIComponent(id);
  return <MemberDetailContent key={memberId} memberId={memberId} />;
}

function MemberDetailContent({ memberId }: { memberId: string }) {
  const { workspace, update, me, can } = useWorkspace();
  const canManageMembers = can('members.manage');
  const canManageHr = can('hr.manage');
  const canViewTeamHr = can('hr.view_team') || canManageHr;
  const canEditSelf = can('hr.self');
  const search = useSearchParams();
  const toast = useToast();

  const member = useMemo(() => workspace.members.find((m) => m.id === memberId), [workspace.members, memberId]);
  const isOwnProfile = Boolean(me && me.id === memberId);

  const initTab = (() => {
    const raw = search.get('tab');
    return raw === 'attendance' || raw === 'leaves' ? raw : 'profile';
  })();
  const [tab, setTab] = useState<ProfileTab>(initTab);

  const [name, setName] = useState(member?.name ?? '');
  const [username, setUsername] = useState(member?.username ?? '');
  const [email, setEmail] = useState(member?.email ?? '');
  const [phone, setPhone] = useState(member?.phone ?? '');
  const [roleId, setRoleId] = useState(member?.roleId ?? '');
  const [department, setDepartment] = useState(member?.department ?? '');
  const [cooperationType, setCooperationType] = useState(member?.cooperationType ?? '');
  const [employmentStatus, setEmploymentStatus] = useState(member?.employmentStatus ?? 'فعال');
    const [startDate, setStartDate] = useState(member?.startDate ?? '');
  const [notes, setNotes] = useState(member?.notes ?? '');
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyWorkDay[]>(member?.weeklySchedule ?? []);
  const [nameError, setNameError] = useState('');
  const [mgrEditDate, setMgrEditDate] = useState<string | null>(null);

  const switchTab = (next: ProfileTab) => {
    setTab(next);
    if (typeof window !== 'undefined') {
      const u = new URL(window.location.href);
      u.searchParams.set('tab', next);
      window.history.replaceState(null, '', u.toString());
    }
  };

  const memberWorkDays = useMemo(
    () => (workspace.workDays ?? []).filter((d) => d.memberId === memberId).sort((a, b) => b.date.localeCompare(a.date)),
    [workspace.workDays, memberId],
  );
  const memberLeaves = useMemo(
    () => (workspace.leaveRequests ?? []).filter((l) => l.memberId === memberId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [workspace.leaveRequests, memberId],
  );

  if (!member) {
    return (
      <div className="card">
        <EmptyState
          art="people"
          title="پروندهٔ این همکار پیدا نشد"
          text="ممکن است عضو حذف شده باشد یا شناسهٔ مسیر نادرست باشد."
          action={
            <Link href="/members" className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
              <ArrowRight className="size-4" aria-hidden />
              بازگشت به فهرست اعضا
            </Link>
          }
        />
      </div>
    );
  }

  const hrSettings = workspace.hrSettings ?? createDefaultHrSettings();
  const todayIso = getTodayIsoTehran();
  const canViewAttendance = canViewTeamHr || isOwnProfile;
  const selectedRoleDef = findRoleById(workspace.roles, roleId);
  const roleOptions = roleSelectOptions(workspace.roles);

  const saveProfile = () => {
    if (canManageMembers && !name.trim()) {
      setNameError('نام کامل همکار الزامی است.');
      return;
    }
    setNameError('');
    const scheduleHours = calculateWeeklyScheduleHours(weeklySchedule);
    update((ws) => {
      const target = ws.members.find((m) => m.id === member.id);
      if (!target) return;
      if (canManageMembers) {
        const pickedRole = findRoleById(ws.roles, roleId.trim());
        target.name = name.trim();
        target.username = username.trim();
        target.email = email.trim();
        target.phone = phone.trim();
        target.roleId = pickedRole?.id ?? '';
        target.title = pickedRole?.name ?? '';
        target.department = department.trim();
        target.cooperationType = cooperationType.trim();
        target.employmentStatus = employmentStatus.trim() || 'فعال';
        target.active = target.employmentStatus !== 'معلق' && target.employmentStatus !== 'خاتمه‌یافته';
        target.startDate = startDate;
        target.notes = notes.trim();
        target.weeklySchedule = weeklySchedule;
        if (scheduleHours > 0) target.weeklyCapacityHours = scheduleHours;
      } else if (isOwnProfile && canEditSelf) {
        target.email = email.trim();
        target.phone = phone.trim();
      }
    });
    toast('پروندهٔ همکار ذخیره شد.');
  };

  return (
    <>
      <div className="mb-3">
        <Link href="/members" className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-accent">
          <ArrowRight className="size-4" aria-hidden />
          بازگشت به فهرست اعضا
        </Link>
      </div>

      <PageHeader
        icon={UserRoundCog}
        title={member.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-1.5 pt-1">
            <Badge tone={member.active ? 'ok' : 'danger'}>{member.employmentStatus || (member.active ? 'فعال' : 'غیرفعال')}</Badge>
            {member.title ? <Badge tone="accent">{member.title}</Badge> : null}
            {member.cooperationType ? <Badge tone="info">{member.cooperationType}</Badge> : null}
            {member.department ? <Badge tone="neutral">{member.department}</Badge> : null}
            <Badge tone="neutral" icon={Clock}>
              {summarizeWeeklySchedule(member.weeklySchedule ?? [])}
            </Badge>
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManageHr ? (
              <Button variant="secondary" icon={ShieldCheck} onClick={() => setMgrEditDate(todayIso)}>
                ثبت / اصلاح مستقیم تردد
              </Button>
            ) : null}
            {canManageMembers || (isOwnProfile && canEditSelf) ? (
              <Button variant="primary" icon={Save} onClick={saveProfile}>
                ذخیرهٔ پرونده
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="mb-5">
        <Segmented<ProfileTab>
          label="بخش‌های پرونده همکار"
          value={tab}
          onChange={switchTab}
          options={[
            { value: 'profile', label: 'مشخصات و ساعت کاری', icon: UserRoundCog },
            ...(canViewAttendance
              ? [
                  { value: 'attendance' as const, label: 'حضور و گزارش‌ها', icon: CalendarDays, count: toPersianDigits(memberWorkDays.length) },
                  { value: 'leaves' as const, label: 'مرخصی‌ها', icon: CalendarOff, count: toPersianDigits(memberLeaves.length) },
                ]
              : []),
          ]}
        />
      </div>

      {tab === 'profile' ? (
        <div className="flex flex-col gap-5">
          <Section title="اطلاعات منابع انسانی" icon={UserRoundCog}>
            <form
              noValidate
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveProfile();
              }}
            >
              <Field label="نام کامل *" htmlFor="m-name" error={nameError}>
                <input
                  id="m-name"
                  name="name"
                  className="field"
                  disabled={!canManageMembers}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError('');
                  }}
                />
              </Field>
              <Field label="نام کاربری ورود" htmlFor="m-username" hint="برای اتصال خودکار به نشست ورود">
                <input
                  id="m-username"
                  name="username"
                  dir="ltr"
                  className="field"
                  disabled={!canManageMembers}
                  placeholder="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </Field>
              <Field
                label="نقش"
                htmlFor="m-role"
                hint={
                  selectedRoleDef
                    ? selectedRoleDef.isSystemAdmin
                      ? 'دسترسی کامل به تمام بخش‌های سامانه (نقش سیستمی قفل‌شده)'
                      : `${toPersianDigits(selectedRoleDef.permissions.length)} از ${toPersianDigits(ALL_PERMISSIONS.length)} مجوز فعال`
                    : 'تمام دسترسی‌های این عضو از روی نقش انتخاب‌شده تعیین می‌شود.'
                }
              >
                <Combobox
                  id="m-role"
                  name="roleId"
                  label="نقش"
                  disabled={!canManageMembers}
                  clearable
                  placeholder="نقش تعیین نشده"
                  value={roleId}
                  options={roleOptions}
                  onChange={setRoleId}
                />
              </Field>
              <Field label="بخش" htmlFor="m-dept">
                <Combobox
                  id="m-dept"
                  name="department"
                  label="بخش"
                  disabled={!canManageMembers}
                  clearable
                  value={department}
                  options={hrGroupOptions(hrSettings.departments, department)}
                  onChange={setDepartment}
                />
              </Field>
              <Field label="نوع همکاری" htmlFor="m-coop">
                <Combobox
                  id="m-coop"
                  name="cooperationType"
                  label="نوع همکاری"
                  disabled={!canManageMembers}
                  clearable
                  value={cooperationType}
                  options={hrGroupOptions(hrSettings.cooperationTypes, cooperationType)}
                  onChange={setCooperationType}
                />
              </Field>
              <Field
                label="وضعیت همکاری"
                htmlFor="m-status"
                hint="کاربران در وضعیت «معلق» یا «خاتمه‌یافته» اجازهٔ ورود به سامانه ندارند."
              >
                <Combobox
                  id="m-status"
                  name="employmentStatus"
                  label="وضعیت همکاری"
                  disabled={!canManageMembers}
                  value={employmentStatus}
                  options={hrGroupOptions(hrSettings.employmentStatuses, employmentStatus)}
                  onChange={setEmploymentStatus}
                />
              </Field>
              <Field label="ایمیل کاری" htmlFor="m-email">
                <input
                  id="m-email"
                  name="email"
                  dir="ltr"
                  className="field"
                  disabled={!canManageMembers && !(isOwnProfile && canEditSelf)}
                  placeholder="name@dibino.ir"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field label="تلفن تماس" htmlFor="m-phone">
                <input
                  id="m-phone"
                  name="phone"
                  dir="ltr"
                  className="field"
                  disabled={!canManageMembers && !(isOwnProfile && canEditSelf)}
                  placeholder="0912..."
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </Field>
              <Field label="تاریخ شروع همکاری" htmlFor="m-start">
                <JalaliInput
                  id="m-start"
                  label="تاریخ شروع همکاری"
                  placeholder="سال/ماه/روز"
                  disabled={!canManageMembers}
                  value={startDate}
                  onChange={setStartDate}
                />
              </Field>
              <Field label="یادداشت پرونده" htmlFor="m-notes" className="sm:col-span-2">
                <textarea
                  id="m-notes"
                  name="notes"
                  rows={2}
                  className="field resize-y"
                  disabled={!canManageMembers}
                  placeholder="یادداشت غیرمحرمانه…"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </Field>
            </form>
          </Section>

          <Section title="برنامهٔ ساعت کاری هفتگی (به وقت تهران)" icon={Clock}>
            <WeeklyScheduleEditor value={weeklySchedule} onChange={setWeeklySchedule} readOnly={!canManageMembers} />
          </Section>
        </div>
      ) : null}

      {tab === 'attendance' && canViewAttendance ? (
        <div className="flex flex-col gap-5">
          <WeeklyHoursWidget
            member={member}
            workDays={workspace.workDays ?? []}
            leaveRequests={workspace.leaveRequests ?? []}
            title={`عملکرد ساعات هفتهٔ جاری — ${member.name}`}
          />

          <Section
            title="تقویم حضور"
            icon={CalendarDays}
            actions={
              canManageHr ? (
                <Button size="sm" variant="primary" icon={ShieldCheck} onClick={() => setMgrEditDate(todayIso)}>
                  ثبت / اصلاح مستقیم تردد
                </Button>
              ) : null
            }
          >
            <AttendanceCalendar
              memberId={member.id}
              workDays={workspace.workDays ?? []}
              leaveRequests={workspace.leaveRequests ?? []}
              corrections={workspace.attendanceCorrections ?? []}
              onDirectEditDate={canManageHr ? (d) => setMgrEditDate(d) : undefined}
            />
          </Section>

          <Section title="گزارش‌های پایان روز و سابقهٔ روزهای کاری" icon={FileText} count={toPersianDigits(memberWorkDays.length)}>
            {memberWorkDays.length === 0 ? (
              <EmptyState art="calendar" title="هنوز روز کاری ثبت نشده است" />
            ) : (
              <ul className="flex flex-col gap-3">
                {memberWorkDays.map((wd) => {
                  const st = effectiveWorkDayStatus(wd, todayIso);
                  const shift = (member.weeklySchedule ?? []).find((s) => s.dayOfWeek === getPersianWeekdayIndex(wd.date));
                  return (
                    <li key={wd.id} className="rounded-2xl border border-line bg-surface-2/40 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <b className="text-sm">{formatJalaliHuman(wd.date)}</b>
                          <Badge tone={st === 'closed' ? 'ok' : st === 'incomplete' ? 'danger' : 'info'}>
                            {WORK_DAY_STATUS_LABELS[st]}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted">
                            جمع حضور: {formatDurationHuman(computeWorkDayDurationSeconds(wd))}
                          </span>
                          {canManageHr ? (
                            <Button size="sm" variant="secondary" icon={ShieldCheck} onClick={() => setMgrEditDate(wd.date)}>
                              ویرایش مستقیم
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <ShiftTimelineBar workDay={wd} shift={shift} isToday={wd.date === todayIso} />
                      {wd.eodReport ? (
                        <p className="mt-2.5 whitespace-pre-wrap rounded-xl bg-surface p-2.5 text-xs text-muted">
                          {wd.eodReport}
                        </p>
                      ) : (
                        <p className="mt-2 text-xs text-muted">گزارش پایان روز ثبت نشده است.</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>
      ) : null}

      {tab === 'leaves' && canViewAttendance ? (
        <Section title="سابقهٔ مرخصی‌ها" icon={CalendarOff} count={toPersianDigits(memberLeaves.length)}>
          {memberLeaves.length === 0 ? (
            <EmptyState art="calendar" title="مرخصی‌ای ثبت نشده است" />
          ) : (
            <ul className="flex flex-col gap-2.5">
              {memberLeaves.map((l) => (
                <li key={l.id} className="rounded-2xl border border-line bg-surface-2/40 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <b className="text-sm">{l.leaveType}</b>
                      <span className="mx-2 text-xs text-muted">
                        {formatJalaliHuman(l.fromDate)}
                        {l.toDate !== l.fromDate ? ` تا ${formatJalaliHuman(l.toDate)}` : ''} · {leaveDurationLabel(l)}
                      </span>
                    </div>
                    <Badge tone={l.status === 'approved' ? 'ok' : l.status === 'rejected' ? 'danger' : l.status === 'pending' ? 'warn' : l.status === 'draft' ? 'info' : 'neutral'}>
                      {LEAVE_STATUS_LABELS[l.status]}
                    </Badge>
                  </div>
                  {l.memberNote ? <p className="mt-1.5 text-xs text-muted">{l.memberNote}</p> : null}
                  {l.managerNote ? <p className="mt-1 text-xs font-medium text-danger">مدیریت: {l.managerNote}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}

      {canManageHr && mgrEditDate ? (
        <ManagerAttendanceDialog
          key={`${member.id}-${mgrEditDate}`}
          open={Boolean(mgrEditDate)}
          onClose={() => setMgrEditDate(null)}
          memberId={member.id}
          initialDate={mgrEditDate}
        />
      ) : null}
    </>
  );
}
