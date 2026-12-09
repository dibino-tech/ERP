import crypto from 'node:crypto';

/**
 * قالب هش رمز: scrypt:N:r:p:saltBase64:hashBase64
 * (جداکنندهٔ «:» عمداً انتخاب شده چون Next.js در فایل‌های .env علامت $ را به‌عنوان متغیر باز می‌کند؛
 *  قالب قدیمی‌تر با $ هم پذیرفته می‌شود.)
 * برای ساخت: npm run hash-password -- 'رمز'
 */
const KEY_LEN = 64;

export function hashPassword(password: string, opts = { N: 16384, r: 8, p: 1 }): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEY_LEN, { N: opts.N, r: opts.r, p: opts.p, maxmem: 64 * 1024 * 1024 });
  return `scrypt:${opts.N}:${opts.r}:${opts.p}:${salt.toString('base64')}:${hash.toString('base64')}`;
}

export function isPasswordHash(value: string): boolean {
  return /^scrypt([$:])\d+\1\d+\1\d+\1[A-Za-z0-9+/=]+\1[A-Za-z0-9+/=]+$/.test(value);
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  if (!isPasswordHash(stored)) return false;
  const [, n, r, p, saltB64, hashB64] = stored.split(stored[6] === ':' ? ':' : '$');
  const expected = Buffer.from(hashB64 ?? '', 'base64');
  const N = Number(n);
  if (!expected.length || !Number.isInteger(N) || N < 1024 || N > 1048576) return false;
  try {
    const actual = crypto.scryptSync(password, Buffer.from(saltB64 ?? '', 'base64'), expected.length, {
      N,
      r: Number(r),
      p: Number(p),
      maxmem: 256 * 1024 * 1024,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** مقایسهٔ زمان‌ثابت برای رمزهای متنی قدیمی. */
export function safeEqual(a: string, b: string): boolean {
  const ah = crypto.createHash('sha256').update(a, 'utf8').digest();
  const bh = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ah, bh) && a.length === b.length;
}
