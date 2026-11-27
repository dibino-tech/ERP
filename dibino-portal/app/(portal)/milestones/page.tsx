'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Flag, TriangleAlert } from 'lucide-react';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../../src/jalali';
import { MILESTONE_STATUS_LABELS } from '../../../src/labels';
import { getMilestoneWarnings } from '../../../src/project-domain';
import type { MilestoneStatus } from '../../../src/project-domain';
import { Combobox } from '../../../src/ui/combobox';
import { EmptyState } from '../../../src/ui/empty-state';
import { Badge, PageHeader, Segmented } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

type When = 'all' | 'overdue' | 'soon' | 'later';
const COLUMNS: MilestoneStatus[] = ['planned', 'in-progress', 'delivered'];

export default function MilestonesPage() {
  const { workspace, access } = useWorkspace();
  const [project, setProject] = useState('');
  const [when, setWhen] = useState<When>('all');
  const today = getTodayIsoTehran();
  const soonLimit = new Date(Date.parse(`${today}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);

  const items = useMemo(
    () =>
      workspace.projects
        .filter((p) => p.recordStatus === 'active' && !access.partialProjectIds.includes(p.id) && (!project || p.id === project))
        .flatMap((p) => p.milestoneDetails.map((m) => ({ m, p, due: m.customerDeadline || m.developerDeadline })))
        .filter(({ m, due }) => {
          if (when === 'all') return true;
          if (m.status === 'delivered' || !due) return false;
          if (when === 'overdue') return due < today;
          if (when === 'soon') return due >= today && due <= soonLimit;
          return due > soonLimit;
        })
        .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')),
    [workspace.projects, project, when, today, soonLimit, access.partialProjectIds],
  );

  return (
    <>
      <PageHeader icon={Flag} title="مایلستون‌ها" subtitle={`${toPersianDigits(items.length)} مایلستون`} />
      <div className="card mb-5 flex flex-col gap-3 p-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented<When>
          label="بازهٔ زمانی"
          value={when}
          onChange={setWhen}
          options={[
            { value: 'all', label: 'همه' },
            { value: 'overdue', label: 'معوق' },
            { value: 'soon', label: '۱۴ روز آینده' },
            { value: 'later', label: 'بعدتر' },
          ]}
        />
        <div className="w-full lg:w-72">
          <Combobox label="فیلتر پروژه" placeholder="همهٔ پروژه‌ها" clearable value={project} onChange={setProject} options={workspace.projects.filter((p) => !access.partialProjectIds.includes(p.id)).map((p) => ({ value: p.id, label: p.name }))} />
        </div>
      </div>
      {items.length === 0 ? (
        <div className="card">
          <EmptyState art="calendar" title="مایلستونی در این نما نیست" text="مایلستون‌ها را از صفحهٔ هر پروژه، بخش «مایلستون‌ها» اضافه کنید." />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((status) => {
            const col = items.filter(({ m }) => m.status === status);
            return (
              <section key={status} className="card flex flex-col gap-3 p-3" aria-label={MILESTONE_STATUS_LABELS[status]}>
                <h2 className="flex items-center justify-between px-1 text-sm font-bold">
                  {MILESTONE_STATUS_LABELS[status]}
                  <span className="rounded-full bg-surface-2 px-2 text-xs text-muted">{toPersianDigits(col.length)}</span>
                </h2>
                {col.map(({ m, p, due }) => {
                  const warnings = getMilestoneWarnings(m);
                  return (
                    <Link key={m.id} href={`/projects/${encodeURIComponent(p.id)}?tab=milestones`} className="rounded-2xl border border-line bg-surface-2/60 p-3 transition-colors hover:border-accent">
                      <p className="text-sm font-semibold">{m.title}</p>
                      <p className="mt-0.5 truncate text-xs text-muted">{p.name}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="flex items-center gap-1 text-muted">
                          <CalendarClock className="size-3.5" aria-hidden />
                          {due ? formatJalaliHuman(due) : 'بدون ددلاین'}
                        </span>
                        {warnings.map((w) => (
                          <Badge key={w} tone="danger" icon={TriangleAlert}>{w}</Badge>
                        ))}
                      </div>
                    </Link>
                  );
                })}
                {col.length === 0 ? <p className="px-1 py-4 text-center text-xs text-muted">موردی نیست</p> : null}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
