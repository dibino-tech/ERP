import fs from 'node:fs';
import path from 'node:path';
import { getDataDir } from './data-dir';

/**
 * فهرست نشست‌های باطل‌شده (بعد از خروج). هر نشست یک شناسهٔ تصادفی (sid) دارد؛
 * بعد از خروج، sid تا زمان انقضای طبیعی توکن در این فهرست می‌ماند تا کوکی
 * کپی‌شده دیگر پذیرفته نشود. فهرست روی دیسک هم نگه داشته می‌شود تا با ری‌استارت پاک نشود.
 */
const revoked = new Map<string, number>(); // sid -> exp (seconds)
let loaded = false;

function storeFile(): string {
  return path.join(getDataDir(), 'revoked-sessions.json');
}

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    const raw = JSON.parse(fs.readFileSync(storeFile(), 'utf8')) as Record<string, number>;
    const now = Math.floor(Date.now() / 1000);
    for (const [sid, exp] of Object.entries(raw)) {
      if (typeof exp === 'number' && exp > now) revoked.set(sid, exp);
    }
  } catch {
    // فایل هنوز ساخته نشده است.
  }
}

export function isSessionRevoked(sid: string): boolean {
  load();
  const exp = revoked.get(sid);
  if (exp === undefined) return false;
  if (exp < Math.floor(Date.now() / 1000)) {
    revoked.delete(sid);
    return false;
  }
  return true;
}

export function revokeSession(sid: string, exp: number): void {
  load();
  const now = Math.floor(Date.now() / 1000);
  revoked.set(sid, exp);
  for (const [key, value] of revoked) if (value < now) revoked.delete(key);
  try {
    fs.mkdirSync(getDataDir(), { recursive: true });
    const tmp = `${storeFile()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(revoked)), 'utf8');
    fs.renameSync(tmp, storeFile());
  } catch {
    // اگر دیسک در دسترس نباشد، ابطال فقط در حافظه می‌ماند.
  }
}
