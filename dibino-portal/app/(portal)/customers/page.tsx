'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Building2, CalendarClock, UserRound, Users } from 'lucide-react';
import { HEALTH_LABELS, nowTehran, projectInsight } from '../../../src/dashboard';
import type { ProjectHealth, ProjectInsight } from '../../../src/dashboard';
import { formatJalaliHuman, toPersianDigits } from '../../../src/jalali';
import { stageLabel, tarazLabel } from '../../../src/labels';
import type { CustomerRecord, PortalProject } from '../../../src/types';
import { createProjectId } from '../../../src/project-domain';
import { EmptyState } from '../../../src/ui/empty-state';
import { ExcelTable } from '../../../src/ui/excel-table';
import { Badge, cx, PageHeader, Section } from '../../../src/ui/primitives';
import { stageTone } from '../../../src/ui/project-helpers';
import { useWorkspace } from '../../../src/ui/workspace-context';

type CustomerRow = CustomerRecord & { projectCount: string };

const DOT: Record<ProjectHealth, string> = { critical: 'bg-danger', 'at-risk': 'bg-warn', healthy: 'bg-ok', paused: 'bg-muted', done: 'bg-info' };
const projectHref = (id: string) => `/projects/${encodeURIComponent(id)}`;

/** یک پروژه در فهرست درون‌خطی مشتری: همهٔ جزئیات مهم بدون رفتن به صفحهٔ دیگر. */
function CustomerProject({ p, ins }: { p: PortalProject; ins: ProjectInsight | undefined }) {
  const { memberName } = useWorkspace();
  return (
    <li className="flex flex-col gap-1 py-2" data-testid="customer-project-item">
      <span className="flex items-center gap-2">
        {ins ? <span className={cx('size-2.5 shrink-0 rounded-full', DOT[ins.health])} role="img" aria-label={`سلامت: ${HEALTH_LABELS[ins.health]}`} title={`سلامت: ${HEALTH_LABELS[ins.health]}`} /> : null}
        <Link href={projectHref(p.id)} prefetch className="min-w-0 truncate text-sm font-semibold hover:text-accent">{p.name}</Link>
        {p.recordStatus === 'archived' ? <Badge>بایگانی</Badge> : null}
      </span>
      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <span dir="ltr">{p.code}</span>
        <Badge tone={stageTone(p)}>{stageLabel(p.stage)}</Badge>
        <span>{tarazLabel(p.orderStatus)}</span>
        <span className="flex items-center gap-1"><UserRound className="size-3" aria-hidden />{p.owner ? memberName(p.owner) : 'بدون مالک'}</span>
        <span>{`پیشرفت ${ins?.progress === null || ins?.progress === undefined ? '—' : `${toPersianDigits(ins.progress)}٪`}`}</span>
        {ins?.openActions ? <span>{`${toPersianDigits(ins.openActions)} اقدام باز${ins.overdueActions ? ` (${toPersianDigits(ins.overdueActions)} معوق)` : ''}`}</span> : null}
        {ins?.next ? (
          <span className={cx('flex items-center gap-1', ins.next.overdue && 'font-semibold text-danger')}>
            <CalendarClock className="size-3" aria-hidden />
            {`${ins.next.kind === 'final' ? 'ددلاین نهایی' : ins.next.title}${ins.next.date ? `: ${formatJalaliHuman(ins.next.date)}` : ''}`}
          </span>
        ) : null}
      </span>
    </li>
  );
}

