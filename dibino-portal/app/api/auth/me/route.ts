import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser, isDevFallbackEnabled } from '../../../../lib/auth';
import { jsonError } from '../../../../lib/http';
import { getWorkspaceRepository } from '../../../../lib/storage';
import { effectiveUser, resolveMember } from '../../../../src/access';
import { isMemberEmploymentActive } from '../../../../src/hr-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  let sessionUser;
  try {
    sessionUser = await getRequestUser(request);
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    throw error;
  }
  // «وارد شده‌ام؟» خطا نیست: پاسخ ۲۰۰ با authenticated=false تا صفحهٔ ورود خطای کنسول نسازد.
  if (!sessionUser) {
    return NextResponse.json({ authenticated: false, devMode: isDevFallbackEnabled() }, { headers: { 'Cache-Control': 'no-store' } });
  }
  let user = sessionUser;
  try {
    const ws = await getWorkspaceRepository().read();
    const member = resolveMember(sessionUser, ws.members);
    if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
      return NextResponse.json(
        { authenticated: false, devMode: isDevFallbackEnabled() },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    user = effectiveUser(sessionUser, ws.members, ws.roles);
  } catch {
    // fallback to sessionUser
  }
  return NextResponse.json({ authenticated: true, user }, { headers: { 'Cache-Control': 'no-store' } });
}
