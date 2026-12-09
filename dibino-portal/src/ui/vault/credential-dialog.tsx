'use client';

import { useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { createDefaultModuleSettings, VAULT_STATUS_LABELS } from '../../erp-domain';
import type { VaultCredential, VaultStatus } from '../../erp-domain';
import { defaultHrOptionLabel, hrGroupOptions } from '../../hr-domain';
import { isHttpUrl } from '../../project-domain';
import { Combobox } from '../combobox';
import { Dialog } from '../dialog';
import { Button, Field } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';
import { createVaultCredentialApi, updateVaultCredentialApi } from './vault-client';

export function CredentialDialog({
  open,
  onClose,
  editing = null,
  defaultProjectId = '',
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editing?: VaultCredential | null;
  defaultProjectId?: string;
  onSaved: (cred: VaultCredential) => void;
}) {
  const { workspace } = useWorkspace();
  const toast = useToast();
  const modSettings = workspace.moduleSettings ?? createDefaultModuleSettings();
  const kindOptions = useMemo(
    () => hrGroupOptions(modSettings.vaultCredentialKinds, editing?.kind),
    [modSettings.vaultCredentialKinds, editing?.kind],
  );
  const defaultKind = useMemo(
    () => defaultHrOptionLabel(modSettings.vaultCredentialKinds) || 'ورود وب',
    [modSettings.vaultCredentialKinds],
  );

  const [title, setTitle] = useState(editing?.title ?? '');
  const [kind, setKind] = useState(editing?.kind || defaultKind);
  const [url, setUrl] = useState(editing?.url ?? '');
  const [username, setUsername] = useState(editing?.username ?? '');
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [projectId, setProjectId] = useState(editing?.projectId ?? defaultProjectId);
  const [status, setStatus] = useState<VaultStatus>(editing?.status ?? 'active');
  const [note, setNote] = useState(editing?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const projectOptions = useMemo(
    () => workspace.projects.filter((p) => p.recordStatus === 'active').map((p) => ({ value: p.id, label: `${p.name} (${p.code})` })),
    [workspace.projects],
  );

  const submit = async () => {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = 'عنوان اعتبارنامه الزامی است.';
    if (!(kind.trim() || defaultKind)) errs.kind = 'نوع اعتبارنامه الزامی است.';
    if (url.trim() && !isHttpUrl(url.trim())) errs.url = 'نشانی باید با http یا https شروع شود.';
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setBusy(true);
    try {
      const res = editing
        ? await updateVaultCredentialApi(editing.id, {
            title: title.trim(),
            kind: kind.trim() || defaultKind,
            url: url.trim(),
            username: username.trim(),
            ...(secret.trim() ? { secret: secret.trim() } : {}),
            note: note.trim(),
            projectId,
            status,
          })
        : await createVaultCredentialApi({
            title: title.trim(),
            kind: kind.trim() || defaultKind,
            url: url.trim(),
            username: username.trim(),
            secret: secret.trim(),
            note: note.trim(),
            projectId,
            status,
          });
      toast(editing ? 'اعتبارنامه با رمزنگاری امن به‌روزرسانی شد.' : 'اعتبارنامه در گاوصندوق ذخیره شد.');
      onSaved(res.item);
      onClose();
    } catch (error) {
      setErrors({ title: error instanceof Error ? error.message : 'ذخیره‌سازی ناموفق بود.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title={editing ? 'ویرایش اعتبارنامهٔ گاوصندوق' : 'ثبت اعتبارنامهٔ جدید'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            انصراف
          </Button>
          <Button variant="primary" icon={Lock} disabled={busy} onClick={() => void submit()}>
            {busy ? 'در حال رمزنگاری و ذخیره…' : 'ذخیره در گاوصندوق'}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
          رمز یا کلید با رمزنگاری AES-256-GCM سمت سرور ذخیره می‌شود و هرگز در فهرست‌ها نمایش داده نمی‌شود. ارتباط با پروژه
          صرفاً برای دسته‌بندی است و دسترسی افراد باید نفر‌به‌نفر تخصیص یابد.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="عنوان *" htmlFor="vault-title" error={errors.title}>
            <input
              id="vault-title"
              name="title"
              className="field"
              aria-invalid={Boolean(errors.title) || undefined}
              placeholder="مثلاً: پنل ادمین مموریز یا سرور لیارا"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setErrors((p) => ({ ...p, title: '' }));
              }}
            />
          </Field>
          <Field label="نوع اعتبارنامه *" htmlFor="vault-kind" error={errors.kind}>
            <Combobox
              id="vault-kind"
              name="kind"
              label="نوع اعتبارنامه"
              value={kind || defaultKind}
              options={kindOptions}
              onChange={(v) => setKind(v || defaultKind)}
            />
          </Field>
        </div>

        <Field label="نشانی URL (اختیاری)" htmlFor="vault-url" error={errors.url}>
          <input
            id="vault-url"
            name="url"
            dir="ltr"
            className="field"
            placeholder="https://admin.example.com"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setErrors((p) => ({ ...p, url: '' }));
            }}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="شناسهٔ ورود (یوزرنیم یا ایمیل)" htmlFor="vault-username">
            <input
              id="vault-username"
              name="username"
              dir="ltr"
              autoComplete="off"
              className="field"
              placeholder="admin@dibino.ir"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </Field>
          <Field
            label={editing?.hasSecret ? 'رمز یا کلید جدید (خالی = بدون تغییر)' : 'رمز یا کلید محرمانه'}
            htmlFor="vault-secret"
          >
            <div className="field flex items-center gap-2 !py-0">
              <KeyRound className="size-4 shrink-0 text-muted" aria-hidden />
              <input
                id="vault-secret"
                name="secret"
                dir="ltr"
                autoComplete="new-password"
                type={showSecret ? 'text' : 'password'}
                className="h-10 flex-1 bg-transparent outline-none"
                placeholder={editing?.hasSecret ? '•••••••• (برای تغییر وارد کنید)' : 'رمز عبور یا API Key'}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
              />
              <button
                type="button"
                aria-label={showSecret ? 'پنهان کردن رمز' : 'نمایش رمز'}
                onClick={() => setShowSecret((s) => !s)}
                className="p-1 text-muted hover:text-accent"
              >
                {showSecret ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="پروژهٔ مرتبط (فقط برای سازمان‌دهی)" htmlFor="vault-project">
            <Combobox
              id="vault-project"
              name="projectId"
              label="پروژهٔ مرتبط"
              clearable
              placeholder="بدون پروژه (عمومی تیم)"
              value={projectId}
              options={projectOptions}
              onChange={setProjectId}
            />
          </Field>
          <Field label="وضعیت *" htmlFor="vault-status">
            <Combobox
              id="vault-status"
              name="status"
              label="وضعیت اعتبارنامه"
              value={status}
              options={(Object.keys(VAULT_STATUS_LABELS) as VaultStatus[]).map((k) => ({
                value: k,
                label: VAULT_STATUS_LABELS[k],
              }))}
              onChange={(v) => setStatus((v as VaultStatus) || 'active')}
            />
          </Field>
        </div>

        <Field label="توضیح غیرمحرمانه (اختیاری)" htmlFor="vault-note">
          <textarea
            id="vault-note"
            name="note"
            rows={2}
            className="field resize-y"
            placeholder="توضیح کوتاه (رمز یا کلید اینجا نوشته نشود)…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
