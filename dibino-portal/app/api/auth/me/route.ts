import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, isDevFallbackEnabled } from '../../../../lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = getRequestUser(request);
  if (!user) {
    return NextResponse.json(
      { authenticated: false, devMode: isDevFallbackEnabled() },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  return NextResponse.json({ authenticated: true, user }, { headers: { 'Cache-Control': 'no-store' } });
}
