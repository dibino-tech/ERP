import { NextRequest, NextResponse } from 'next/server';
import { isSameOrigin, jsonError } from '../../../../lib/http';
import {
  getTarazIntegration,
  requireAdminApi,
  upsertTarazIntegration,
} from '../../../../lib/taraz-client';
import { decryptSecret, isVaultConfigured } from '../../../../lib/vault-crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return jsonError(auth.status, auth.message);

  const doc = await getTarazIntegration();
  const connected = Boolean(doc?.accessTokenEnc && doc?.tarazUrl);

  return NextResponse.json(
    {
      vaultConfigured: isVaultConfigured(),
      connected,
      tarazUrl: doc?.tarazUrl || '',
      connectedUserName: connected ? doc?.connectedUserName || '' : '',
      connectedUserEmail: connected ? doc?.connectedUserEmail || '' : '',
      connectedAt: connected && doc?.connectedAt ? doc.connectedAt.toISOString() : null,
      memberMappings: doc?.memberMappings ?? {},
    },
    { headers: noStore },
  );
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return jsonError(auth.status, auth.message);
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');

  const doc = await getTarazIntegration();
  if (doc?.tarazUrl && isVaultConfigured()) {
    const tokens = [
      doc.accessTokenEnc ? decryptSecret(doc.accessTokenEnc) : '',
      doc.refreshTokenEnc ? decryptSecret(doc.refreshTokenEnc) : '',
    ].filter(Boolean);

    await Promise.all(
      tokens.map((token) =>
        fetch(`${doc.tarazUrl}/api/oauth/revoke`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
          cache: 'no-store',
        }).catch(() => undefined),
      ),
    );
  }

  await upsertTarazIntegration({
    accessTokenEnc: '',
    refreshTokenEnc: '',
    tokenExpiresAt: null,
    connectedUserEmail: '',
    connectedUserName: '',
    connectedAt: null,
    connectedBy: '',
    pendingOAuth: null,
  });

  return NextResponse.json({ disconnected: true }, { headers: noStore });
}
