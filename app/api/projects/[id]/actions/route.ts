import { NextRequest } from 'next/server';
import { entityList, entityWrite } from '../../../../../lib/entity-route';
import type { Ctx } from '../../../../../lib/entity-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
  return entityList(request, 'actions', id);
}

export async function POST(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
  return entityWrite(request, { kind: 'actions', method: 'create', projectId: id });
}
