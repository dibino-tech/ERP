import { NextResponse } from 'next/server';
import { getWorkspaceRepository } from '../../../lib/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const repo = getWorkspaceRepository();
  return NextResponse.json({
    ok: true,
    storageMode: repo.mode,
    timestamp: new Date().toISOString(),
  });
}
