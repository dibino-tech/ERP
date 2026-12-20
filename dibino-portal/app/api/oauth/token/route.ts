import { NextRequest, NextResponse } from 'next/server';
import { getClientIp } from '../../../../lib/http';
import {
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  OAUTH_CORS_HEADERS,
  OAUTH_NO_STORE_HEADERS,
  OAuthError,
} from '../../../../lib/mcp-oauth';
import { LoginRateLimiter } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = new LoginRateLimiter({ windowMs: 15 * 60 * 1000, maxPerUser: 40, maxPerIp: 100 });

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}

async function parseTokenBody(request: NextRequest): Promise<Record<string, string>> {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  const text = await request.text();
  if (text.length > 32 * 1024) {
    throw new OAuthError('invalid_request', 'Request body too large.', 413);
  }
  if (ct.includes('application/json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text || '{}');
    } catch {
      throw new OAuthError('invalid_request', 'Malformed JSON body.', 400);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new OAuthError('invalid_request', 'JSON body must be an object.', 400);
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  }
  // Default: application/x-www-form-urlencoded (RFC 6749 standard)
  const sp = new URLSearchParams(text);
  const out: Record<string, string> = {};
  for (const [k, v] of sp.entries()) out[k] = v;
  return out;
}

function extractBasicClientAuth(request: NextRequest): { clientId?: string; clientSecret?: string } {
  const auth = request.headers.get('authorization') || '';
  const m = /^Basic\s+(.+)$/i.exec(auth.trim());
  if (!m) return {};
  try {
    const decoded = Buffer.from(m[1]!.trim(), 'base64').toString('utf8');
    const i = decoded.indexOf(':');
    if (i < 1) return {};
    return {
      clientId: decodeURIComponent(decoded.slice(0, i)),
      clientSecret: decodeURIComponent(decoded.slice(i + 1)),
    };
  } catch {
    return {};
  }
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (limiter.retryAfter(ip, 'oauth-token') > 0) {
    return NextResponse.json(
      { error: 'invalid_request', error_description: 'Too many token requests.' },
      { status: 429, headers: OAUTH_NO_STORE_HEADERS },
    );
  }

  try {
    const params = await parseTokenBody(request);
    const basic = extractBasicClientAuth(request);
    const clientId = (basic.clientId || params.client_id || '').trim();
    const clientSecret = basic.clientSecret || params.client_secret || undefined;
    const grantType = (params.grant_type || '').trim();

    if (grantType === 'authorization_code') {
      const result = await exchangeAuthorizationCode({
        code: (params.code || '').trim(),
        redirectUri: (params.redirect_uri || '').trim(),
        codeVerifier: (params.code_verifier || '').trim(),
        clientId,
        clientSecret,
      });
      return NextResponse.json(result, { status: 200, headers: OAUTH_NO_STORE_HEADERS });
    }

    if (grantType === 'refresh_token') {
      const result = await exchangeRefreshToken({
        refreshToken: (params.refresh_token || '').trim(),
        clientId: clientId || undefined,
        clientSecret,
      });
      return NextResponse.json(result, { status: 200, headers: OAUTH_NO_STORE_HEADERS });
    }

    throw new OAuthError('unsupported_grant_type', 'Supported grant_types: authorization_code, refresh_token.', 400);
  } catch (error) {
    if (error instanceof OAuthError) {
      limiter.recordFailure(ip, 'oauth-token');
      return NextResponse.json(
        { error: error.code, error_description: error.message },
        { status: error.status, headers: OAUTH_NO_STORE_HEADERS },
      );
    }
    console.error('[oauth] token exchange failed', error);
    return NextResponse.json(
      { error: 'server_error', error_description: 'Token exchange failed.' },
      { status: 500, headers: OAUTH_NO_STORE_HEADERS },
    );
  }
}
