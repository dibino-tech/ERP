import { NextRequest, NextResponse } from 'next/server';
import { revokeSessionToken, SESSION_COOKIE_NAME } from '../../../../lib/auth';
import { isSameOrigin, jsonError } from '../../../../lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
  // ابطال سمت سرور: کوکی کپی‌شده بعد از خروج دیگر کار نمی‌کند.
  revokeSessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.AUTH_COOKIE_INSECURE !== '1',
    path: '/',
    maxAge: 0,
  });
  return response;
}
