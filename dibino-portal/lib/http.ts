import { NextRequest, NextResponse } from 'next/server';

export function jsonError(status: number, error: string, extra: Record<string, unknown> = {}): NextResponse {
  return NextResponse.json({ error, ...extra }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * IP واقعی کاربر. پشت Traefik/nginx آخرین مقدار X-Forwarded-For را پروکسی ما می‌گذارد؛
 * TRUSTED_PROXY_HOPS تعداد پروکسی‌های مورد اعتماد است (پیش‌فرض ۱، صفر یعنی هدر نادیده گرفته شود).
 */
export function getClientIp(request: NextRequest): string {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? '1');
  const xff = request.headers.get('x-forwarded-for');
  if (xff && Number.isInteger(hops) && hops > 0) {
    const parts = xff.split(',').map((p) => p.trim()).filter(Boolean);
    const candidate = parts[Math.max(0, parts.length - hops)];
    if (candidate) return candidate;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** درخواست‌های تغییردهنده فقط از همان مبدأ پذیرفته می‌شوند (لایهٔ دوم در کنار SameSite). */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export class BodyError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** خواندن بدنهٔ JSON با کنترل نوع محتوا و حداکثر حجم؛ پیام خطای parser هرگز به کاربر نمی‌رسد. */
export async function readJsonBody(request: NextRequest, maxBytes: number): Promise<unknown> {
  const type = request.headers.get('content-type') || '';
  if (!type.toLowerCase().includes('application/json')) {
    throw new BodyError(415, 'نوع محتوای درخواست باید JSON باشد.');
  }
  const declared = Number(request.headers.get('content-length') || '0');
  if (declared > maxBytes) throw new BodyError(413, 'حجم داده‌ها بیش از حد مجاز است.');
  const reader = request.body?.getReader();
  if (!reader) throw new BodyError(400, 'بدنهٔ درخواست خالی است.');
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new BodyError(413, 'حجم داده‌ها بیش از حد مجاز است.');
    }
    chunks.push(value);
  }
  const text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new BodyError(400, 'درخواست نامعتبر است.');
  }
}