export default function CustomersPage() {
  const { workspace, update, canEdit } = useWorkspace();
  const insights = useMemo(() => {
    const now = nowTehran();
    return new Map(workspace.projects.map((p) => [p.id, projectInsight(p, { now })]));
  }, [workspace.projects]);
  const projectsOf = new Map<string, PortalProject[]>();
  for (const p of [...workspace.projects].sort((a, b) => a.order - b.order)) {
    if (!p.customerId) continue;
    const list = projectsOf.get(p.customerId) ?? [];
    list.push(p);
    projectsOf.set(p.customerId, list);
  }
  const rows: CustomerRow[] = workspace.customers.map((c) => ({
    ...c,
    projectCount: toPersianDigits((projectsOf.get(c.id) ?? []).length),
  }));
  // همهٔ پروژه‌ها کنار هر مشتری (بدون «+n» و پنجرهٔ بازشو).
  const renderProjects = (r: CustomerRow) => {
    const list = projectsOf.get(r.id) ?? [];
    if (!list.length) return <span className="px-2.5 text-xs text-muted">بدون پروژه</span>;
    return (
      <span className="flex flex-wrap items-center gap-1 px-2.5 py-1 text-xs" data-testid="customer-projects">
        <b className="me-1">{toPersianDigits(list.length)}</b>
        {list.map((p) => (
          <Link key={p.id} href={projectHref(p.id)} prefetch className="max-w-full truncate rounded-full bg-accent-soft px-2 py-0.5 font-semibold text-accent hover:underline" title={p.name}>
            {p.name}
            {p.recordStatus === 'archived' ? ' (بایگانی)' : ''}
          </Link>
        ))}
      </span>
    );
  };
  const withProjects = workspace.customers.filter((c) => (projectsOf.get(c.id) ?? []).length > 0);
  return (
    <>
      <PageHeader icon={Users} title="مشتری‌ها" subtitle={`${toPersianDigits(workspace.customers.length)} مشتری`} />
      <div className="flex flex-col gap-5">
        <Section title="فهرست مشتری‌ها" icon={Users}>
          <ExcelTable<CustomerRow>
            caption="مشتری‌ها"
            rows={rows}
            readOnly={!canEdit}
            createRow={() => ({ id: createProjectId(), name: '', phone: '', representative: '', notes: '', status: '' as CustomerRecord['status'], projectCount: '' })}
            defaults={() => ({ status: 'active' })}
            fit
            columns={[
              { key: 'name', label: 'نام مشتری', required: true, fitWidth: '16%' },
              { key: 'representative', label: 'نماینده', fitWidth: '12%' },
              { key: 'phone', label: 'تلفن', fitWidth: '11%' },
              { key: 'status', label: 'وضعیت', type: 'select', options: [{ value: 'active', label: 'فعال' }, { value: 'archived', label: 'بایگانی' }], fitWidth: '9%' },
              { key: 'projectCount', label: 'پروژه‌ها', readOnly: true, fitWidth: '34%', render: renderProjects },
              { key: 'notes', label: 'یادداشت' },
            ]}
            onChange={(next) =>
              update((ws) => {
                // مشتری حذف نمی‌شود (پروژه‌ها به آن ارجاع دارند)؛ ردیف حذف‌شده بایگانی می‌شود.
                const kept = new Set(next.map((r) => r.id));
                const updated = next.map((r): CustomerRecord => ({ id: r.id, name: r.name.trim(), phone: r.phone ?? '', representative: r.representative ?? '', notes: r.notes ?? '', status: r.status === 'archived' ? 'archived' : 'active' }));
                const removed = ws.customers.filter((c) => !kept.has(c.id)).map((c) => ({ ...c, status: 'archived' as const }));
                ws.customers = [...updated, ...removed];
                for (const p of ws.projects) {
                  const c = ws.customers.find((x) => x.id === p.customerId);
                  if (c && p.client !== c.name) p.client = c.name;
                }
              })
            }
          />
          <p className="mt-2 text-xs text-muted">حذف مشتری آن را بایگانی می‌کند تا پروژه‌های مرتبط سالم بمانند.</p>
        </Section>

        <Section title="پروژه‌های هر مشتری" icon={Building2} count={toPersianDigits(withProjects.length)}>
          {withProjects.length === 0 ? (
            <EmptyState art="projects" title="هنوز پروژه‌ای به مشتری‌ها وصل نشده" />
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2" data-testid="customer-project-groups">
              {withProjects.map((c) => {
                const list = projectsOf.get(c.id) ?? [];
                return (
                  <li key={c.id} className="rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="customer-project-group">
                    <p className="flex items-center justify-between gap-2">
                      <b className="truncate">{c.name}</b>
                      <span className="shrink-0 text-xs text-muted">{`${toPersianDigits(list.length)} پروژه${c.status === 'archived' ? ' · مشتری بایگانی' : ''}`}</span>
                    </p>
                    {c.representative || c.phone ? (
                      <p className="text-xs text-muted">
                        {[c.representative, c.phone].filter(Boolean).map((x, i) => (
                          <span key={i} dir={i === 1 || !c.representative ? 'ltr' : undefined} className="me-2 inline-block">{x}</span>
                        ))}
                      </p>
                    ) : null}
                    <ul className="mt-1 flex flex-col divide-y divide-line">
                      {list.map((p) => (
                        <CustomerProject key={p.id} p={p} ins={insights.get(p.id)} />
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
