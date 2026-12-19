'use client';

import Link from 'next/link';
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  FolderKanban,
  Tag,
  UserRound,
} from 'lucide-react';
import { formatJalaliHuman, getTodayIsoTehran } from '../../jalali';
import { ACTION_STATUS_LABELS } from '../../labels';
import type { ActionStatus, ProjectAction } from '../../project-domain';
import { Dialog } from '../dialog';
import { Badge, Button, cx } from '../primitives';
import type { Tone } from '../primitives';

export interface DashboardTaskItem extends ProjectAction {
  projectId: string;
  projectName: string;
  projectCode?: string;
}

const STATUS_TONE: Record<ActionStatus, Tone> = {
  open: 'info',
  'in-progress': 'warn',
  done: 'ok',
  cancelled: 'neutral',
};

const QUICK_STATUSES: Array<{ value: ActionStatus; label: string; icon: typeof Circle }> = [
  { value: 'open', label: 'باز', icon: Circle },
  { value: 'in-progress', label: 'در حال انجام', icon: Clock },
  { value: 'done', label: 'انجام‌شده', icon: CheckCircle2 },
];

export function TaskPreviewModal({
  task,
  assigneeName,
  canEdit,
  onClose,
  onStatusChange,
}: {
  task: DashboardTaskItem | null;
  assigneeName: string;
  canEdit: boolean;
  onClose: () => void;
  onStatusChange: (task: DashboardTaskItem, nextStatus: ActionStatus) => void;
}) {
  if (!task) return null;

  const todayIso = getTodayIsoTehran();
  const isOverdue =
    Boolean(task.deadline) &&
    task.deadline < todayIso &&
    (task.status === 'open' || task.status === 'in-progress');

  return (
    <Dialog
      open={Boolean(task)}
      title="پیش‌نمایش اقدام"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            بستن
          </Button>
          <Link
            href={`/projects/${task.projectId}`}
            onClick={onClose}
            data-testid="task-preview-open-project"
            className="press inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-accent bg-brand px-4 py-2 text-sm font-semibold text-on-accent shadow-sm hover:opacity-95"
          >
            <ExternalLink className="size-4 shrink-0" aria-hidden />
            باز کردن پروژه
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-5" data-testid="task-preview-modal">
        {/* عنوان و وضعیت */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-base font-bold leading-relaxed text-fg whitespace-normal break-words">
              {task.title || 'اقدام بدون عنوان'}
            </h3>
            <Badge tone={STATUS_TONE[task.status]}>
              {ACTION_STATUS_LABELS[task.status]}
            </Badge>
          </div>

          {canEdit ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="me-1 text-xs text-muted">تغییر سریع وضعیت:</span>
              {QUICK_STATUSES.map((st) => {
                const Icon = st.icon;
                const active = task.status === st.value;
                return (
                  <button
                    key={st.value}
                    type="button"
                    onClick={() => onStatusChange(task, st.value)}
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                      active
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-surface-2/60 text-muted hover:border-accent/50 hover:text-fg',
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden />
                    {st.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* اطلاعات کلیدی */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="flex items-center gap-2.5 rounded-2xl border border-line/80 bg-surface-2/50 px-3.5 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <FolderKanban className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] text-muted">پروژه</div>
              <div className="text-sm font-semibold text-fg whitespace-normal break-words">
                {task.projectName}
                {task.projectCode ? (
                  <span dir="ltr" className="ms-1.5 font-mono text-xs text-muted">
                    ({task.projectCode})
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-2xl border border-line/80 bg-surface-2/50 px-3.5 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-surface text-muted">
              <UserRound className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] text-muted">مسئول</div>
              <div className="text-sm font-semibold text-fg whitespace-normal break-words">
                {assigneeName || 'تعیین نشده'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-2xl border border-line/80 bg-surface-2/50 px-3.5 py-2.5">
            <span
              className={cx(
                'grid size-8 shrink-0 place-items-center rounded-xl',
                isOverdue ? 'bg-danger-soft text-danger' : 'bg-surface text-muted',
              )}
            >
              <CalendarClock className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] text-muted">ددلاین</div>
              <div className={cx('text-sm font-semibold', isOverdue ? 'text-danger' : 'text-fg')}>
                {task.deadline ? formatJalaliHuman(task.deadline) : 'تعیین نشده'}
                {isOverdue ? ' (معوق)' : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-2xl border border-line/80 bg-surface-2/50 px-3.5 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-surface text-muted">
              <Tag className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] text-muted">منشأ</div>
              <div className="text-sm font-semibold text-fg whitespace-normal break-words">
                {task.origin || 'ثبت مستقیم'}
              </div>
            </div>
          </div>
        </div>

        {/* توضیحات */}
        <div className="rounded-2xl border border-line/80 bg-surface-2/40 p-4">
          <div className="mb-1.5 text-xs font-bold text-muted">توضیحات</div>
          {task.description?.trim() ? (
            <p className="whitespace-pre-wrap break-words text-sm leading-7 text-fg">
              {task.description}
            </p>
          ) : (
            <p className="text-sm text-muted">توضیحی برای این اقدام ثبت نشده است.</p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
