import type { MetadataRoute } from 'next';

/**
 * مانیفست PWA «Loop».
 * id/scope/start_url همه روی ریشهٔ همین دامنه‌اند تا هر صفحه‌ای از اپ «داخل محدوده» باشد و
 * ناوبری بین صفحه‌ها هرگز نوار مرورگر را در پنجرهٔ نصب‌شده نشان ندهد.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Loop',
    short_name: 'Loop',
    description: 'Loop — اتاق کار تیم دیبینو: پروژه‌ها، اقدام‌ها، جلسات و حضور و غیاب',
    lang: 'fa',
    dir: 'rtl',
    start_url: '/dashboard?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#0c0a09',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'داشبورد', url: '/dashboard', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'حضور و غیاب', url: '/hr?tab=my-day', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'جلسات', url: '/meetings', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
