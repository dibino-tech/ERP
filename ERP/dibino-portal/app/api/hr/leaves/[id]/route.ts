import { NextRequest } from 'next/server';
import { entityGet, entityWrite } from '../../../../../lib/entity-route';
import type { Ctx } from '../../../../../lib/entity-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
  return entityGet(request, 'leaveRequests', id);
}

export async function PATCH(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
  return entityWrite(request, { kind: 'leaveRequests', method: 'update', id });
}

export async function DELETE(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
  return entityWrite(request, { kind: 'leaveRequests', method: 'delete', id });
}
