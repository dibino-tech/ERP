'use client';

import { useEffect, useState } from 'react';
import {
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Pencil,
  Server,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import { VAULT_STATUS_LABELS } from '../../erp-domain';
import type { VaultAccessGrant, VaultCredential } from '../../erp-domain';
import { toPersianDigits } from '../../jalali';
import { Badge, Button, IconButton } from '../primitives';
import { useToast } from '../toast';
import { revealVaultCredentialApi } from './vault-client';

function KindIcon({ kind, className }: { kind: string; className?: string }) {
  if (kind.includes('ایمیل')) return <Mail className={className} aria-hidden />;
  if (kind.includes('سرور') || kind.includes('استقرار')) return <Server className={className} aria-hidden />;
  if (kind.includes('API')) return <KeyRound className={className} aria-hidden />;
  if (kind.includes('وب')) return <Globe className={className} aria-hidden />;
  return <Lock className={className} aria-hidden />;
}

export function VaultCard({
  credential,
  projectName,
  grants = [],
  isAdmin = false,
  onEdit,
  onManageGrants,
  onDelete,
}: {
  credential: VaultCredential;
  projectName?: string;
  grants?: VaultAccessGrant[];
  isAdmin?: boolean;
  onEdit?: () => void;
  onManageGrants?: () => void;
  onDelete?: () => void;
}) {
  const toast = useToast();
  const [revealed, setRevealed] = useState<{ username: string; secret: string } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!revealed) return;
    const t = window.setTimeout(() => setRevealed(null), 30_000);
    return () => window.clearTimeout(t);
  }, [revealed]);

  const toggleReveal = async () => {
    if (revealed) {
      setRevealed(null);
      return;
    }
    setLoading(true);
    try {
      const data = await revealVaultCredentialApi(credential.id);
      setRevealed({ username: data.username, secret: data.secret });
    } catch (error) {
      toast(error instanceof Error ? error.message : 'خواندن رمز ناموفق بود.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const copyText = async (value: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast(`${label} کپی شد.`);
    } catch {
      toast('کپی در کلیپ‌بورد ناموفق بود.', 'error');
    }
  };

  const statusTone =
    credential.status === 'active' ? 'ok' : credential.status === 'needs-rotation' ? 'warn' : 'neutral';

  return (
    <div className="card flex flex-col justify-between gap-3 p-4" data-testid="vault-card">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
            <KindIcon kind={credential.kind} className="size-5" />
          </span>
          <div className="min-w-0">
            <b className="block truncate text-sm">{credential.title}</b>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <span>{credential.kind}</span>
              {projectName ? (
                <>
                  <span>·</span>
                  <span className="truncate">{projectName}</span>
                </>
              ) : null}
            </div>
          </div>
        </div>
        <Badge tone={statusTone} icon={credential.status === 'needs-rotation' ? ShieldAlert : undefined}>
          {VAULT_STATUS_LABELS[credential.status]}
        </Badge>
      </div>

      {credential.note ? <p className="text-xs text-muted">{credential.note}</p> : null}

      <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface-2/60 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted">شناسهٔ ورود:</span>
          <div className="flex items-center gap-1.5">
            <span dir="ltr" className="font-mono font-semibold text-fg">
              {revealed ? revealed.username || '—' : credential.username ? '••••••••' : '—'}
            </span>
            {revealed && revealed.username ? (
              <IconButton icon={Copy} label="کپی شناسه" onClick={() => void copyText(revealed.username, 'شناسهٔ ورود')} className="size-7" />
            ) : null}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted">رمز / کلید:</span>
          <div className="flex items-center gap-1.5">
            <span dir="ltr" className="font-mono font-semibold text-fg">
              {revealed ? revealed.secret || 'ثبت نشده' : credential.hasSecret ? '••••••••••••' : 'ثبت نشده'}
            </span>
            {revealed && revealed.secret ? (
              <IconButton icon={Copy} label="کپی رمز" onClick={() => void copyText(revealed.secret, 'رمز')} className="size-7" />
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant={revealed ? 'secondary' : 'primary'}
            icon={revealed ? EyeOff : Eye}
            disabled={loading}
            onClick={() => void toggleReveal()}
          >
            {loading ? 'در حال رمزگشایی…' : revealed ? 'پنهان کردن' : 'نمایش رمز'}
          </Button>
          {credential.url ? (
            <a
              href={credential.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-fg transition-colors hover:border-accent hover:text-accent"
            >
              <ExternalLink className="size-3.5" aria-hidden />
              باز کردن لینک
            </a>
          ) : null}
        </div>

        {isAdmin ? (
          <div className="flex items-center gap-1">
            {onManageGrants ? (
              <Button size="sm" variant="secondary" icon={Users} onClick={onManageGrants}>
                دسترسی ({toPersianDigits(grants.length)})
              </Button>
            ) : null}
            {onEdit ? <IconButton icon={Pencil} label="ویرایش اعتبارنامه" onClick={onEdit} className="size-8" /> : null}
            {onDelete ? (
              <IconButton
                icon={Trash2}
                label="حذف اعتبارنامه"
                onClick={onDelete}
                className="size-8 text-danger hover:bg-danger-soft hover:text-danger"
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
