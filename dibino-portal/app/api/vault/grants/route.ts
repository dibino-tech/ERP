import { isVaultConfigured } from '../../../../lib/vault-crypto';
import { jsonError } from '../../../../lib/http';
import { NextRequest } from 'next/server';
import { entityList, entityWrite } from '../../../../lib/entity-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  if (!isVaultConfigured()) return jsonError(503, 'گاوصندوق پیکربندی نشده است: VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده.');
  return entityList(request, 'vaultGrants');
}

export function POST(request: NextRequest) {
  if (!isVaultConfigured()) return jsonError(503, 'گاوصندوق پیکربندی نشده است: VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده.');
  return entityWrite(request, { kind: 'vaultGrants', method: 'create' });
}
