/**
 * پیکربندی Web Push (VAPID). اگر env کامل نباشد Push غیرفعال است و بقیهٔ اپ عادی کار می‌کند.
 * کلید عمومی در زمان اجرا از /api/push/config خوانده می‌شود، پس تغییر کلیدها به build دوباره نیاز ندارد.
 */
export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function getVapidConfig(): VapidConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() ?? '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? '';
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@dibino.tech';
  if (!publicKey || !privateKey) return null;
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

export function isPushConfigured(): boolean {
  return getVapidConfig() !== null;
}
