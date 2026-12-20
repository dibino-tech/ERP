'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, Check, Link2, ShieldCheck, UserCheck, X } from 'lucide-react';
import { ThemeToggleStandalone } from '../../login/theme';
import { Button } from '../../../src/ui/primitives';

type AuthorizeState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | {
      kind: 'ready';
      clientName: string;
      redirectHost: string;
      scope: string;
      user: { username: string; displayName: string; role: string; roleLabel: string };
    };

function OAuthAuthorizeCard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();
  const [state, setState] = useState<AuthorizeState>({ kind: 'loading' });
  const [submitting, setSubmitting] = useState<'approve' | 'deny' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch('/api/oauth/authorize' + (queryString ? '?' + queryString : ''), {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => ({}))) as {
          valid?: boolean;
          authenticated?: boolean;
          error_description?: string;
          error?: string;
          scope?: string;
          client?: { clientId: string; clientName: string; redirectHost: string };
          user?: { username: string; displayName: string; role: string; roleLabel: string } | null;
        };
        if (!active) return;

        if (!res.ok || !data.valid || !data.client) {
          setState({
            kind: 'error',
            message: data.error_description || data.error || 'پارامترهای درخواست اتصال معتبر نیست.',
          });
          return;
        }

        if (!data.authenticated || !data.user) {
          const nextPath = '/oauth/authorize' + (queryString ? '?' + queryString : '');
          router.replace('/login?next=' + encodeURIComponent(nextPath));
          return;
        }

        setState({
          kind: 'ready',
          clientName: data.client.clientName,
          redirectHost: data.client.redirectHost,
          scope: data.scope || 'mcp',
          user: data.user,
        });
      } catch {
        if (!active) return;
        setState({ kind: 'error', message: 'ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.' });
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [queryString, router]);

  const decide = async (decision: 'approve' | 'deny') => {
    setSubmitting(decision);
    setActionError(null);
    try {
      const res = await fetch('/api/oauth/authorize', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          decision,
          client_id: searchParams.get('client_id') ?? '',
          redirect_uri: searchParams.get('redirect_uri') ?? '',
          response_type: searchParams.get('response_type') ?? '',
          code_challenge: searchParams.get('code_challenge') ?? '',
          code_challenge_method: searchParams.get('code_challenge_method') ?? '',
          state: searchParams.get('state') ?? '',
          scope: searchParams.get('scope') ?? '',
          resource: searchParams.get('resource') ?? '',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { redirectTo?: string; error_description?: string; error?: string };
      if (!res.ok || !data.redirectTo) {
        setActionError(data.error_description || data.error || 'ثبت تصمیم ناموفق بود.');
        setSubmitting(null);
        return;
      }
      window.location.assign(data.redirectTo);
    } catch {
      setActionError('ارتباط با سرور برقرار نشد.');
      setSubmitting(null);
    }
  };

  return (
    <div className="glass w-full max-w-md rounded-[28px] p-6">
      <div className="mb-6 flex justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/loop-wordmark-dark.svg" alt="Loop" className="h-12 w-auto light:hidden" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/loop-wordmark.svg" alt="Loop" className="hidden h-12 w-auto light:block" />
      </div>

      {state.kind === 'loading' && (
        <div className="py-8 text-center text-sm text-muted">در حال بررسی درخواست اتصال…</div>
      )}

      {state.kind === 'error' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger/10 p-4 text-sm">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
            <div>
              <div className="font-bold text-ink">درخواست اتصال نامعتبر است</div>
              <p className="mt-1 text-xs leading-relaxed text-muted">{state.message}</p>
            </div>
          </div>
          <Button type="button" variant="ghost" className="w-full" onClick={() => router.replace('/dashboard')}>
            بازگشت به لوپ
          </Button>
        </div>
      )}

      {state.kind === 'ready' && (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand/15 text-brand">
              <Link2 className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold text-ink">درخواست اتصال به لوپ</h1>
              <p className="truncate text-xs text-muted">
                اپلیکیشن <span className="font-semibold text-ink">{state.clientName}</span> می‌خواهد به MCP لوپ متصل شود
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 rounded-2xl border border-line/70 bg-surface/60 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-muted">
                <UserCheck className="size-4 text-brand" aria-hidden />
                حساب متصل‌شده
              </span>
              <span className="font-bold text-ink">
                {state.user.displayName} <span className="font-normal text-muted">({state.user.roleLabel})</span>
              </span>
            </div>
            <div className="h-px bg-line/60" />
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">مقصد بازگشت</span>
              <span dir="ltr" className="font-mono text-[11px] text-ink">
                {state.redirectHost}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl bg-brand/8 p-3.5 text-xs leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
            <span>
              با تأیید این درخواست، <strong className="text-ink">{state.clientName}</strong> می‌تواند از طرف حساب شما به ابزارهای MCP لوپ (پروژه‌ها، اقدام‌ها و داده‌های مجاز نقش شما) دسترسی داشته باشد.
            </span>
          </div>

          {actionError && (
            <div className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
              {actionError}
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <Button
              type="button"
              variant="primary"
              icon={Check}
              disabled={submitting !== null}
              className="flex-1"
              onClick={() => void decide('approve')}
            >
              {submitting === 'approve' ? 'در حال اتصال…' : 'تأیید و اتصال'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              icon={X}
              disabled={submitting !== null}
              onClick={() => void decide('deny')}
            >
              {submitting === 'deny' ? 'در حال انصراف…' : 'انصراف'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OAuthAuthorizePage() {
  return (
    <main className="relative grid min-h-dvh place-items-center p-4">
      <div className="absolute left-4 top-4">
        <ThemeToggleStandalone />
      </div>
      <Suspense>
        <OAuthAuthorizeCard />
      </Suspense>
    </main>
  );
}
