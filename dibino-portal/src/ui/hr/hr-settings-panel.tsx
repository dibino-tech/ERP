'use client';

import { Settings2 } from 'lucide-react';
import { createDefaultHrSettings } from '../../hr-domain';
import { createProjectId } from '../../project-domain';
import { ExcelTable } from '../excel-table';
import { Section } from '../primitives';
import { useWorkspace } from '../workspace-context';

type ItemRow = { id: string; label: string };

function listToRows(list: string[]): ItemRow[] {
  return (list ?? []).map((label, i) => ({ id: `hr-${i}-${label}`, label }));
}

function rowsToList(rows: ItemRow[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows) {
    const label = r.label.trim();
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push(label);
  }
  return out;
}

export function HrSettingsPanel() {
  const { workspace, update, isAdmin } = useWorkspace();
  if (!isAdmin) return null;

  const settings = workspace.hrSettings ?? createDefaultHrSettings();

  const groups: Array<{ key: keyof typeof settings; title: string }> = [
    { key: 'positions', title: 'سمت‌های شغلی' },
    { key: 'departments', title: 'بخش‌ها' },
    { key: 'cooperationTypes', title: 'انواع همکاری' },
    { key: 'employmentStatuses', title: 'وضعیت‌های همکاری' },
    { key: 'leaveTypes', title: 'انواع مرخصی' },
  ];

  return (
    <Section title="تنظیمات منابع انسانی" icon={Settings2}>
      <div className="flex flex-col gap-5">
        {groups.map((g) => (
          <div key={g.key}>
            <h3 className="mb-2 text-sm font-bold">{g.title}</h3>
            <ExcelTable<ItemRow>
              caption={g.title}
              rows={listToRows(settings[g.key] ?? [])}
              createRow={() => ({ id: createProjectId(), label: '' })}
              columns={[{ key: 'label', label: 'عنوان', required: true }]}
              onChange={(rows) =>
                update((ws) => {
                  const base = ws.hrSettings ?? createDefaultHrSettings();
                  ws.hrSettings = { ...base, [g.key]: rowsToList(rows) };
                })
              }
            />
          </div>
        ))}
      </div>
    </Section>
  );
}
