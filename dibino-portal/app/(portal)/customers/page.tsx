'use client';

import { Users } from 'lucide-react';
import { toPersianDigits } from '../../../src/jalali';
import type { CustomerRecord } from '../../../src/types';
import { createProjectId } from '../../../src/project-domain';
import { ExcelTable } from '../../../src/ui/excel-table';
import { PageHeader, Section } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

type CustomerRow = CustomerRecord & { projectCount: string };

export default function CustomersPage() {
  const { workspace, update, canEdit } = useWorkspace();
  const rows: CustomerRow[] = workspace.customers.map((c) => ({
    ...c,
    projectCount: toPersianDigits(workspace.projects.filter((p) => p.customerId === c.id).length),
  }));
  return (
    <>
      <PageHeader icon={Users} title="مشتری‌ها" subtitle={`${toPersianDigits(workspace.customers.length)} مشتری`} />
      <Section title="فهرست مشتری‌ها" icon={Users}>
        <ExcelTable<CustomerRow>
          caption="مشتری‌ها"
          rows={rows}
          readOnly={!canEdit}
          createRow={() => ({ id: createProjectId(), name: '', phone: '', representative: '', notes: '', status: 'active', projectCount: '۰' })}
          columns={[
            { key: 'name', label: 'نام مشتری', required: true, width: '200px' },
            { key: 'representative', label: 'نماینده', width: '160px' },
            { key: 'phone', label: 'تلفن', width: '140px' },
            { key: 'status', label: 'وضعیت', type: 'select', options: [{ value: 'active', label: 'فعال' }, { value: 'archived', label: 'بایگانی' }] },
            { key: 'projectCount', label: 'پروژه‌ها', readOnly: true, width: '90px', render: (r) => <span className="px-2.5 text-muted">{r.projectCount}</span> },
            { key: 'notes', label: 'یادداشت', width: '240px' },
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
