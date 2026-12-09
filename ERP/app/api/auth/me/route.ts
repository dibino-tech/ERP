import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, isDevFallbackEnabled } from '../../../../lib/auth';
import { getWorkspaceRepository } from '../../../../lib/storage';
import { effectiveUser, resolveMember } from '../../../../src/access';
import { isMemberEmploymentActive } from '../../../../src/hr-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const sessionUser = getRequestUser(request);
  // «وارد شده‌ام؟» خطا نیست: پاسخ ۲۰۰ با authenticated=false تا صفحهٔ ورود خطای کنسول نسازد.
  if (!sessionUser) {
    return NextResponse.json(
      { authenticated: false, devMode: isDevFallbackEnabled() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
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
    user = effectiveUser(sessionUser, ws.members);
  } catch {
    // fallback to sessionUser
  }
  return NextResponse.json({ authenticated: true, user }, { headers: { 'Cache-Control': 'no-store' } });
}
