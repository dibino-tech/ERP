'use client';

import { useMemo, useState } from 'react';
import { KeyRound, Lock, Plus, Search, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import { createDefaultModuleSettings, VAULT_STATUS_LABELS } from '../../../src/erp-domain';
import type { VaultCredential, VaultStatus } from '../../../src/erp-domain';
import { hrGroupOptions } from '../../../src/hr-domain';
import { formatJalaliHuman, toPersianDigits } from '../../../src/jalali';
import { Combobox } from '../../../src/ui/combobox';
import { Dialog } from '../../../src/ui/dialog';
import { EmptyState } from '../../../src/ui/empty-state';
import { Badge, Button, Field, IconButton, PageHeader, Section, Segmented, Stat } from '../../../src/ui/primitives';
import { useToast } from '../../../src/ui/toast';
import { CredentialDialog } from '../../../src/ui/vault/credential-dialog';
import { VaultCard } from '../../../src/ui/vault/vault-card';
import {
  createVaultGrantApi,
  deleteVaultCredentialApi,
  deleteVaultGrantApi,
} from '../../../src/ui/vault/vault-client';
import { useWorkspace } from '../../../src/ui/workspace-context';

export default function VaultPage() {
  const { workspace, isAdmin, refresh, memberName } = useWorkspace();
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | VaultStatus>('all');
  const [projectFilter, setProjectFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<VaultCredential | null>(null);
  const [grantsTarget, setGrantsTarget] = useState<VaultCredential | null>(null);
  const [pickMemberId, setPickMemberId] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);

  const credentials = useMemo(() => workspace.vaultCredentials ?? [], [workspace.vaultCredentials]);
  const grants = useMemo(() => workspace.vaultGrants ?? [], [workspace.vaultGrants]);
  const modSettings = workspace.moduleSettings ?? createDefaultModuleSettings();
  const projectById = useMemo(() => new Map(workspace.projects.map((p) => [p.id, p])), [workspace.projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return credentials.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (projectFilter && c.projectId !== projectFilter) return false;
      if (kindFilter && c.kind !== kindFilter) return false;
      if (q) {
        const projName = c.projectId ? (projectById.get(c.projectId)?.name ?? '') : '';
        if (!`${c.title} ${c.kind} ${c.note} ${projName}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [credentials, statusFilter, projectFilter, kindFilter, query, projectById]);

  const projectOptions = useMemo(
    () => workspace.projects.filter((p) => p.recordStatus === 'active').map((p) => ({ value: p.id, label: p.name })),
    [workspace.projects],
  );
  const kindOptions = useMemo(() => hrGroupOptions(modSettings.vaultCredentialKinds), [modSettings.vaultCredentialKinds]);

  const grantsFor = (credId: string) => grants.filter((g) => g.credentialId === credId);
  const targetGrants = useMemo(
    () => (grantsTarget ? grants.filter((g) => g.credentialId === grantsTarget.id) : []),
    [grants, grantsTarget],
  );
  const availableMembersForGrant = useMemo(() => {
    if (!grantsTarget) return [];
    const assigned = new Set(targetGrants.map((g) => g.memberId));
    return workspace.members
      .filter((m) => m.active && !assigned.has(m.id))
      .map((m) => ({ value: m.id, label: `${m.name}${m.title ? ` (${m.title})` : ''}` }));
  }, [grantsTarget, targetGrants, workspace.members]);

  const handleGrant = async () => {
    if (!grantsTarget || !pickMemberId) return;
    setGrantBusy(true);
    try {
      await createVaultGrantApi(grantsTarget.id, pickMemberId);
      setPickMemberId('');
      await refresh();
      toast('دسترسی به همکار تخصیص داده شد.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'تخصیص دسترسی ناموفق بود.', 'error');
    } finally {
      setGrantBusy(false);
    }
  };

  const handleRevoke = async (grantId: string) => {
    setGrantBusy(true);
    try {
      await deleteVaultGrantApi(grantId);
      await refresh();
      toast('دسترسی همکار لغو شد.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'لغو دسترسی ناموفق بود.', 'error');
    } finally {
      setGrantBusy(false);
    }
  };

  const handleDeleteCredential = async (cred: VaultCredential) => {
    try {
      await deleteVaultCredentialApi(cred.id);
      await refresh();
      toast('اعتبارنامه از گاوصندوق حذف شد.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'حذف اعتبارنامه ناموفق بود.', 'error');
    }
  };

  return (
    <>
      <PageHeader
        icon={KeyRound}
        title={isAdmin ? 'گاوصندوق اعتبارنامه‌ها' : 'دسترسی‌های من (گاوصندوق)'}
        subtitle={
          isAdmin
            ? 'مدیریت امن رمزها، ایمیل‌ها و کلیدها با رمزنگاری سرور و تخصیص دسترسی نفر‌به‌نفر'
            : 'فقط اعتبارنامه‌هایی که به‌طور مستقیم به شما تخصیص داده شده است اینجا نمایش داده می‌شود'
        }
        actions={
          isAdmin ? (
            <Button
              variant="primary"
              icon={Plus}
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              اعتبارنامهٔ جدید
            </Button>
          ) : null
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat compact icon={Lock} label="کل موارد مجاز" value={toPersianDigits(credentials.length)} tone="accent" />
        <Stat
          compact
          icon={ShieldCheck}
          label="فعال"
          value={toPersianDigits(credentials.filter((c) => c.status === 'active').length)}
          tone="ok"
        />
        <Stat
          compact
          icon={KeyRound}
          label="نیاز به چرخش رمز"
          value={toPersianDigits(credentials.filter((c) => c.status === 'needs-rotation').length)}
          tone={credentials.some((c) => c.status === 'needs-rotation') ? 'warn' : 'ok'}
        />
        <Stat
          compact
          icon={Users}
          label={isAdmin ? 'کل تخصیص‌های دسترسی' : 'دسترسی‌های فعال من'}
          value={toPersianDigits(grants.length)}
          tone="info"
        />
      </div>

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3.5 lg:flex-row lg:items-center">
        <div className="field flex flex-1 items-center gap-2 !py-0">
          <Search className="size-4 text-muted" aria-hidden />
          <input
            id="vault-search"
            name="vaultSearch"
            className="h-10 flex-1 bg-transparent outline-none"
            placeholder="جست‌وجو در عنوان، نوع یا پروژه…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:flex lg:items-center">
          <div className="w-full lg:w-44">
            <Combobox
              id="vault-kind-filter"
              name="vaultKindFilter"
              label="فیلتر نوع"
              clearable
              placeholder="همهٔ انواع"
              value={kindFilter}
              options={kindOptions}
              onChange={setKindFilter}
            />
          </div>
          <div className="w-full lg:w-48">
            <Combobox
              id="vault-project-filter"
              name="vaultProjectFilter"
              label="فیلتر پروژه"
              clearable
              placeholder="همهٔ پروژه‌ها"
              value={projectFilter}
              options={projectOptions}
              onChange={setProjectFilter}
            />
          </div>
        </div>
        <Segmented<'all' | VaultStatus>
          label="فیلتر وضعیت اعتبارنامه"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'همه' },
            { value: 'active', label: VAULT_STATUS_LABELS.active },
            { value: 'needs-rotation', label: VAULT_STATUS_LABELS['needs-rotation'] },
            { value: 'archived', label: VAULT_STATUS_LABELS.archived },
          ]}
        />
      </div>

      <Section title={isAdmin ? 'فهرست اعتبارنامه‌ها' : 'دسترسی‌های تخصیص‌داده‌شده به من'} icon={Lock} count={toPersianDigits(filtered.length)}>
        {filtered.length === 0 ? (
          <EmptyState
            art="alerts"
            title={isAdmin ? 'اعتبارنامه‌ای در گاوصندوق نیست' : 'دسترسی‌ای به شما تخصیص داده نشده است'}
            text={
              isAdmin
                ? 'اطلاعات ورود پنل‌ها، سرورها و ایمیل‌ها را اینجا ثبت و نفر‌به‌نفر به همکاران مجاز تخصیص دهید.'
                : 'عضویت در یک پروژه به‌تنهایی باعث نمایش رمزها نمی‌شود؛ در صورت نیاز با مدیریت هماهنگ کنید.'
            }
            action={
              isAdmin ? (
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => {
                    setEditing(null);
                    setDialogOpen(true);
                  }}
                >
                  ثبت اولین اعتبارنامه
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="vault-grid">
            {filtered.map((cred) => (
              <VaultCard
                key={cred.id}
                credential={cred}
                projectName={cred.projectId ? projectById.get(cred.projectId)?.name : undefined}
                grants={grantsFor(cred.id)}
                isAdmin={isAdmin}
                onEdit={() => {
                  setEditing(cred);
                  setDialogOpen(true);
                }}
                onManageGrants={() => {
                  setGrantsTarget(cred);
                  setPickMemberId('');
                }}
                onDelete={() => void handleDeleteCredential(cred)}
              />
            ))}
          </div>
        )}
      </Section>

      {isAdmin ? (
        <CredentialDialog
          key={`${editing?.id ?? 'new'}-${dialogOpen ? 'open' : 'closed'}`}
          open={dialogOpen}
          editing={editing}
          onClose={() => {
            setDialogOpen(false);
            setEditing(null);
          }}
          onSaved={() => void refresh()}
        />
      ) : null}

      <Dialog
        open={Boolean(grantsTarget)}
        title={`تخصیص دسترسی — ${grantsTarget?.title ?? ''}`}
        onClose={() => setGrantsTarget(null)}
        footer={
          <Button variant="secondary" onClick={() => setGrantsTarget(null)}>
            بستن
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-xs text-muted">
            دسترسی به این اعتبارنامه فقط به افرادی داده می‌شود که اینجا انتخاب می‌کنید. عضویت در پروژه به‌تنهایی دسترسی
            ایجاد نمی‌کند.
          </p>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Field label="افزودن همکار مجاز" htmlFor="vault-grant-member" className="flex-1">
              <Combobox
                id="vault-grant-member"
                name="grantMember"
                label="انتخاب همکار"
                placeholder="جست‌وجو و انتخاب همکار…"
                value={pickMemberId}
                options={availableMembersForGrant}
                onChange={setPickMemberId}
              />
            </Field>
            <Button
              variant="primary"
              icon={UserPlus}
              disabled={!pickMemberId || grantBusy}
              onClick={() => void handleGrant()}
            >
              اعطای دسترسی
            </Button>
          </div>

          <div>
            <b className="mb-2 block text-xs text-muted">افراد دارای دسترسی ({toPersianDigits(targetGrants.length)})</b>
            {targetGrants.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-3 text-center text-xs text-muted">
                فعلاً فقط مدیر سامانه به این اعتبارنامه دسترسی دارد.
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface-2/40">
                {targetGrants.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <div>
                      <b className="text-sm">{memberName(g.memberId)}</b>
                      <div className="text-[11px] text-muted">
                        تخصیص در {formatJalaliHuman(g.grantedAt.slice(0, 10))}
                        {g.grantedBy ? ` توسط ${memberName(g.grantedBy)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="ok">مجاز</Badge>
                      <IconButton
                        icon={Trash2}
                        label="لغو دسترسی"
                        disabled={grantBusy}
                        className="size-8 text-danger hover:bg-danger-soft hover:text-danger"
                        onClick={() => void handleRevoke(g.id)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}
