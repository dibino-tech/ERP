'use client';

import { useSyncExternalStore } from 'react';

/** نقطهٔ شکست موبایل (هم‌خوان با md در Tailwind): زیر ۷۶۸px همهٔ فهرست‌ها و جدول‌ها کارتی می‌شوند. */
export const MOBILE_QUERY = '(max-width: 767px)';

function subscribe(onChange: () => void): () => void {
  const mq = window.matchMedia(MOBILE_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

/**
 * آیا صفحه در اندازهٔ موبایل است؟ به‌جای رندر هم‌زمان جدول و کارت (و پنهان کردن یکی با CSS)
 * فقط یکی ساخته می‌شود تا DOM و ورودی‌های تکراری (با برچسب یکسان) دو برابر نشوند.
 */
export function useIsMobile(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}
