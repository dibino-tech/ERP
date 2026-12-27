'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Bell, FolderKanban, KeyRound, Link2, Lock, Plug, Save, Settings, ShieldCheck, Tags, UserCheck, UsersRound, Video } from 'lucide-react';
import { LABEL_COLOR_NAMES } from '../../../src/labels';
import type { WorkspaceLabel, WorkspaceSettings } from '../../../src/types';
import { createProjectId } from '../../../src/project-domain';
import { ExcelTable } from '../../../src/ui/excel-table';
import { HrSettingsPanel } from '../../../src/ui/hr/hr-settings-panel';
import { Button, Field, PageHeader, Section, Segmented } from '../../../src/ui/primitives';
import { ModuleSettingsPanel } from '../../../src/ui/settings/module-settings-panel';
import { McpSettingsPanel } from '../../../src/ui/settings/mcp-settings-panel';
import { NotificationSettingsPanel } from '../../../src/ui/settings/notification-settings-panel';
import { RolesSettingsPanel } from '../../../src/ui/settings/roles-settings-panel';
import { TarazSettingsPanel } from '../../../src/ui/settings/taraz-settings-panel';
import { useWorkspace } from '../../../src/ui/workspace-context';

type LabelRow = WorkspaceLabel & { id: string };
type SettingsTab = 'general' | 'roles' | 'projects' | 'hr' | 'meetings' | 'vault' | 'mcp' | 'taraz' | 'notifications';

const SETTING_FIELDS: Array<{ key: keyof WorkspaceSettings; label: string; ltr?: boolean }> = [
  { key: 'workspaceName', label: 'نام فضای کاری' },
  { key: 'workspaceSubtitle', label: 'زیرعنوان' },
  { key: 'workspaceBadge', label: 'نشان' },
  { key: 'codePrefix', label: 'پیشوند کد پروژه', ltr: true },
  { key: 'footerLabel', label: 'متن پایین صفحه' },
  { key: 'driveHint', label: 'راهنمای درایو' },
];

export default function SettingsPage() {
  const { workspace, update, can } = useWorkspace();
  const search = useSearchParams();
  const canManageSettings = can('settings.manage');
  const canManageRoles = can('roles.manage');
  const canManageMcp = can('mcp.manage');
  const canManageTaraz = can('taraz.manage');

  const availableTabs: Array<{ value: SettingsTab; label: string; icon: typeof Settings }> = [
    ...(canManageSettings ? [{ value: 'general' as const, label: 'فضای کاری و برچسب‌ها', icon: Settings }] : []),
    ...(canManageRoles ? [{ value: 'roles' as const, label: 'نقش‌ها و مجوزها', icon: ShieldCheck }] : []),
    ...(canManageSettings
      ? [
          { value: 'projects' as const, label: 'پروژه‌ها', icon: FolderKanban },
          { value: 'hr' as const, label: 'منابع انسانی', icon: UserCheck },
          { value: 'meetings' as const, label: 'جلسات', icon: Video },
          { value: 'vault' as const, label: 'گاوصندوق', icon: KeyRound },
        ]
      : []),
    ...(canManageMcp ? [{ value: 'mcp' as const, label: 'MCP', icon: Plug }] : []),
    ...(canManageTaraz ? [{ value: 'taraz' as const, label: 'اتصال تراز', icon: Link2 }] : []),
    { value: 'notifications' as const, label: 'اعلان‌ها', icon: Bell },
  ];

  const allowedSet = new Set(availableTabs.map((t) => t.value));
  const requestedTab = search.get('tab') as SettingsTab | null;
  const defaultTab: SettingsTab =
    requestedTab && allowedSet.has(requestedTab) ? requestedTab : availableTabs[0]!.value;
  const [tab, setTab] = useState<SettingsTab>(defaultTab);
  const [settings, setSettings] = useState(workspace.settings);
  const [error, setError] = useState('');

  if (availableTabs.length === 1) {
    return (
      <>
        <PageHeader icon={Bell} title="تنظیمات" />
        <NotificationSettingsPanel />
      </>
    );
  }

  const activeTab: SettingsTab = allowedSet.has(tab) ? tab : availableTabs[0]!.value;
  const labels: LabelRow[] = workspace.labels.map((l) => ({ ...l, id: `label:${l.name}` }));

  return (
    <>
      <PageHeader icon={Settings} title="تنظیمات" />

      <div className="mb-5">
        <Segmented<SettingsTab>
          label="ماژول‌های تنظیمات"
          value={activeTab}
          onChange={setTab}
          options={availableTabs}
        />
      </div>

      {activeTab === 'roles' && canManageRoles ? <RolesSettingsPanel /> : null}

      {activeTab === 'general' ? (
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
                  <input
                    id={`set-${f.key}`}
                    name={f.key}
                    dir={f.ltr ? 'ltr' : undefined}
                    className="field"
                    value={settings[f.key]}
                    onChange={(e) => setSettings((s) => ({ ...s, [f.key]: e.target.value }))}
                  />
                </Field>
              ))}
            </div>
          </Section>
          <Section title="اعضای تیم" icon={UsersRound}>
            <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
              <Lock className="size-4" aria-hidden />
              مدیریت اعضا، سمت، نوع همکاری، برنامهٔ ساعت کاری هفتگی و اطلاعات تماس در بخش «اعضا» انجام می‌شود.
              <Link href="/members" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                رفتن به اعضا
                <ArrowLeft className="size-4" aria-hidden />
              </Link>
            </p>
          </Section>
          <Section title="برچسب‌ها" icon={Tags}>
            <ExcelTable<LabelRow>
              caption="برچسب‌ها"
              rows={labels}
              createRow={() => ({ id: createProjectId(), name: '', color: '' })}
              defaults={() => ({ color: 'orange' })}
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
      ) : null}

      {activeTab === 'projects' ? (
        <ModuleSettingsPanel
          title="تنظیمات ماژول پروژه‌ها"
          groups={['projectDepartments', 'projectStages', 'projectHealthOptions', 'tarazOrderStatuses', 'assetKinds']}
        />
      ) : null}

      {activeTab === 'hr' ? <HrSettingsPanel /> : null}

      {activeTab === 'meetings' ? (
        <ModuleSettingsPanel title="تنظیمات ماژول جلسات" groups={['meetingRecurrencePatterns']} />
      ) : null}

      {activeTab === 'vault' ? (
        <ModuleSettingsPanel title="تنظیمات ماژول گاوصندوق" groups={['vaultCredentialKinds']} />
      ) : null}

      {activeTab === 'mcp' ? <McpSettingsPanel /> : null}
      {activeTab === 'taraz' ? <TarazSettingsPanel /> : null}
      {activeTab === 'notifications' ? <NotificationSettingsPanel /> : null}
    </>
  );
}
