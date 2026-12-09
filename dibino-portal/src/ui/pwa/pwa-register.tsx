'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * سرویس‌ورکر را ثبت می‌کند و کلیک روی اعلان را (وقتی اپ باز است) با ناوبری نرم داخل همان پنجره اجرا می‌کند.
 */
export function PwaRegister() {
  const router = useRouter();

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type !== 'loop:navigate' || !data.url) return;
      try {
        const url = new URL(data.url, window.location.origin);
        if (url.origin === window.location.origin) router.push(`${url.pathname}${url.search}${url.hash}`);
      } catch {
        // آدرس نامعتبر
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [router]);

  return null;
}
