'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import {
  buildUnifiedCalendarEvents,
  CALENDAR_EVENT_KIND_LABELS,
} from '../../../src/erp-domain';
import type { CalendarEventKind, UnifiedCalendarEvent } from '../../../src/erp-domain';
import { currentIranWeekDates, WEEKDAY_LABELS } from '../../../src/hr-domain';
import {
  formatJalaliHuman,
  getTodayIsoTehran,
  gregorianToJalali,
  JALALI_MONTHS,
  JALALI_WEEKDAYS,
  jalaliMonthLength,
  jalaliToGregorian,
  toPersianDigits,
} from '../../../src/jalali';
import { Combobox } from '../../../src/ui/combobox';
import { EmptyState } from '../../../src/ui/empty-state';
import { MeetingDialog } from '../../../src/ui/meetings/meeting-dialog';
import { Badge, Button, cx, PageHeader, Section, Segmented } from '../../../src/ui/primitives';
import { useIsMobile } from '../../../src/ui/use-mobile';
import { useWorkspace } from '../../../src/ui/workspace-context';

const pad = (n: number) => String(n).padStart(2, '0');

const ALL_KINDS: CalendarEventKind[] = [
  'attendance',
  'incomplete-day',
  'pending-correction',
  'leave',
  'meeting',
  'action-deadline',
  'milestone-deadline',
  'project-deadline',
];

