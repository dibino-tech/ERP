'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  ListPlus,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Repeat,
  StopCircle,
  Trash2,
  User,
  UserPlus,
  Video,
} from 'lucide-react';
import {
  computeMeetingStatus,
  formatMeetingTimeRange,
  formatRecurringSummary,
  MEETING_COMPUTED_STATUS_LABELS,
  MEETING_DELIVERY_LABELS,
  MEETING_KIND_LABELS,
  meetingCompletionIssue,
} from '../../../src/erp-domain';
import type { ErpMeeting, MeetingComputedStatus } from '../../../src/erp-domain';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../../src/jalali';
import { createProjectId } from '../../../src/project-domain';
import { Combobox } from '../../../src/ui/combobox';
import { Dialog } from '../../../src/ui/dialog';
import { EmptyState } from '../../../src/ui/empty-state';
import { JalaliInput } from '../../../src/ui/jalali-input';
import { MeetingDialog } from '../../../src/ui/meetings/meeting-dialog';
import { Badge, Button, cx, Field, IconButton, PageHeader, Section, Segmented, Stat } from '../../../src/ui/primitives';
import type { Tone } from '../../../src/ui/primitives';
import { useToast } from '../../../src/ui/toast';
import { useWorkspace } from '../../../src/ui/workspace-context';

type MeetingFilter = 'all' | 'project' | 'team' | 'needs-attention';

const STATUS_TONE: Record<MeetingComputedStatus, Tone> = {
  awaiting: 'info',
  'pending-status': 'warn',
  held: 'ok',
  'not-held': 'danger',
};

