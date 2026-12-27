import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser } from '../../../../../lib/auth';
import { isSameOrigin, jsonError } from '../../../../../lib/http';
import { revokeMcpKey } from '../../../../../lib/mcp-keys';
import { getWorkspaceRepository } from '../../../../../lib/storage';
import { effectiveUser, hasPermission } from '../../../../../src/access';
import type { Ctx } from '../../../../../lib/entity-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, ctx: Ctx<{ id: string }>) {
  try {
    const sessionUser = await getRequestUser(request);
    if (!sessionUser) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
    const ws = await getWorkspaceRepository().read();
    if (!hasPermission(effectiveUser(sessionUser, ws.members, ws.roles), 'mcp.manage')) return jsonError(403, 'نقش شما مجوز مدیریت کلیدهای MCP را ندارد.');
    if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
    const { id } = await ctx.params;
    const item = await revokeMcpKey(id.slice(0, 64));
    if (!item) return jsonError(404, 'کلید پیدا نشد.');
    return NextResponse.json({ item }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    console.error('[mcp-keys] revoke failed', error);
    return jsonError(502, 'ابطال کلید ناموفق بود.');
  }
}
