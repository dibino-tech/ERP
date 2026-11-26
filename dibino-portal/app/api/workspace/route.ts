import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '../../../lib/auth';
import { getWorkspaceRepository } from '../../../lib/storage';
import { normalizeWorkspacePayload } from '../../../src/workspace-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = getRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: 'لطفاً ابتدا وارد حساب کاربری شوید.' }, { status: 401 });
  }
  try {
    const repo = getWorkspaceRepository();
    const workspace = await repo.read();
    return NextResponse.json({ workspace, storageMode: repo.mode });
  } catch {
    return NextResponse.json({ error: 'بارگذاری داده‌های فضای کاری ناموفق بود.' }, { status: 502 });
  }
}

export async function PUT(request: NextRequest) {
  const user = getRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: 'لطفاً ابتدا وارد حساب کاربری شوید.' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const sanitized = normalizeWorkspacePayload(body);
    const repo = getWorkspaceRepository();
    const saved = await repo.write(sanitized);
    return NextResponse.json({ workspace: saved, storageMode: repo.mode });
  } catch {
    return NextResponse.json({ error: 'ذخیره‌سازی داده‌ها ناموفق بود.' }, { status: 502 });
  }
}