export default function MeetingsPage() {
  const { workspace, update, isAdmin, canEdit, access, memberName } = useWorkspace();
  const toast = useToast();
  const todayIso = getTodayIsoTehran();

  const [filter, setFilter] = useState<MeetingFilter>('all');
  const [projectFilter, setProjectFilter] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ErpMeeting | null>(null);

  const [actionForMeeting, setActionForMeeting] = useState<ErpMeeting | null>(null);
  const [actTitle, setActTitle] = useState('');
  const [actAssignee, setActAssignee] = useState('');
  const [actDeadline, setActDeadline] = useState('');
  const [actDesc, setActDesc] = useState('');
  const [actError, setActError] = useState('');

  const meetings = useMemo(() => workspace.erpMeetings ?? [], [workspace.erpMeetings]);
  const projectById = useMemo(() => new Map(workspace.projects.map((p) => [p.id, p])), [workspace.projects]);
  const customerById = useMemo(() => new Map(workspace.customers.map((c) => [c.id, c])), [workspace.customers]);

  const canCreateMeeting = isAdmin || (canEdit && access.fullProjectIds.length > 0);
  const canEditMeeting = (m: ErpMeeting) =>
    isAdmin || (canEdit && m.kind === 'project' && access.fullProjectIds.includes(m.projectId));

  const enriched = useMemo(
    () =>
      meetings
        .map((m) => ({
          meeting: m,
          computed: computeMeetingStatus(m, todayIso),
          issue: meetingCompletionIssue(m),
        }))
        .sort((a, b) => b.meeting.date.localeCompare(a.meeting.date) || b.meeting.startTime.localeCompare(a.meeting.startTime)),
    [meetings, todayIso],
  );

  const stats = useMemo(() => {
    const upcoming = enriched.filter((x) => x.computed === 'awaiting').length;
    const pendingStatus = enriched.filter((x) => x.computed === 'pending-status').length;
    const incomplete = enriched.filter((x) => Boolean(x.issue)).length;
    const activeSeries = new Set(
      meetings.filter((m) => m.scheduleMode === 'recurring' && m.seriesId && !m.seriesStopped).map((m) => m.seriesId),
    ).size;
    return { upcoming, pendingStatus, incomplete, activeSeries };
  }, [enriched, meetings]);

  const visible = useMemo(() => {
    return enriched.filter(({ meeting, computed, issue }) => {
      if (projectFilter && meeting.projectId !== projectFilter) return false;
      if (filter === 'project') return meeting.kind === 'project';
      if (filter === 'team') return meeting.kind === 'team';
      if (filter === 'needs-attention') return computed === 'pending-status' || Boolean(issue);
      return true;
    });
  }, [enriched, filter, projectFilter]);

  const projectOptions = useMemo(
    () => workspace.projects.filter((p) => p.recordStatus === 'active').map((p) => ({ value: p.id, label: p.name })),
    [workspace.projects],
  );
  const memberOptions = useMemo(
    () => workspace.members.filter((m) => m.active).map((m) => ({ value: m.id, label: m.name })),
    [workspace.members],
  );

  const deleteOccurrence = (m: ErpMeeting) => {
    if (!canEditMeeting(m)) return;
    update((ws) => {
      ws.erpMeetings = (ws.erpMeetings ?? []).filter((x) => x.id !== m.id);
    });
    toast('این نوبت جلسه حذف شد.');
  };

  const stopSeries = (seriesId: string) => {
    if (!isAdmin || !seriesId) return;
    update((ws) => {
      ws.erpMeetings = (ws.erpMeetings ?? [])
        .filter((m) => !(m.seriesId === seriesId && m.date > todayIso && !m.manualStatus))
        .map((m) => (m.seriesId === seriesId ? { ...m, seriesStopped: true } : m));
    });
    toast('سری دوره‌ای متوقف شد و نوبت‌های آینده حذف شدند.');
  };

  const openActionModal = (m: ErpMeeting) => {
    setActionForMeeting(m);
    setActTitle('');
    setActAssignee('');
    setActDeadline('');
    setActDesc(`از جلسهٔ «${m.title}» (${formatJalaliHuman(m.date)})`);
    setActError('');
  };

  const submitActionFromMeeting = () => {
    if (!actionForMeeting || !actionForMeeting.projectId) return;
    if (!actTitle.trim()) {
      setActError('عنوان اقدام الزامی است.');
      return;
    }
    const now = new Date().toISOString();
    update((ws) => {
      const proj = ws.projects.find((p) => p.id === actionForMeeting.projectId);
      if (!proj) return;
      proj.actions.push({
        id: createProjectId(),
        title: actTitle.trim(),
        origin: 'جلسه',
        assigneeId: actAssignee,
        createdAt: todayIso,
        deadline: actDeadline,
        completedAt: '',
        status: 'open',
        description: actDesc.trim(),
      });
      proj.updatedAt = now;
    });
    toast('اقدام جدید با منشأ «جلسه» در پروژه ثبت شد.');
    setActionForMeeting(null);
  };

  return (
    <>
      <PageHeader
        icon={Video}
        title="جلسات"
        subtitle={`${toPersianDigits(meetings.length)} جلسهٔ پروژه‌ای و تیمی (موردی و دوره‌ای)`}
        actions={
          canCreateMeeting ? (
            <Button
              variant="primary"
              icon={Plus}
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              جلسهٔ جدید
            </Button>
          ) : null
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat compact icon={CalendarClock} label="در انتظار برگزاری" value={toPersianDigits(stats.upcoming)} tone="info" />
        <Stat
          compact
          icon={AlertTriangle}
          label="در انتظار تعیین وضعیت"
          value={toPersianDigits(stats.pendingStatus)}
          tone={stats.pendingStatus ? 'warn' : 'ok'}
        />
        <Stat
          compact
          icon={FileText}
          label="نیازمند صورت‌جلسه / علت"
          value={toPersianDigits(stats.incomplete)}
          tone={stats.incomplete ? 'danger' : 'ok'}
        />
        <Stat compact icon={Repeat} label="سری‌های دوره‌ای فعال" value={toPersianDigits(stats.activeSeries)} tone="accent" />
      </div>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented<MeetingFilter>
          label="فیلتر جلسات"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'همه', count: toPersianDigits(enriched.length) },
            { value: 'project', label: 'جلسات پروژه' },
            { value: 'team', label: 'جلسات تیمی' },
            {
              value: 'needs-attention',
              label: 'نیازمند تعیین وضعیت',
              count: toPersianDigits(stats.pendingStatus + stats.incomplete),
            },
          ]}
        />
        <div className="w-full sm:w-64">
          <Combobox
            id="meetings-project-filter"
            name="meetingsProjectFilter"
            label="فیلتر پروژه"
            clearable
            placeholder="همهٔ پروژه‌ها"
            value={projectFilter}
            options={projectOptions}
            onChange={setProjectFilter}
          />
        </div>
      </div>

      <Section title="فهرست جلسات" icon={Video} count={toPersianDigits(visible.length)}>
        {visible.length === 0 ? (
          <EmptyState
            art="calendar"
            title="جلسه‌ای در این نما ثبت نشده است"
            text="می‌توانید جلسات پروژه‌ای یا تیمی (موردی و دوره‌ای) با حاضرین همکار، مشتری و مهمان تایپی بسازید."
            action={
              canCreateMeeting ? (
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => {
                    setEditing(null);
                    setDialogOpen(true);
                  }}
                >
                  ساخت اولین جلسه
                </Button>
              ) : null
            }
          />
        ) : (
          <ul className="flex flex-col gap-3" data-testid="meetings-list">
            {visible.map(({ meeting: m, computed, issue }) => {
              const proj = m.projectId ? projectById.get(m.projectId) : undefined;
              const editable = canEditMeeting(m);
              const DeliveryIcon = m.deliveryMode === 'online' ? Video : m.deliveryMode === 'in-person' ? MapPin : Phone;
              return (
                <li key={m.id} className="rounded-2xl border border-line bg-surface-2/40 p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="text-base">{m.title}</b>
                        <Badge tone={STATUS_TONE[computed]}>{MEETING_COMPUTED_STATUS_LABELS[computed]}</Badge>
                        <Badge tone={m.kind === 'team' ? 'accent' : 'info'}>{MEETING_KIND_LABELS[m.kind]}</Badge>
                        {m.scheduleMode === 'recurring' ? (
                          <Badge tone={m.seriesStopped ? 'neutral' : 'ok'} icon={Repeat}>
                            {m.seriesStopped ? 'سری متوقف‌شده' : formatRecurringSummary(m)}
                          </Badge>
                        ) : null}
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
                        <span className="font-semibold text-fg">
                          {formatJalaliHuman(m.date)} · {formatMeetingTimeRange(m)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <DeliveryIcon className="size-3.5 text-accent" aria-hidden />
                          {MEETING_DELIVERY_LABELS[m.deliveryMode]}
                          {m.deliveryMode === 'in-person' && m.location ? ` (${m.location})` : ''}
                        </span>
                        {proj ? (
                          <Link href={`/projects/${encodeURIComponent(proj.id)}`} className="font-semibold text-accent hover:underline">
                            پروژه: {proj.name}
                          </Link>
                        ) : null}
                      </div>

                      {m.attendees.length > 0 ? (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {m.attendees.map((a) => (
                            <span
                              key={a.id}
                              className={cx(
                                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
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
                              {a.kind === 'member'
                                ? memberName(a.memberId)
                                : a.kind === 'customer'
                                  ? customerById.get(a.customerId)?.name ?? a.customerId
                                  : `${a.guestName} (${a.guestDescription})`}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      {issue ? (
                        <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-danger">
                          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                          ناقص: {issue}
                        </p>
                      ) : null}

                      {m.outcome ? (
                        <p className="mt-2 rounded-xl bg-surface p-2.5 text-xs text-muted">
                          <b className="text-fg">نتیجه: </b>
                          {m.outcome}
                        </p>
                      ) : null}
                      {m.notHeldReason ? (
                        <p className="mt-2 rounded-xl bg-danger-soft/40 p-2.5 text-xs text-danger">
                          <b>علت برگزار نشدن: </b>
                          {m.notHeldReason}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {m.deliveryMode === 'online' && m.onlineUrl ? (
                        <a
                          href={m.onlineUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-on-accent hover:bg-accent-strong"
                        >
                          <ExternalLink className="size-3.5" aria-hidden />
                          ورود به جلسه
                        </a>
                      ) : null}
                      {m.minutesUrl ? (
                        <a
                          href={m.minutesUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-fg hover:border-accent hover:text-accent"
                        >
                          <FileText className="size-3.5" aria-hidden />
                          صورت‌جلسه
                        </a>
                      ) : null}
                      {m.projectId && editable ? (
                        <Button size="sm" variant="secondary" icon={ListPlus} onClick={() => openActionModal(m)}>
                          ساخت اقدام
                        </Button>
                      ) : null}
                      {isAdmin && m.scheduleMode === 'recurring' && m.seriesId && !m.seriesStopped ? (
                        <Button size="sm" variant="ghost" icon={StopCircle} onClick={() => stopSeries(m.seriesId)}>
                          توقف سری
                        </Button>
                      ) : null}
                      {editable ? (
                        <>
                          <IconButton
                            icon={Pencil}
                            label="ویرایش جلسه"
                            className="size-8"
                            onClick={() => {
                              setEditing(m);
                              setDialogOpen(true);
                            }}
                          />
                          <IconButton
                            icon={Trash2}
                            label="حذف این نوبت"
                            className="size-8 text-danger hover:bg-danger-soft hover:text-danger"
                            onClick={() => deleteOccurrence(m)}
                          />
                        </>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <MeetingDialog
        key={`${editing?.id ?? 'new'}-${dialogOpen ? 'open' : 'closed'}`}
        open={dialogOpen}
        editing={editing}
        onClose={() => {
          setDialogOpen(false);
          setEditing(null);
        }}
      />

      <Dialog
        open={Boolean(actionForMeeting)}
        title={`ساخت اقدام از جلسه — ${actionForMeeting?.title ?? ''}`}
        onClose={() => setActionForMeeting(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setActionForMeeting(null)}>
              انصراف
            </Button>
            <Button variant="primary" icon={CheckCircle2} onClick={submitActionFromMeeting}>
              ثبت اقدام در پروژه
            </Button>
          </>
        }
      >
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submitActionFromMeeting();
          }}
        >
          <Field label="عنوان اقدام *" htmlFor="meet-act-title" error={actError}>
            <input
              id="meet-act-title"
              name="actTitle"
              className="field"
              aria-invalid={Boolean(actError) || undefined}
              placeholder="اقدام خروجی این جلسه…"
              value={actTitle}
              onChange={(e) => {
                setActTitle(e.target.value);
                if (actError) setActError('');
              }}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="مسئول اقدام" htmlFor="meet-act-assignee">
              <Combobox
                id="meet-act-assignee"
                name="actAssignee"
                label="مسئول اقدام"
                clearable
                value={actAssignee}
                options={memberOptions}
                onChange={setActAssignee}
              />
            </Field>
            <Field label="ددلاین" htmlFor="meet-act-deadline">
              <JalaliInput
                id="meet-act-deadline"
                label="ددلاین اقدام"
                placeholder="سال/ماه/روز"
                value={actDeadline}
                onChange={setActDeadline}
              />
            </Field>
          </div>
          <Field label="توضیح" htmlFor="meet-act-desc">
            <textarea
              id="meet-act-desc"
              name="actDesc"
              rows={2}
              className="field resize-y"
              value={actDesc}
              onChange={(e) => setActDesc(e.target.value)}
            />
          </Field>
        </form>
      </Dialog>
    </>
  );
}
