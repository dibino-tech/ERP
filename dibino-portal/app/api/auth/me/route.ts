import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, isDevFallbackEnabled } from '../../../../lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = getRequestUser(request);
  // «وارد شده‌ام؟» خطا نیست: پاسخ ۲۰۰ با authenticated=false تا صفحهٔ ورود خطای کنسول نسازد.
  if (!user) {
    return NextResponse.json({ authenticated: false, devMode: isDevFallbackEnabled() }, { headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ authenticated: true, user }, { headers: { 'Cache-Control': 'no-store' } });
}
