'use client';

import { useState } from 'react';
import { Save, Settings, Tags, UsersRound, Lock } from 'lucide-react';
import { LABEL_COLOR_NAMES } from '../../../src/labels';
import type { WorkspaceLabel, WorkspaceMember, WorkspaceSettings } from '../../../src/types';
import { createProjectId } from '../../../src/project-domain';
import { EmptyState } from '../../../src/ui/empty-state';
import { ExcelTable } from '../../../src/ui/excel-table';
import { Button, Field, PageHeader, Section } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

type LabelRow = WorkspaceLabel & { id: string };
type MemberRow = Omit<WorkspaceMember, 'active'> & { active: string };

const SETTING_FIELDS: Array<{ key: keyof WorkspaceSettings; label: string; ltr?: boolean }> = [
  { key: 'workspaceName', label: 'نام فضای کاری' },
  { key: 'workspaceSubtitle', label: 'زیرعنوان' },
  { key: 'workspaceBadge', label: 'نشان' },
  { key: 'codePrefix', label: 'پیشوند کد پروژه', ltr: true },
  { key: 'footerLabel', label: 'متن پایین صفحه' },
  { key: 'driveHint', label: 'راهنمای درایو' },
];

export default function SettingsPage() {
  const { workspace, update, isAdmin } = useWorkspace();
  const [settings, setSettings] = useState(workspace.settings);
  const [error, setError] = useState('');

  if (!isAdmin) {
    return (
      <div className="card">
        <EmptyState art="people" title="تنظیمات فقط برای مدیر سامانه است" text="برای تغییر اعضای تیم یا برچسب‌ها با مدیر سامانه هماهنگ کنید." />
      </div>
    );
  }

  const labels: LabelRow[] = workspace.labels.map((l) => ({ ...l, id: `label:${l.name}` }));
  const members: MemberRow[] = workspace.members.map((m) => ({ ...m, active: m.active ? 'yes' : 'no' }));

  return (
    <>
      <PageHeader icon={Settings} title="تنظیمات" subtitle="فقط مدیر سامانه این بخش را می‌بیند" />
      <div className="flex flex-col gap-5">
        <Section
          title="فضای کاری"
          icon={Settings}
          actions={
            <Button
              variant="primary"
              icon={Save}
              onClick={() => {
                if (!settings.workspaceName.trim()) return setError('نام فضای کاری الزامی است.');
                setError('');
                update((ws) => {
                  ws.settings = { ...settings, codePrefix: settings.codePrefix.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'PRJ' };
                });
              }}
            >
              ذخیره
            </Button>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {SETTING_FIELDS.map((f) => (
              <Field key={f.key} label={f.label} htmlFor={`set-${f.key}`} error={f.key === 'workspaceName' ? error : undefined}>
                <input id={`set-${f.key}`} dir={f.ltr ? 'ltr' : undefined} className="field" value={settings[f.key]} onChange={(e) => setSettings((s) => ({ ...s, [f.key]: e.target.value }))} />
              </Field>
            ))}
          </div>
        </Section>
        <Section title="اعضای تیم" icon={UsersRound}>
          <ExcelTable<MemberRow>
            caption="اعضای تیم"
            rows={members}
            createRow={() => ({ id: createProjectId(), name: '', username: '', active: 'yes' })}
            columns={[
              { key: 'name', label: 'نام نمایشی', required: true, width: '200px' },
              { key: 'username', label: 'نام کاربری ورود', width: '160px', placeholder: 'همان نام کاربری پورتال' },
              { key: 'active', label: 'وضعیت', type: 'select', options: [{ value: 'yes', label: 'فعال' }, { value: 'no', label: 'غیرفعال' }] },
              { key: 'id', label: 'شناسه (memberId)', readOnly: true, width: '200px', render: (r) => <code dir="ltr" className="block truncate px-2.5 text-xs text-muted">{r.id}</code> },
            ]}
            onChange={(rows) =>
              update((ws) => {
                ws.members = rows.map((r) => ({ id: r.id, name: r.name.trim(), username: r.username.trim(), active: r.active !== 'no' }));
              })
            }
          />
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
            <Lock className="size-3.5" aria-hidden />
            کاربر عادی با نام کاربری یا memberId به عضو وصل می‌شود و فقط پروژه‌هایی را کامل می‌بیند که مالک یا مدیر فنی آن است.
          </p>
        </Section>
        <Section title="برچسب‌ها" icon={Tags}>
          <ExcelTable<LabelRow>
            caption="برچسب‌ها"
            rows={labels}
            createRow={() => ({ id: createProjectId(), name: '', color: 'orange' })}
            columns={[
              { key: 'name', label: 'نام برچسب', required: true, width: '200px' },
              { key: 'color', label: 'رنگ', type: 'select', options: Object.entries(LABEL_COLOR_NAMES).map(([value, label]) => ({ value, label })) },
            ]}
            onChange={(rows) =>
              update((ws) => {
                const seen = new Set<string>();
                ws.labels = rows
                  .map((r) => ({ name: r.name.trim(), color: r.color || 'orange' }))
                  .filter((l) => l.name && !seen.has(l.name) && seen.add(l.name));
              })
            }
          />
        </Section>
      </div>
    </>
  );
}
