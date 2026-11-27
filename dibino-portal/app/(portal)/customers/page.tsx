'use client';

import Link from 'next/link';
import { Users } from 'lucide-react';
import { toPersianDigits } from '../../../src/jalali';
import type { CustomerRecord } from '../../../src/types';
import { createProjectId } from '../../../src/project-domain';
import { ExcelTable } from '../../../src/ui/excel-table';
import { OverflowLinks } from '../../../src/ui/overflow-links';
import { PageHeader, Section } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

type CustomerRow = CustomerRecord & { projectCount: string };

const MAX_LINKS = 3;

export default function CustomersPage() {
  const { workspace, update, canEdit } = useWorkspace();
  const projectsOf = new Map<string, Array<{ id: string; name: string; archived: boolean }>>();
  for (const p of workspace.projects) {
    if (!p.customerId) continue;
    const list = projectsOf.get(p.customerId) ?? [];
    list.push({ id: p.id, name: p.name, archived: p.recordStatus === 'archived' });
    projectsOf.set(p.customerId, list);
  }
  const rows: CustomerRow[] = workspace.customers.map((c) => ({
    ...c,
    projectCount: toPersianDigits((projectsOf.get(c.id) ?? []).length),
  }));
  const renderProjects = (r: CustomerRow) => {
    const list = projectsOf.get(r.id) ?? [];
    if (!list.length) return <span className="px-2.5 text-xs text-muted">بدون پروژه</span>;
    return (
      <span className="flex flex-wrap items-center gap-1 px-2.5 py-1 text-xs" data-testid="customer-projects">
        <b className="me-1">{toPersianDigits(list.length)}</b>
        {list.slice(0, MAX_LINKS).map((p) => (
          <Link key={p.id} href={`/projects/${encodeURIComponent(p.id)}`} className="max-w-full truncate rounded-full bg-accent-soft px-2 py-0.5 font-semibold text-accent hover:underline" title={p.name}>
            {p.name}
            {p.archived ? ' (بایگانی)' : ''}
          </Link>
        ))}
        {list.length > MAX_LINKS ? (
          <OverflowLinks
            label={`پروژه‌های دیگر ${r.name}`}
            links={list.slice(MAX_LINKS).map((p) => ({ href: `/projects/${encodeURIComponent(p.id)}`, label: `${p.name}${p.archived ? ' (بایگانی)' : ''}` }))}
            footer={{ href: `/projects?customer=${encodeURIComponent(r.id)}`, label: `همهٔ ${toPersianDigits(list.length)} پروژه در فهرست پروژه‌ها` }}
          />
        ) : null}
      </span>
    );
  };
  return (
    <>
      <PageHeader icon={Users} title="مشتری‌ها" subtitle={`${toPersianDigits(workspace.customers.length)} مشتری`} />
      <Section title="فهرست مشتری‌ها" icon={Users}>
        <ExcelTable<CustomerRow>
          caption="مشتری‌ها"
          rows={rows}
          readOnly={!canEdit}
          createRow={() => ({ id: createProjectId(), name: '', phone: '', representative: '', notes: '', status: '' as CustomerRecord['status'], projectCount: '' })}
          defaults={() => ({ status: 'active' })}
          fit
          columns={[
            { key: 'name', label: 'نام مشتری', required: true, fitWidth: '18%' },
            { key: 'representative', label: 'نماینده', fitWidth: '13%' },
            { key: 'phone', label: 'تلفن', fitWidth: '12%' },
            { key: 'status', label: 'وضعیت', type: 'select', options: [{ value: 'active', label: 'فعال' }, { value: 'archived', label: 'بایگانی' }], fitWidth: '10%' },
            { key: 'projectCount', label: 'پروژه‌ها', readOnly: true, fitWidth: '25%', render: renderProjects },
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
    </>
  );
}
