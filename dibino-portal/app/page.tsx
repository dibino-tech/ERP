'use client';

import { useEffect, useState } from 'react';
import PortalShell from './portal-shell';

export default function Home() {
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;
    import('../src/main')
      .then((mod) => {
        if (active) cleanup = mod.initPortal();
      })
      .catch((reason: unknown) => {
        if (active) setError(`رابط پروژه بارگذاری نشد: ${String(reason)}`);
      });
    return () => {
      active = false;
      cleanup?.();
    };
  }, []);

  if (error) {
    return (
      <main className="local-start-error" dir="rtl">
        <h1>بارگذاری برنامه انجام نشد</h1>
        <p>{error}</p>
        <p>برنامه را دوباره اجرا و صفحه را تازه‌سازی کنید.</p>
      </main>
    );
  }

  return <PortalShell />;
}
