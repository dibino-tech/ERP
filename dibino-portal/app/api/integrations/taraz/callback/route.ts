import { NextRequest, NextResponse } from 'next/server';
import {
  getPublicOrigin,
  getTarazIntegration,
  registerLoopCallbackWithTaraz,
  requireAdminApi,
  upsertTarazIntegration,
} from '../../../../../lib/taraz-client';
import { encryptSecret, isVaultConfigured } from '../../../../../lib/vault-crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function redirectSettings(request: NextRequest, params: Record<string, string>) {
  const origin = getPublicOrigin(request);
  const url = new URL('/settings', origin);
  url.searchParams.set('tab', 'taraz');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return redirectSettings(request, { error: 'unauthorized' });
  }
  if (!isVaultConfigured()) {
    return redirectSettings(request, { error: 'vault_not_configured' });
  }

  const sp = request.nextUrl.searchParams;
  const oauthError = sp.get('error');
  if (oauthError) {
    await upsertTarazIntegration({ pendingOAuth: null });
    return redirectSettings(request, { error: oauthError });
  }

  const code = sp.get('code')?.trim() || '';
  const state = sp.get('state')?.trim() || '';
  const doc = await getTarazIntegration();
  const pending = doc?.pendingOAuth;

  if (!code || !state || !pending || pending.state !== state) {
    return redirectSettings(request, { error: 'invalid_state' });
  }

  // Reject stale pending OAuth (> 15 min)
  if (Date.now() - new Date(pending.createdAt).getTime() > 15 * 60 * 1000) {
    await upsertTarazIntegration({ pendingOAuth: null });
    return redirectSettings(request, { error: 'expired_state' });
  }

  let tokenRes: Response;
  try {
    tokenRes = await fetch(`${pending.tarazUrl}/api/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        redirect_uri: pending.redirectUri,
        client_id: pending.clientId,
        code_verifier: pending.codeVerifier,
      }),
      cache: 'no-store',
    });
  } catch {
    return redirectSettings(request, { error: 'token_network_error' });
  }

  if (!tokenRes.ok) {
    return redirectSettings(request, { error: 'token_exchange_failed' });
  }

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!tokenData.access_token) {
    return redirectSettings(request, { error: 'missing_access_token' });
  }

  let connectedUserName = '';
  let connectedUserEmail = '';
  try {
    const meRes = await fetch(`${pending.tarazUrl}/api/auth/me`, {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (meRes.ok) {
      const me = (await meRes.json()) as { name?: string; email?: string };
      connectedUserName = me.name ?? '';
      connectedUserEmail = me.email ?? '';
    }
  } catch {
    // Non-fatal
  }

  const expiresAt = new Date(Date.now() + (Number(tokenData.expires_in) || 3600) * 1000);
  const savedDoc = await upsertTarazIntegration({
    tarazUrl: pending.tarazUrl,
    clientId: pending.clientId,
    accessTokenEnc: encryptSecret(tokenData.access_token),
    refreshTokenEnc: tokenData.refresh_token ? encryptSecret(tokenData.refresh_token) : '',
    tokenExpiresAt: expiresAt,
    connectedUserName,
    connectedUserEmail,
    connectedAt: new Date(),
    connectedBy: auth.user.username,
    pendingOAuth: null,
  });

  await registerLoopCallbackWithTaraz(request, savedDoc, tokenData.access_token);

  return redirectSettings(request, { connected: '1' });
}
