import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser } from '../../../lib/auth';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../lib/http';
import { createMcpKey, listMcpKeys } from '../../../lib/mcp-keys';
import { getWorkspaceRepository } from '../../../lib/storage';
import { effectiveUser, hasPermission } from '../../../src/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };

async function requireAdmin(request: NextRequest) {
  const sessionUser = await getRequestUser(request);
  if (!sessionUser) return { error: jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.') };
  const ws = await getWorkspaceRepository().read();
  const user = effectiveUser(sessionUser, ws.members, ws.roles);
  if (!hasPermission(user, 'mcp.manage')) return { error: jsonError(403, 'نقش شما مجوز مدیریت کلیدهای MCP را ندارد.') };
  return { user };
}

export async function GET(request: NextRequest) {
  try {
    const a = await requireAdmin(request);
    if (a.error) return a.error;
    return NextResponse.json({ items: await listMcpKeys() }, { headers: noStore });
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    console.error('[mcp-keys] list failed', error);
    return jsonError(502, 'بارگذاری کلیدها ناموفق بود.');
  }
}

export async function POST(request: NextRequest) {
  try {
    const a = await requireAdmin(request);
    if (a.error) return a.error;
    if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
    let body: { name?: unknown };
    try {
      body = ((await readJsonBody(request, 4096)) ?? {}) as typeof body;
    } catch (error) {
      if (error instanceof BodyError) return jsonError(error.status, 'درخواست نامعتبر است.');
      return jsonError(400, 'درخواست نامعتبر است.');
    }
    const name = String(body.name ?? '').trim().slice(0, 80);
    if (!name) return jsonError(400, 'نام کلید را وارد کنید.');
    const created = await createMcpKey(name, a.user!);
    return NextResponse.json(created, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    console.error('[mcp-keys] create failed', error);
    return jsonError(502, 'ساخت کلید ناموفق بود.');
  }
}