const EVENT_PILL_STYLE: Record<CalendarEventKind, string> = {
  attendance: 'bg-info-soft text-info',
  'incomplete-day': 'bg-danger-soft text-danger',
  'pending-correction': 'bg-accent-soft text-accent',
  leave: 'bg-warn-soft text-warn',
  meeting: 'bg-accent-soft text-accent',
  'action-deadline': 'bg-warn-soft text-warn',
  'milestone-deadline': 'bg-info-soft text-info',
  'project-deadline': 'bg-danger-soft text-danger',
};

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export default function UnifiedCalendarPage() {
  const { workspace, user, access, can } = useWorkspace();
  const isAdmin = can('hr.view_team') || can('hr.manage');
  const canManageTeamMeetings = can('meetings.manage_team');
  const canEditProjects = can('projects.edit_own') || can('projects.edit_all');
  const isMobile = useIsMobile();
  const todayIso = getTodayIsoTehran();

  const [gy, gm, gd] = todayIso.split('-').map(Number) as [number, number, number];
  const [initY, initM] = gregorianToJalali(gy, gm, gd);

  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [scopeMode, setScopeMode] = useState<'team' | 'mine' | 'member'>(isAdmin ? 'team' : 'mine');
  const [targetMemberId, setTargetMemberId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [activeKinds, setActiveKinds] = useState<CalendarEventKind[]>([]);

  const [monthView, setMonthView] = useState({ y: initY, m: initM });
  const [weekAnchor, setWeekAnchor] = useState(todayIso);
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [meetingModalOpen, setMeetingModalOpen] = useState(false);

  const events = useMemo(
    () =>
      buildUnifiedCalendarEvents(
        workspace,
        user,
        {
          mode: isAdmin ? scopeMode : 'mine',
          targetMemberId: scopeMode === 'member' ? targetMemberId : undefined,
          projectId: projectId || undefined,
          kinds: activeKinds.length > 0 ? activeKinds : undefined,
        },
        todayIso,
      ),
    [workspace, user, isAdmin, scopeMode, targetMemberId, projectId, activeKinds, todayIso],
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<string, UnifiedCalendarEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [events]);

  const monthDays = useMemo(() => {
    const len = jalaliMonthLength(monthView.y, monthView.m);
    const out: Array<{ jd: number; iso: string; weekday: number }> = [];
    for (let jd = 1; jd <= len; jd += 1) {
      const [y, m, d] = jalaliToGregorian(monthView.y, monthView.m, jd);
      const iso = `${y}-${pad(m)}-${pad(d)}`;
      const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      out.push({ jd, iso, weekday: (jsDay + 1) % 7 });
    }
    return out;
  }, [monthView.y, monthView.m]);

  const weekDates = useMemo(() => currentIranWeekDates(weekAnchor), [weekAnchor]);
  const leadingBlanks = monthDays[0]?.weekday ?? 0;

  const shiftPeriod = (delta: number) => {
    if (viewMode === 'week') {
      setWeekAnchor((prev) => addDays(prev, delta * 7));
      return;
    }
    setMonthView((v) => {
      const next = v.m + delta;
      if (next < 1) return { y: v.y - 1, m: 12 };
      if (next > 12) return { y: v.y + 1, m: 1 };
      return { y: v.y, m: next };
    });
  };

  const toggleKind = (kind: CalendarEventKind) => {
    setActiveKinds((prev) => (prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]));
  };

  const memberOptions = useMemo(
    () => workspace.members.map((m) => ({ value: m.id, label: m.name })),
    [workspace.members],
  );
  const projectOptions = useMemo(
    () => workspace.projects.filter((p) => p.recordStatus === 'active').map((p) => ({ value: p.id, label: p.name })),
    [workspace.projects],
  );

  const selectedEvents = eventsByDate.get(selectedDate) ?? [];
  const canCreateMeeting = canManageTeamMeetings || (canEditProjects && access.fullProjectIds.length > 0);
  const mobileDays = (viewMode === 'week' ? weekDates.map((iso) => ({ iso, jd: 0 })) : monthDays).filter(
    ({ iso }) => iso === todayIso || iso === selectedDate || (eventsByDate.get(iso)?.length ?? 0) > 0,
  );

  return (
    <>
      <PageHeader
        icon={CalendarDays}
        title="تقویم یکپارچه"
        subtitle={
          isAdmin
            ? 'حضور، مرخصی، جلسات و همهٔ ددلاین‌های تیم در یک نما با فیلتر دسترسی کامل'
            : 'حضور، مرخصی، جلسات و ددلاین‌های مربوط به شما'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<'month' | 'week'>
              label="نمای تقویم"
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'month', label: 'ماهانه' },
                { value: 'week', label: 'هفتگی' },
              ]}
            />
            {canCreateMeeting ? (
              <Button variant="primary" icon={Plus} onClick={() => setMeetingModalOpen(true)}>
                جلسه در {formatJalaliHuman(selectedDate)}
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" icon={ChevronRight} onClick={() => shiftPeriod(-1)}>
              {viewMode === 'week' ? 'هفتهٔ قبل' : 'ماه قبل'}
            </Button>
            <b className="min-w-36 text-center text-sm">
              {viewMode === 'week'
                ? `${formatJalaliHuman(weekDates[0] ?? todayIso)} تا ${formatJalaliHuman(weekDates[6] ?? todayIso)}`
                : `${JALALI_MONTHS[monthView.m - 1]} ${toPersianDigits(monthView.y)}`}
            </b>
            <Button size="sm" variant="secondary" icon={ChevronLeft} onClick={() => shiftPeriod(1)}>
              {viewMode === 'week' ? 'هفتهٔ بعد' : 'ماه بعد'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setMonthView({ y: initY, m: initM });
                setWeekAnchor(todayIso);
                setSelectedDate(todayIso);
              }}
            >
              امروز
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin ? (
              <Segmented<'team' | 'mine' | 'member'>
                label="دامنهٔ تقویم"
                value={scopeMode}
                onChange={setScopeMode}
                options={[
                  { value: 'team', label: 'نمای تیمی' },
                  { value: 'mine', label: 'تقویم من' },
                  { value: 'member', label: 'یک همکار' },
                ]}
              />
            ) : null}

            {isAdmin && scopeMode === 'member' ? (
              <div className="w-48">
                <Combobox
                  id="cal-member-filter"
                  name="calMemberFilter"
                  label="انتخاب همکار"
                  placeholder="انتخاب همکار…"
                  value={targetMemberId}
                  options={memberOptions}
                  onChange={setTargetMemberId}
                />
              </div>
            ) : null}

            <div className="w-48">
              <Combobox
                id="cal-project-filter"
                name="calProjectFilter"
                label="فیلتر پروژه"
                clearable
                placeholder="همهٔ پروژه‌ها"
                value={projectId}
                options={projectOptions}
                onChange={setProjectId}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
          <span className="text-xs font-semibold text-muted">فیلتر رویدادها:</span>
          {ALL_KINDS.map((kind) => {
            const on = activeKinds.length === 0 || activeKinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                onClick={() => toggleKind(kind)}
                className={cx(
                  'rounded-full px-2.5 py-0.5 text-xs font-semibold transition-opacity',
                  EVENT_PILL_STYLE[kind],
                  !on && 'opacity-35',
                )}
              >
                {CALENDAR_EVENT_KIND_LABELS[kind]}
              </button>
            );
          })}
          {activeKinds.length > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => setActiveKinds([])}>
              نمایش همه
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <Section title={viewMode === 'week' ? 'نمای هفتگی' : 'نمای ماهانه'} icon={CalendarDays}>
            {isMobile ? (
              mobileDays.length === 0 ? (
                <EmptyState art="calendar" title="رویدادی در این بازه نیست" />
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {mobileDays.map(({ iso }) => {
                    const dayEvs = eventsByDate.get(iso) ?? [];
                    return (
                      <li key={iso}>
                        <button
                          type="button"
                          onClick={() => setSelectedDate(iso)}
                          className={cx(
                            'flex w-full flex-col gap-1.5 rounded-2xl border p-3 text-right',
                            selectedDate === iso ? 'border-accent bg-accent-soft/30' : 'border-line bg-surface-2/40',
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <b className="text-sm">{formatJalaliHuman(iso)}</b>
                            <Badge tone="neutral">{toPersianDigits(dayEvs.length)} رویداد</Badge>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {dayEvs.slice(0, 4).map((ev) => (
                              <span key={ev.id} className={cx('rounded-lg px-2 py-0.5 text-[11px] font-semibold', EVENT_PILL_STYLE[ev.kind])}>
                                {ev.title}
                              </span>
                            ))}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : viewMode === 'week' ? (
              <div className="grid grid-cols-7 gap-2" data-testid="calendar-week-grid">
                {weekDates.map((iso, idx) => {
                  const dayEvs = eventsByDate.get(iso) ?? [];
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelectedDate(iso)}
                      className={cx(
                        'flex min-h-64 flex-col items-stretch gap-1.5 rounded-2xl border p-2 text-right transition-colors',
                        iso === todayIso ? 'border-accent bg-accent-soft/25' : 'border-line bg-surface hover:border-accent/60',
                        selectedDate === iso && 'ring-2 ring-accent',
                      )}
                    >
                      <div className="border-b border-line pb-1.5">
                        <span className="block text-[11px] text-muted">{WEEKDAY_LABELS[idx as 0 | 1 | 2 | 3 | 4 | 5 | 6]}</span>
                        <b className="text-xs">{formatJalaliHuman(iso).split(' ').slice(0, 2).join(' ')}</b>
                      </div>
                      <div className="flex flex-col gap-1">
                        {dayEvs.map((ev) => (
                          <span
                            key={ev.id}
                            title={`${ev.title} — ${ev.subtitle}`}
                            className={cx('truncate rounded-lg px-1.5 py-1 text-[11px] font-semibold', EVENT_PILL_STYLE[ev.kind])}
                          >
                            {ev.title}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-1.5" data-testid="calendar-month-grid">
                {JALALI_WEEKDAYS.map((w) => (
                  <div key={w} className="py-1 text-center text-xs font-bold text-muted">
                    {w}
                  </div>
                ))}
                {Array.from({ length: leadingBlanks }).map((_, i) => (
                  <div key={`blank-${i}`} />
                ))}
                {monthDays.map(({ jd, iso }) => {
                  const dayEvs = eventsByDate.get(iso) ?? [];
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelectedDate(iso)}
                      className={cx(
                        'flex min-h-24 flex-col items-stretch gap-1 rounded-2xl border p-2 text-right transition-colors',
                        iso === todayIso ? 'border-accent bg-accent-soft/25' : 'border-line bg-surface hover:border-accent/60',
                        selectedDate === iso && 'ring-2 ring-accent',
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">{toPersianDigits(jd)}</span>
                        {dayEvs.length > 0 ? (
                          <span className="rounded-full bg-surface-2 px-1.5 text-[10px] font-bold text-muted">
                            {toPersianDigits(dayEvs.length)}
                          </span>
                        ) : null}
                      </div>
                      {dayEvs.slice(0, 3).map((ev) => (
                        <span
                          key={ev.id}
                          title={`${ev.title} (${ev.subtitle})`}
                          className={cx('truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold', EVENT_PILL_STYLE[ev.kind])}
                        >
                          {ev.title}
                        </span>
                      ))}
                      {dayEvs.length > 3 ? (
                        <span className="text-[10px] font-semibold text-muted">
                          +{toPersianDigits(dayEvs.length - 3)} مورد دیگر
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </Section>
        </div>

        <div className="xl:col-span-4">
          <Section
            title={formatJalaliHuman(selectedDate)}
            icon={CalendarDays}
            count={toPersianDigits(selectedEvents.length)}
            actions={
              canCreateMeeting ? (
                <Button size="sm" variant="secondary" icon={Plus} onClick={() => setMeetingModalOpen(true)}>
                  جلسه
                </Button>
              ) : null
            }
          >
            {selectedEvents.length === 0 ? (
              <EmptyState art="calendar" title="رویدادی برای این روز نیست" text="می‌توانید روی روزهای دیگر کلیک کنید یا جلسهٔ جدید بسازید." />
            ) : (
              <ul className="flex flex-col gap-2.5" data-testid="calendar-day-details">
                {selectedEvents.map((ev) => (
                  <li key={ev.id}>
                    <Link
                      href={ev.href}
                      className="flex flex-col gap-1.5 rounded-2xl border border-line bg-surface-2/40 p-3 transition-colors hover:border-accent"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <b className="text-sm">{ev.title}</b>
                        <Badge tone={ev.tone}>{CALENDAR_EVENT_KIND_LABELS[ev.kind]}</Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                        <span>
                          {ev.subtitle}
                          {ev.timeLabel ? ` · ${ev.timeLabel}` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-accent">
                          مشاهده
                          <ArrowLeft className="size-3.5" aria-hidden />
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      <MeetingDialog
        key={`cal-meet-${selectedDate}-${meetingModalOpen ? 'open' : 'closed'}`}
        open={meetingModalOpen}
        defaultDate={selectedDate}
        onClose={() => setMeetingModalOpen(false)}
      />
    </>
  );
}
