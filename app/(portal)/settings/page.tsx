'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FolderKanban, KeyRound, Lock, Save, Settings, Tags, UserCheck, UsersRound, Video } from 'lucide-react';
import { LABEL_COLOR_NAMES } from '../../../src/labels';
import type { WorkspaceLabel, WorkspaceSettings } from '../../../src/types';
import { createProjectId } from '../../../src/project-domain';
import { EmptyState } from '../../../src/ui/empty-state';
import { ExcelTable } from '../../../src/ui/excel-table';
import { HrSettingsPanel } from '../../../src/ui/hr/hr-settings-panel';
import { Button, Field, PageHeader, Section, Segmented } from '../../../src/ui/primitives';
import { ModuleSettingsPanel } from '../../../src/ui/settings/module-settings-panel';
import { useWorkspace } from '../../../src/ui/workspace-context';

type LabelRow = WorkspaceLabel & { id: string };
type SettingsTab = 'general' | 'projects' | 'hr' | 'meetings' | 'vault';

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
  const [tab, setTab] = useState<SettingsTab>('general');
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

  return (
    <>
      <PageHeader icon={Settings} title="تنظیمات" subtitle="تنظیمات مجزا برای هر ماژول · فقط مدیر سامانه این بخش را می‌بیند" />

      <div className="mb-5">
        <Segmented<SettingsTab>
          label="ماژول‌های تنظیمات"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'general', label: 'فضای کاری و برچسب‌ها', icon: Settings },
            { value: 'projects', label: 'پروژه‌ها', icon: FolderKanban },
            { value: 'hr', label: 'منابع انسانی', icon: UserCheck },
            { value: 'meetings', label: 'جلسات', icon: Video },
            { value: 'vault', label: 'گاوصندوق', icon: KeyRound },
          ]}
        />
      </div>

      {tab === 'general' ? (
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

      {tab === 'projects' ? (
        <ModuleSettingsPanel
          title="تنظیمات ماژول پروژه‌ها"
          groups={['projectDepartments', 'projectStages', 'projectHealthOptions', 'tarazOrderStatuses', 'assetKinds']}
        />
      ) : null}

      {tab === 'hr' ? <HrSettingsPanel /> : null}

      {tab === 'meetings' ? (
        <ModuleSettingsPanel title="تنظیمات ماژول جلسات" groups={['meetingRecurrencePatterns']} />
      ) : null}

      {tab === 'vault' ? (
        <ModuleSettingsPanel title="تنظیمات ماژول گاوصندوق" groups={['vaultCredentialKinds']} />
      ) : null}
    </>
  );
}
