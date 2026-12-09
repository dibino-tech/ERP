'use client';

/** ابزار سمت مرورگر برای ثبت/لغو اشتراک Web Push. */

export const isPushSupported = (): boolean =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const isIos = (): boolean =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export const isStandalone = (): boolean =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export async function getServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isPushSupported()) return null;
  const existing = await navigator.serviceWorker.getRegistration('/');
  return existing ?? navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await getServiceWorker();
  return reg ? reg.pushManager.getSubscription() : null;
}

export class PushClientError extends Error {}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new PushClientError(data.error || 'درخواست ناموفق بود.');
  return data;
}

export async function fetchPushConfig(): Promise<{ enabled: boolean; publicKey: string }> {
  return api('/api/push/config');
}

export async function enablePush(): Promise<PushSubscription> {
  if (!isPushSupported()) throw new PushClientError('این مرورگر از اعلان Push پشتیبانی نمی‌کند.');
  const cfg = await fetchPushConfig();
  if (!cfg.enabled) throw new PushClientError('اعلان‌ها هنوز روی سرور پیکربندی نشده‌اند.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new PushClientError('اجازهٔ نمایش اعلان داده نشد. از تنظیمات گوشی/مرورگر اجازه را فعال کنید.');
  const reg = await getServiceWorker();
  if (!reg) throw new PushClientError('سرویس‌ورکر ثبت نشد.');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const key = urlBase64ToUint8Array(cfg.publicKey);
  if (sub) {
    // اگر کلید سرور عوض شده باشد، اشتراک قدیمی دیگر کار نمی‌کند.
    const current = sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    const same = current && current.length === key.length && current.every((b, i) => b === key[i]);
    if (!same) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('/api/push/subscription', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
  return sub;
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await api('/api/push/subscription', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => undefined);
  await sub.unsubscribe();
}
