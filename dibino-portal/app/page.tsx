'use client';

import { useEffect, useState } from 'react';

export default function Home() {
  const [markup, setMarkup] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/app-shell.html', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('قالب رابط پروژه پیدا نشد.');
        const shell = await response.text();
        if (active) setMarkup(shell);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : 'رابط پروژه بارگذاری نشد.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!markup) return;
    let active = true;
    let cleanup: (() => void) | undefined;

    import('../src/main')
      .then((mod) => {
        if (active) {
          cleanup = mod.initPortal();
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(`رابط پروژه بارگذاری نشد: ${String(reason)}`);
        }
      });

    return () => {
      active = false;
      cleanup?.();
    };
  }, [markup]);

  if (error) {
    return (
      <main className="local-start-error" dir="rtl">
        <h1>بارگذاری برنامه انجام نشد</h1>
        <p>{error}</p>
        <p>برنامه را دوباره اجرا و صفحه را تازه‌سازی کنید.</p>
      </main>
    );
  }

  if (!markup) {
    return (
      <main className="local-start-error" dir="rtl">
        <p>در حال آماده‌سازی محیط کار…</p>
      </main>
    );
  }

  return <div dangerouslySetInnerHTML={{ __html: markup }} />;
}
