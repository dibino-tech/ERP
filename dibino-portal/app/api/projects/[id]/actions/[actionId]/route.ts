import { NextRequest } from 'next/server';
import { entityGet, entityWrite } from '../../../../../../lib/entity-route';
import type { Ctx } from '../../../../../../lib/entity-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type P = { id: string; actionId: string };

export async function GET(request: NextRequest, ctx: Ctx<P>) {
  const { id, actionId } = await ctx.params;
  return entityGet(request, 'actions', actionId, id);
}

export async function PATCH(request: NextRequest, ctx: Ctx<P>) {
  const { id, actionId } = await ctx.params;
  return entityWrite(request, { kind: 'actions', method: 'update', id: actionId, projectId: id });
}

export async function DELETE(request: NextRequest, ctx: Ctx<P>) {
  const { id, actionId } = await ctx.params;
  return entityWrite(request, { kind: 'actions', method: 'delete', id: actionId, projectId: id });
}
