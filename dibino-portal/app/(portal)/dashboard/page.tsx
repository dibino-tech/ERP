'use client';

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  FolderKanban,
  UserRound,
  Users,
} from 'lucide-react';
import { identityKeys, refersTo } from '../../../src/access';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../../src/jalali';
import { ACTION_STATUS_LABELS } from '../../../src/labels';
import type { ActionStatus } from '../../../src/project-domain';
import { AttendanceCard } from '../../../src/ui/hr/attendance-card';
import { WeeklyHoursWidget } from '../../../src/ui/hr/weekly-hours-widget';
import { TaskPreviewModal } from '../../../src/ui/dashboard/task-preview-modal';
import type { DashboardTaskItem } from '../../../src/ui/dashboard/task-preview-modal';
import { Badge, cx, Segmented } from '../../../src/ui/primitives';
import type { Tone } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

type TaskScope = 'mine' | 'team';

const STATUS_TONE: Record<ActionStatus, Tone> = {
  open: 'info',
  'in-progress': 'warn',
  done: 'ok',
  cancelled: 'neutral',
};

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatDueLabel(deadline: string, todayIso: string, tomorrowIso: string): string {
  if (!deadline) return '';
  if (deadline === todayIso) return 'امروز';
  if (deadline === tomorrowIso) return 'فردا';
  return formatJalaliHuman(deadline);
}

function nextStatusOf(current: ActionStatus): ActionStatus {
  if (current === 'open') return 'in-progress';
  if (current === 'in-progress') return 'done';
  return 'open';
}

