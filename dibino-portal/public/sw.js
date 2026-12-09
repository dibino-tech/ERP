/* Loop service worker — اعلان Push و صفحهٔ آفلاین. نسخه را با هر تغییر این فایل بالا ببرید. */
const VERSION = 'loop-sw-v1';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png', '/icons/badge-96.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// فقط ناوبری صفحه‌ها: همیشه از شبکه؛ اگر اینترنت قطع بود صفحهٔ آفلاین. API و داده‌ها هرگز کش نمی‌شوند.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.mode !== 'navigate' || req.method !== 'GET') return;
  event.respondWith(
    fetch(req).catch(() => caches.match(OFFLINE_URL).then((r) => r || Response.error())),
  );
});

function safeInAppUrl(raw) {
  try {
    const url = new URL(raw || '/dashboard', self.location.origin);
    return url.origin === self.location.origin ? url.href : new URL('/dashboard', self.location.origin).href;
  } catch {
    return new URL('/dashboard', self.location.origin).href;
  }
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Loop';
  // روی iOS/Chrome هر push باید حتماً یک اعلان نمایش دهد.
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      dir: 'rtl',
      lang: 'fa',
      data: { url: safeInAppUrl(data.url), category: data.category || '' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = safeInAppUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        // ناوبری نرم داخل همان پنجرهٔ اپ (PwaRegister پیام را با router.push اجرا می‌کند)
        existing.postMessage({ type: 'loop:navigate', url: target });
        return;
      }
      // اپ کاملاً بسته است: باز کردن آدرس داخل محدودهٔ اپ، پنجرهٔ standalone را باز می‌کند.
      await self.clients.openWindow(target);
    })(),
  );
});

// اگر مرورگر اشتراک را عوض کرد، اشتراک تازه را به سرور بده تا اعلان‌ها قطع نشوند.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const cfg = await fetch('/api/push/config', { credentials: 'same-origin' }).then((r) => r.json());
      if (!cfg.enabled) return;
      const key = cfg.publicKey.replace(/-/g, '+').replace(/_/g, '/');
      const raw = atob(key + '='.repeat((4 - (key.length % 4)) % 4));
      const appKey = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
      await fetch('/api/push/subscription', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
    })().catch(() => undefined),
  );
});
