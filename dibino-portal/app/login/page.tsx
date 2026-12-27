'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, LogIn, ShieldCheck, User } from 'lucide-react';
import { ApiError, fetchSession, loginRequest, preloadWorkspace } from '../../src/api-client';
import { hasPermission } from '../../src/roles';
import type { AuthUser } from '../../src/types';
import { ThemeToggleStandalone } from './theme';
import { Button, Field } from '../../src/ui/primitives';
import { TypeText } from '../../src/ui/motion';

const defaultLandingForUser = (user?: AuthUser | null): string => (hasPermission(user, 'hr.view_team') || hasPermission(user, 'projects.view_all') ? '/dashboard' : '/hr');

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  const explicitNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchSession().then((s) => {
      if (s.authenticated) router.replace(explicitNext ?? defaultLandingForUser(s.user));
    });
  }, [router, explicitNext]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (!username.trim()) fe.username = 'نام کاربری را وارد کنید.';
    if (!password) fe.password = 'رمز عبور را وارد کنید.';
    setErrors(fe);
    if (Object.keys(fe).length) {
      document.getElementById(fe.username ? 'login-username' : 'login-password')?.focus();
      return;
    }
    setBusy(true);
    try {
      const loggedIn = await loginRequest(username.trim(), password);
      // دادهٔ فضای کاری هم‌زمان با رفتن به صفحهٔ مقصد دریافت می‌شود.
      preloadWorkspace();
      router.replace(explicitNext ?? defaultLandingForUser(loggedIn));
    } catch (error) {
      if (error instanceof ApiError) setErrors({ ...error.fields, ...(Object.keys(error.fields).length ? {} : { password: error.message }) });
      else setErrors({ password: 'ارتباط با سرور برقرار نشد.' });
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="glass w-full max-w-sm rounded-[28px] p-6">
      <div className="mb-6 flex justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/loop-wordmark-dark.svg" alt="Loop" className="h-14 w-auto light:hidden" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/loop-wordmark.svg" alt="Loop" className="hidden h-14 w-auto light:block" />
      </div>
      <div className="mb-6 flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
          <ShieldCheck className="size-6" aria-hidden />
        </span>
        <div>
          <h1 className="text-xl font-extrabold">ورود به اتاق کار</h1>
          <p className="text-xs text-muted">
            <TypeText text="پروژه‌ها، اقدام‌ها و منابع انسانی تیم" />
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <Field label="نام کاربری" htmlFor="login-username" error={errors.username}>
          <div className="field flex items-center gap-2 !py-0" aria-invalid={Boolean(errors.username) || undefined}>
            <User className="size-4 text-muted" aria-hidden />
            <input id="login-username" name="username" autoComplete="username" className="h-10 flex-1 bg-transparent outline-none" value={username} onChange={(e) => setUsername(e.target.value)} aria-invalid={Boolean(errors.username) || undefined} />
          </div>
        </Field>
        <Field label="رمز عبور" htmlFor="login-password" error={errors.password}>
          <div className="field flex items-center gap-2 !py-0" aria-invalid={Boolean(errors.password) || undefined}>
            <KeyRound className="size-4 text-muted" aria-hidden />
            <input id="login-password" name="password" type="password" autoComplete="current-password" className="h-10 flex-1 bg-transparent outline-none" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={Boolean(errors.password) || undefined} />
          </div>
        </Field>
        <Button type="submit" variant="primary" icon={LogIn} disabled={busy} className="mt-2 w-full">
          {busy ? 'در حال ورود…' : 'ورود'}
        </Button>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="relative grid min-h-dvh place-items-center p-4">
      <div className="absolute left-4 top-4">
        <ThemeToggleStandalone />
      </div>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