export default function DashboardPage() {
  const { workspace, user, me, canEdit, update, memberName } = useWorkspace();

  const [scope, setScope] = useState<TaskScope>('mine');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [showCompleted, setShowCompleted] = useState(false);
  const [previewTaskRef, setPreviewTaskRef] = useState<{ projectId: string; actionId: string } | null>(null);

  const todayIso = getTodayIsoTehran();
  const tomorrowIso = useMemo(() => addDaysIso(todayIso, 1), [todayIso]);

  const workDays = useMemo(() => workspace.workDays ?? [], [workspace.workDays]);
  const leaveRequests = useMemo(() => workspace.leaveRequests ?? [], [workspace.leaveRequests]);
  const keys = useMemo(() => identityKeys(user, workspace.members), [user, workspace.members]);

  // همهٔ اقدام‌های پروژه‌های فعال
  const allTasks = useMemo<DashboardTaskItem[]>(() => {
    const list: DashboardTaskItem[] = [];
    for (const p of workspace.projects) {
      if (p.recordStatus !== 'active') continue;
      for (const a of p.actions) {
        if (a.status === 'cancelled') continue;
        list.push({
          ...a,
          projectId: p.id,
          projectName: p.name,
          projectCode: p.code,
        });
      }
    }
    return list.sort((a, b) => {
      const aDone = a.status === 'done' ? 1 : 0;
      const bDone = b.status === 'done' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      const aInProg = a.status === 'in-progress' ? 0 : 1;
      const bInProg = b.status === 'in-progress' ? 0 : 1;
      if (aInProg !== bInProg) return aInProg - bInProg;
      return (a.deadline || '9999-99-99').localeCompare(b.deadline || '9999-99-99');
    });
  }, [workspace.projects]);

  // فهرست اعضای فعال برای فیلتر «تسک‌های تیم»
  const teamMemberOptions = useMemo(() => {
    const openCountByMember = new Map<string, number>();
    for (const t of allTasks) {
      if (t.status !== 'open' && t.status !== 'in-progress') continue;
      for (const m of workspace.members) {
        if (
          t.assigneeId === m.id ||
          (m.username && t.assigneeId === m.username) ||
          (m.name && t.assigneeId === m.name)
        ) {
          openCountByMember.set(m.id, (openCountByMember.get(m.id) ?? 0) + 1);
          break;
        }
      }
    }
    return workspace.members
      .filter((m) => m.active !== false)
      .map((m) => ({
        id: m.id,
        name: m.name || m.username || 'عضو بدون نام',
        openCount: openCountByMember.get(m.id) ?? 0,
      }))
      .sort((a, b) => b.openCount - a.openCount || a.name.localeCompare(b.name, 'fa'));
  }, [workspace.members, allTasks]);

  const filteredTasks = useMemo(() => {
    return allTasks.filter((t) => {
      if (!showCompleted && t.status === 'done') return false;
      if (scope === 'mine') {
        return refersTo(t.assigneeId, keys);
      }
      if (selectedMemberId !== 'all') {
        const target = workspace.members.find((m) => m.id === selectedMemberId);
        if (!target) return false;
        return (
          t.assigneeId === target.id ||
          (Boolean(target.username) && t.assigneeId === target.username) ||
          (Boolean(target.name) && t.assigneeId === target.name)
        );
      }
      return true;
    });
  }, [allTasks, showCompleted, scope, keys, selectedMemberId, workspace.members]);

  const previewTask = useMemo(() => {
    if (!previewTaskRef) return null;
    return (
      allTasks.find(
        (t) => t.projectId === previewTaskRef.projectId && t.id === previewTaskRef.actionId,
      ) ?? null
    );
  }, [allTasks, previewTaskRef]);

  const handleStatusChange = (task: DashboardTaskItem, nextStatus: ActionStatus) => {
    if (!canEdit) return;
    update((ws) => {
      const proj = ws.projects.find((p) => p.id === task.projectId);
      const act = proj?.actions.find((a) => a.id === task.id);
      if (!act) return;
      act.status = nextStatus;
      act.completedAt = nextStatus === 'done' ? todayIso : '';
    });
  };

  const selectedMemberObj =
    scope === 'team' && selectedMemberId !== 'all'
      ? teamMemberOptions.find((m) => m.id === selectedMemberId) ?? null
      : null;

  const panelTitle =
    scope === 'mine'
      ? 'اقدام‌های باز من'
      : selectedMemberObj
        ? `اقدام‌های ${selectedMemberObj.name}`
        : 'اقدام‌های باز تیم';

  return (
    <div className="flex flex-col gap-5" data-testid="dashboard-page">
      {/* چیدمان دو‌ستونهٔ خلوت مطابق ویدیوی معرفی لوپ: ستون راست تایمر و هفته، ستون چپ لیست اقدام‌ها */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* ستون کارکرد من (راست در RTL) */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          <AttendanceCard variant="clean" />
          {me ? (
            <WeeklyHoursWidget
              variant="clean"
              member={me}
              workDays={workDays}
              leaveRequests={leaveRequests}
            />
          ) : null}
        </div>

        {/* ستون اقدام‌ها / تسک‌ها (چپ در RTL) */}
        <section className="card flex flex-col p-5 lg:col-span-7" data-testid="dashboard-tasks-card">
          {/* سربرگ کارت اقدام‌ها */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h1 className="text-base font-bold text-fg sm:text-lg">{panelTitle}</h1>
              <span
                className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent"
                data-testid="dashboard-tasks-count"
              >
                {toPersianDigits(filteredTasks.length)} مورد
              </span>
            </div>

            <Segmented<TaskScope>
              label="محدودهٔ تسک‌ها"
              value={scope}
              onChange={(next) => setScope(next)}
              options={[
                { value: 'mine', label: 'تسک‌های من' },
                { value: 'team', label: 'تسک‌های تیم' },
              ]}
            />
          </div>

          {/* نوار فیلتر سبک برای انتخاب همکار یا نمایش انجام‌شده‌ها */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-b border-line/70 pb-3.5">
            {scope === 'team' ? (
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-xs">
                <Users className="size-4 shrink-0 text-muted" aria-hidden />
                <select
                  aria-label="فیلتر بر اساس عضو تیم"
                  data-testid="dashboard-member-filter"
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="field min-h-9 py-1.5 text-xs font-semibold"
                >
                  <option value="all">همهٔ اعضای تیم</option>
                  {teamMemberOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({toPersianDigits(m.openCount)} باز)
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="text-xs text-muted">
                برای پیش‌نمایش و رفتن به پروژه، روی هر اقدام کلیک کنید.
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowCompleted((v) => !v)}
              data-testid="dashboard-toggle-completed"
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                showCompleted
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-surface-2/60 text-muted hover:text-fg',
              )}
            >
              <CheckCircle2 className="size-3.5" aria-hidden />
              نمایش انجام‌شده‌ها
            </button>
          </div>

          {/* فهرست اقدام‌ها */}
          {filteredTasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center" data-testid="dashboard-tasks-empty">
              <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-surface-2 text-muted">
                <CheckCircle2 className="size-6" aria-hidden />
              </span>
              <b className="text-sm font-bold text-fg">اقدام بازی وجود ندارد</b>
              <p className="mt-1 text-xs text-muted">
                {scope === 'mine'
                  ? 'همهٔ اقدام‌های شما انجام شده یا هنوز اقدامی به شما سپرده نشده است.'
                  : 'با فیلتر فعلی اقدامی پیدا نشد.'}
              </p>
            </div>
          ) : (
            <div className="mt-3.5 flex flex-col gap-2" data-testid="dashboard-tasks-list">
              {filteredTasks.map((task) => {
                const isDone = task.status === 'done';
                const isInProgress = task.status === 'in-progress';
                const isOverdue = Boolean(task.deadline) && task.deadline < todayIso && !isDone;
                const dueLabel = formatDueLabel(task.deadline, todayIso, tomorrowIso);
                const assignee = memberName(task.assigneeId);

                return (
                  <div
                    key={`${task.projectId}-${task.id}`}
                    role="button"
                    tabIndex={0}
                    data-testid="dashboard-task-row"
                    onClick={() => setPreviewTaskRef({ projectId: task.projectId, actionId: task.id })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPreviewTaskRef({ projectId: task.projectId, actionId: task.id });
                      }
                    }}
                    className={cx(
                      'group flex flex-col gap-2 rounded-2xl border border-line/70 bg-surface-2/60 px-3.5 py-3 text-right transition-colors hover:border-accent/50 hover:bg-surface-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3',
                      isDone && 'opacity-65',
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <button
                        type="button"
                        aria-label={`تغییر وضعیت ${task.title}`}
                        title="تغییر سریع وضعیت"
                        disabled={!canEdit}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStatusChange(task, nextStatusOf(task.status));
                        }}
                        className={cx(
                          'mt-0.5 shrink-0 rounded-full transition-colors',
                          isDone
                            ? 'text-ok'
                            : isInProgress
                              ? 'text-warn'
                              : 'text-accent hover:text-accent/80',
                          !canEdit && 'cursor-default',
                        )}
                      >
                        {isDone ? (
                          <CheckCircle2 className="size-5" aria-hidden />
                        ) : isInProgress ? (
                          <Clock className="size-5" aria-hidden />
                        ) : (
                          <Circle className="size-5" aria-hidden />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div
                          className={cx(
                            'text-sm font-semibold leading-6 text-fg whitespace-normal break-words',
                            isDone && 'line-through text-muted',
                          )}
                        >
                          {task.title || 'اقدام بدون عنوان'}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                          <span className="inline-flex items-center gap-1 whitespace-normal break-words">
                            <FolderKanban className="size-3 shrink-0 text-accent/80" aria-hidden />
                            {task.projectName}
                          </span>
                          {scope === 'team' && assignee ? (
                            <span className="inline-flex items-center gap-1">
                              <UserRound className="size-3 shrink-0" aria-hidden />
                              {assignee}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 ps-7 sm:ps-0">
                      <Badge tone={STATUS_TONE[task.status]}>
                        {ACTION_STATUS_LABELS[task.status]}
                      </Badge>
                      {dueLabel ? (
                        <span
                          className={cx(
                            'text-xs font-medium tabular-nums',
                            isOverdue ? 'font-bold text-danger' : 'text-muted',
                          )}
                        >
                          {dueLabel}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="mt-4 text-xs text-muted">
            {scope === 'mine'
              ? 'اقدام‌هایی که مسئول آن‌ها هستید اینجا دیده می‌شوند.'
              : selectedMemberObj
                ? `اقدام‌های ثبت‌شده به نام ${selectedMemberObj.name} در پروژه‌های فعال.`
                : 'اقدام‌های ثبت‌شده در پروژه‌های فعال تیم.'}
          </p>
        </section>
      </div>

      {/* مودال پیش‌نمایش تسک با دکمهٔ «باز کردن پروژه» */}
      <TaskPreviewModal
        task={previewTask}
        assigneeName={previewTask ? memberName(previewTask.assigneeId) : ''}
        canEdit={canEdit}
        onClose={() => setPreviewTaskRef(null)}
        onStatusChange={handleStatusChange}
      />
    </div>
  );
}
