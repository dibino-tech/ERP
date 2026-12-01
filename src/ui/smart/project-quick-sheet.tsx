'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  Circle,
  ExternalLink,
  Flag,
  FolderOpen,
  ListTodo,
  Receipt,
  UserRound,
} from 'lucide-react';
import { HEALTH_LABELS, nowTehran, projectInsight } from '../../dashboard';
import type { ProjectHealth } from '../../dashboard';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../jalali';
import { ACTION_STATUS_LABELS, MILESTONE_STATUS_LABELS, stageLabel, tarazLabel } from '../../labels';
import { Sheet } from '../sheet';
import { Badge, cx } from '../primitives';
import type { Tone } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';

const HEALTH_TONE: Record<ProjectHealth, Tone> = {
  critical: 'danger',
  'at-risk': 'warn',
  healthy: 'ok',
  paused: 'neutral',
  done: 'info',
};

export function ProjectQuickSheet({
  projectId,
  onClose,
}: {
  projectId: string | null;
  onClose: () => void;
}) {
  const { workspace, update, canEdit, access, memberName } = useWorkspace();
  const toast = useToast();
  const project = projectId ? workspace.projects.find((p) => p.id === projectId) ?? null : null;

  if (!project) return null;

  const todayIso = getTodayIsoTehran();
  const partial = access.partialProjectIds.includes(project.id);
  const insight = projectInsight(project, { today: todayIso, now: nowTehran() });
  const openActions = project.actions.filter((a) => a.status === 'open' || a.status === 'in-progress');
  const activeMilestones = project.milestoneDetails.filter((m) => m.status !== 'delivered');

  const markActionDone = (actionId: string, prevStatus: 'open' | 'in-progress', title: string) => {
    if (!canEdit) return;
    const now = new Date().toISOString();
    update((ws) => {
      const p = ws.projects.find((x) => x.id === project.id);
      const a = p?.actions.find((x) => x.id === actionId);
      if (!p || !a) return;
      a.status = 'done';
      a.completedAt = todayIso;
      p.updatedAt = now;
    });
    toast(`اقدام «${title}» انجام شد.`, 'ok', {
      action: {
        label: 'واگرد',
        onClick: () => {
          update((ws) => {
            const p = ws.projects.find((x) => x.id === project.id);
            const a = p?.actions.find((x) => x.id === actionId);
            if (!p || !a) return;
            a.status = prevStatus;
            a.completedAt = '';
            p.updatedAt = new Date().toISOString();
          });
        },
      },
    });
  };

  return (
    <Sheet
      open={Boolean(project)}
      title={project.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-1.5">
          <span dir="ltr">{project.code}</span>
          <span>·</span>
          <span>{project.client || 'بدون مشتری'}</span>
        </span>
      }
      onClose={onClose}
      footer={
        <>
          {project.keyDocuments.driveFolderUrl ? (
            <a
              href={project.keyDocuments.driveFolderUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-fg hover:border-accent hover:text-accent"
            >
              <ExternalLink className="size-3.5" aria-hidden />
              پوشهٔ درایو
            </a>
          ) : null}
          <Link
            href={`/projects/${encodeURIComponent(project.id)}`}
            onClick={onClose}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-strong"
          >
            <FolderOpen className="size-3.5" aria-hidden />
            باز کردن صفحهٔ کامل پروژه
            <ArrowLeft className="size-3.5" aria-hidden />
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={HEALTH_TONE[insight.health]}>{HEALTH_LABELS[insight.health]}</Badge>
          <Badge tone="accent">{stageLabel(project.stage)}</Badge>
          <Badge tone={project.orderStatus ? 'info' : 'neutral'} icon={Receipt}>
            {tarazLabel(project.orderStatus)}
          </Badge>
          {insight.score !== null ? (
            <Badge tone="neutral">امتیاز اولویت: {toPersianDigits(insight.score)}</Badge>
          ) : null}
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-line bg-surface-2/50 p-3.5 text-xs">
          <div>
            <dt className="text-muted">مالک پروژه</dt>
            <dd className="mt-0.5 flex items-center gap-1 font-bold text-fg">
              <UserRound className="size-3.5 text-accent" aria-hidden />
              {project.owner ? memberName(project.owner) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-muted">مدیر فنی</dt>
            <dd className="mt-0.5 font-bold text-fg">
              {project.technicalManager ? memberName(project.technicalManager) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-muted">بخش</dt>
            <dd className="mt-0.5 font-bold text-fg">{project.department || project.team || '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">ددلاین نهایی</dt>
            <dd className="mt-0.5 font-bold text-fg">
              {project.finalDeadline ? formatJalaliHuman(project.finalDeadline) : 'ثبت نشده'}
            </dd>
          </div>
        </dl>

        {insight.progress !== null ? (
          <div className="rounded-2xl border border-line bg-surface-2/40 p-3">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-muted">پیشرفت مایلستون‌ها</span>
              <b className="text-accent">{toPersianDigits(insight.progress)}٪</b>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${insight.progress}%` }} />
            </div>
          </div>
        ) : null}

        {/* اقدامات باز با قابلیت تیک سریع و Undo */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-fg">
              <ListTodo className="size-4 text-accent" aria-hidden />
              اقدام‌های باز ({toPersianDigits(openActions.length)})
            </h3>
            <Link
              href={`/projects/${encodeURIComponent(project.id)}?tab=actions`}
              onClick={onClose}
              className="text-xs font-semibold text-accent hover:underline"
            >
              همهٔ اقدام‌ها
            </Link>
          </div>
          {openActions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line p-3 text-center text-xs text-muted">
              اقدام بازی ثبت نشده است.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {openActions.slice(0, 6).map((a) => {
                const overdue = Boolean(a.deadline && a.deadline < todayIso);
                return (
                  <li
                    key={a.id}
                    className="flex items-start justify-between gap-2 rounded-2xl border border-line bg-surface-2/40 p-2.5 text-xs"
                  >
                    <div className="flex min-w-0 items-start gap-2">
                      {canEdit ? (
                        <button
                          type="button"
                          aria-label={`انجام شد: ${a.title}`}
                          title="ثبت به‌عنوان انجام‌شده (با قابلیت واگرد)"
                          onClick={() =>
                            markActionDone(a.id, a.status === 'in-progress' ? 'in-progress' : 'open', a.title)
                          }
                          className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-ok-soft hover:text-ok"
                        >
                          <Circle className="size-3.5" aria-hidden />
                        </button>
                      ) : null}
                      <div className="min-w-0">
                        <b className="block truncate text-fg">{a.title}</b>
                        <span className="text-[11px] text-muted">
                          {a.assigneeId ? memberName(a.assigneeId) : 'بدون مسئول'} · {ACTION_STATUS_LABELS[a.status]}
                        </span>
                      </div>
                    </div>
                    <Badge tone={overdue ? 'danger' : a.deadline ? 'neutral' : 'warn'}>
                      {a.deadline ? formatJalaliHuman(a.deadline) : 'بی‌ددلاین'}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* مایلستون‌های در جریان */}
        {!partial ? (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-fg">
                <Flag className="size-4 text-accent" aria-hidden />
                مایلستون‌های باز ({toPersianDigits(activeMilestones.length)})
              </h3>
              <Link
                href={`/projects/${encodeURIComponent(project.id)}?tab=milestones`}
                onClick={onClose}
                className="text-xs font-semibold text-accent hover:underline"
              >
                مشاهده
              </Link>
            </div>
            {activeMilestones.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line p-3 text-center text-xs text-muted">
                مایلستون بازی وجود ندارد.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {activeMilestones.slice(0, 5).map((ms) => {
                  const due = ms.customerDeadline || ms.developerDeadline;
                  const overdue = Boolean(due && due < todayIso);
                  return (
                    <li
                      key={ms.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/40 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <b className="block truncate text-fg">{ms.title}</b>
                        <span className="text-[11px] text-muted">{MILESTONE_STATUS_LABELS[ms.status]}</span>
                      </div>
                      <span className={cx('whitespace-nowrap font-semibold', overdue ? 'text-danger' : 'text-muted')}>
                        {due ? formatJalaliHuman(due) : 'بدون تاریخ'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
