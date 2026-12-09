/**
 * محدودکنندهٔ ساده و درون‌حافظه‌ای برای تلاش‌های ناموفق ورود.
 * کلیدها: «IP + نام کاربری» (پیش‌فرض ۵ خطا در ۱۵ دقیقه) و «فقط IP» (۳۰ خطا در ۱۵ دقیقه).
 * روی یک نمونهٔ برنامه کافی است؛ برای چند نمونه باید به Redis منتقل شود.
 */
interface Bucket {
  failures: number[];
  lockedUntil: number;
}

export interface RateLimitOptions {
  windowMs: number;
  maxPerUser: number;
  maxPerIp: number;
}

export class LoginRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  constructor(private readonly opts: RateLimitOptions) {}

  private bucket(key: string): Bucket {
    let b = this.buckets.get(key);
    if (!b) {
      b = { failures: [], lockedUntil: 0 };
      this.buckets.set(key, b);
    }
    return b;
  }

  private prune(b: Bucket, now: number): void {
    b.failures = b.failures.filter((t) => now - t < this.opts.windowMs);
  }

  /** ثانیه‌های باقی‌مانده تا رفع قفل؛ ۰ یعنی مجاز است. */
  retryAfter(ip: string, username: string, now = Date.now()): number {
    let wait = 0;
    for (const key of [`u:${ip}|${username.toLowerCase()}`, `ip:${ip}`]) {
      const b = this.buckets.get(key);
      if (b && b.lockedUntil > now) wait = Math.max(wait, Math.ceil((b.lockedUntil - now) / 1000));
    }
    return wait;
  }

  recordFailure(ip: string, username: string, now = Date.now()): void {
    const pairs: Array<[string, number]> = [
      [`u:${ip}|${username.toLowerCase()}`, this.opts.maxPerUser],
      [`ip:${ip}`, this.opts.maxPerIp],
    ];
    for (const [key, max] of pairs) {
      const b = this.bucket(key);
      this.prune(b, now);
      b.failures.push(now);
      if (b.failures.length >= max) b.lockedUntil = now + this.opts.windowMs;
    }
    if (this.buckets.size > 50000) this.sweep(now);
  }

  recordSuccess(ip: string, username: string): void {
    this.buckets.delete(`u:${ip}|${username.toLowerCase()}`);
  }

  private sweep(now: number): void {
    for (const [key, b] of this.buckets) {
      this.prune(b, now);
      if (!b.failures.length && b.lockedUntil < now) this.buckets.delete(key);
    }
  }
}

const envInt = (name: string, fallback: number): number => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export const loginRateLimiter = new LoginRateLimiter({
  windowMs: envInt('LOGIN_RATE_WINDOW_MINUTES', 15) * 60 * 1000,
  maxPerUser: envInt('LOGIN_MAX_FAILURES_PER_USER', 5),
  maxPerIp: envInt('LOGIN_MAX_FAILURES_PER_IP', 30),
});
