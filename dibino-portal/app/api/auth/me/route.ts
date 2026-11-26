import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '../../../../lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = getRequestUser(request);
  if (!user) {
    return NextResponse.json(
      { authenticated: false, devMode: process.env.NODE_ENV !== 'production' },
      { status: 401 },
    );
  }
  return NextResponse.json({ authenticated: true, user });
}
