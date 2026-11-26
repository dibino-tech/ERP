import { NextRequest, NextResponse } from 'next/server';
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  verifyCredentials,
} from '../../../../lib/auth';
import { BodyError, getClientIp, isSameOrigin, jsonError, readJsonBody } from '../../../../lib/http';
import { loginRateLimiter } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
  let body: { username?: unknown; password?: unknown };
  try {
    body = ((await readJsonBody(request, 4096)) ?? {}) as typeof body;
  } catch (error) {
    if (error instanceof BodyError) return jsonError(error.status === 413 ? 413 : 400, 'درخواست نامعتبر است.');
    return jsonError(400, 'درخواست نامعتبر است.');
  }
  const username = String(body.username ?? '').trim().slice(0, 100);
  const password = String(body.password ?? '').slice(0, 200);
  const fields: Record<string, string> = {};
  if (!username) fields.username = 'نام کاربری را وارد کنید.';
  if (!password) fields.password = 'رمز عبور را وارد کنید.';
  if (Object.keys(fields).length) return jsonError(400, 'نام کاربری و رمز عبور الزامی است.', { fields });

  const ip = getClientIp(request);
  const wait = loginRateLimiter.retryAfter(ip, username);
  if (wait > 0) {
    const minutes = Math.ceil(wait / 60);
    return NextResponse.json(
      { error: `تلاش‌های ناموفق زیاد بود. لطفاً ${minutes} دقیقهٔ دیگر دوباره امتحان کنید.`, retryAfter: wait },
      { status: 429, headers: { 'Retry-After': String(wait), 'Cache-Control': 'no-store' } },
    );
  }

  let user;
  try {
    user = verifyCredentials(username, password);
  } catch (error) {
    console.error('[auth] login configuration error', error);
    return jsonError(500, 'پیکربندی ورود روی سرور کامل نیست.');
  }
  if (!user) {
    loginRateLimiter.recordFailure(ip, username);
    return jsonError(401, 'نام کاربری یا رمز عبور نادرست است.');
  }
  loginRateLimiter.recordSuccess(ip, username);

  const response = NextResponse.json({ user }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(SESSION_COOKIE_NAME, createSessionToken(user), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.AUTH_COOKIE_INSECURE !== '1',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}
