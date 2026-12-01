import { NextRequest } from 'next/server';
import { entityWrite } from '../../../../../lib/entity-route';
import type { Ctx } from '../../../../../lib/entity-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
  return entityWrite(request, { kind: 'vaultGrants', method: 'delete', id });
}
