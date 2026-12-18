'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Columns3, Flag, Table2, TriangleAlert } from 'lucide-react';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../../src/jalali';
import { MILESTONE_STATUS_LABELS, toOptions } from '../../../src/labels';
import { applyMilestoneGrid, toGridRow } from '../../../src/milestone-grid';
import type { MilestoneGridRow } from '../../../src/milestone-grid';
import { createProjectId, getMilestoneWarnings } from '../../../src/project-domain';
import type { MilestoneStatus, ProjectMilestone } from '../../../src/project-domain';
import { Combobox } from '../../../src/ui/combobox';
import { EmptyState } from '../../../src/ui/empty-state';
import { ExcelTable } from '../../../src/ui/excel-table';
import { Badge, PageHeader, Section, Segmented } from '../../../src/ui/primitives';
import { touchProject } from '../../../src/ui/project-helpers';
import { projectComboboxOptions } from '../../../src/ui/project-options';
import { useWorkspace } from '../../../src/ui/workspace-context';

type When = 'all' | 'overdue' | 'soon' | 'later';
const COLUMNS: MilestoneStatus[] = ['planned', 'in-progress', 'delivered'];

export default function MilestonesPage() {
  const { workspace, access, update, canEdit } = useWorkspace();
  const [project, setProject] = useState('');
  const [when, setWhen] = useState<When>('all');
  const [view, setView] = useState<'table' | 'board'>('table');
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

  const fullProjects = workspace.projects.filter((p) => p.recordStatus === 'active' && !access.partialProjectIds.includes(p.id));
  const projectOptions = projectComboboxOptions(fullProjects);
  const projectName = new Map(workspace.projects.map((p) => [p.id, p.name]));
  const gridRows: MilestoneGridRow[] = items.map(({ m, p }) => toGridRow(p.id, m));
  const shownIds = new Set(gridRows.map((r) => r.id));
  const onGridChange = (next: MilestoneGridRow[]) =>
    update((ws) => {
      const editable = new Set(ws.projects.filter((p) => p.recordStatus === 'active' && !access.partialProjectIds.includes(p.id)).map((p) => p.id));
      const changed = applyMilestoneGrid(ws, shownIds, next, editable, new Date().toISOString());
      for (const p of ws.projects) if (changed.has(p.id)) touchProject(p);
    });
  const warningsOf = (r: MilestoneGridRow) => getMilestoneWarnings({ ...r, note: '', order: 0, createdAt: '', updatedAt: '' } as ProjectMilestone);

  return (
    <>
      <PageHeader
        icon={Flag}
        title="مایلستون‌ها"
        subtitle={`${toPersianDigits(items.length)} مایلستون`}
        actions={
          <Segmented<'table' | 'board'>
            label="نمای مایلستون‌ها"
            value={view}
            onChange={setView}
            options={[
              { value: 'table', label: 'جدول', icon: Table2 },
              { value: 'board', label: 'بُرد وضعیت', icon: Columns3 },
            ]}
          />
        }
      />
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
          <Combobox label="فیلتر پروژه" placeholder="همهٔ پروژه‌ها" clearable value={project} onChange={setProject} options={projectOptions} />
        </div>
      </div>
      {view === 'table' ? (
        <Section title="همهٔ مایلستون‌ها" icon={Table2} count={toPersianDigits(gridRows.length)}>
          <div data-testid="milestones-grid">
            <ExcelTable<MilestoneGridRow>
              caption="مایلستون‌های همهٔ پروژه‌ها"
              rows={gridRows}
              readOnly={!canEdit}
              allowAdd={when === 'all'}
              fit
              createRow={() => ({ id: createProjectId(), projectId: '', title: '', output: '', customerDeadline: '', developerDeadline: '', actualDeliveryDate: '', status: '' as MilestoneStatus })}
              defaults={() => ({ status: 'planned', ...(project ? { projectId: project } : {}) })}
              emptyHint="مایلستونی در این نما نیست."
              columns={[
                { key: 'projectId', label: 'پروژه', type: 'select', required: true, options: projectOptions, fitWidth: '19%' },
                { key: 'title', label: 'عنوان', required: true, fitWidth: '19%' },
                { key: 'customerDeadline', label: 'ددلاین مشتری', type: 'date', fitWidth: '12%' },
                { key: 'developerDeadline', label: 'ددلاین برنامه‌نویس', type: 'date', fitWidth: '12%' },
                { key: 'status', label: 'وضعیت', type: 'select', options: toOptions(MILESTONE_STATUS_LABELS), fitWidth: '11%' },
                { key: 'actualDeliveryDate', label: 'تحویل واقعی', type: 'date', fitWidth: '12%' },
                {
                  key: 'output',
                  label: 'هشدار',
                  render: (r) => {
                    const w = warningsOf(r);
                    return w.length ? <span className="block whitespace-normal break-words px-2.5 text-xs font-semibold text-danger">{w.join('، ')}</span> : <span className="px-2.5 text-xs text-muted">—</span>;
                  },
                },
              ]}
              onChange={onGridChange}
            />
          </div>
          {when !== 'all' && canEdit ? <p className="mt-2 text-xs text-muted">برای افزودن مایلستون تازه، بازهٔ «همه» را انتخاب کنید.</p> : null}
          {canEdit && projectOptions.length === 0 ? <p className="mt-2 text-xs text-muted">پروژهٔ فعالی برای افزودن مایلستون نیست.</p> : null}
          <p className="mt-1 text-xs text-muted">{`پروژهٔ هر ردیف با جست‌وجوی نام انتخاب می‌شود${project ? ` (پیش‌فرض: ${projectName.get(project) ?? ''})` : ''}؛ تغییر پروژه، مایلستون را به آن پروژه منتقل می‌کند.`}</p>
        </Section>
      ) : items.length === 0 ? (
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
                      <p className="mt-0.5 whitespace-normal break-words text-xs text-muted">{p.name}</p>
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
