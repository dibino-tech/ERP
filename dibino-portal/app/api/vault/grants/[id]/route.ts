import { isVaultConfigured } from '../../../../../lib/vault-crypto';
import { jsonError } from '../../../../../lib/http';
import { NextRequest } from 'next/server';
import { entityWrite } from '../../../../../lib/entity-route';
import type { Ctx } from '../../../../../lib/entity-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
  if (!isVaultConfigured()) return jsonError(503, 'گاوصندوق پیکربندی نشده است: VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده.');
  return entityWrite(request, { kind: 'vaultGrants', method: 'delete', id });
}
