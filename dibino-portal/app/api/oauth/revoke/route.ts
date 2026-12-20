import { NextRequest, NextResponse } from 'next/server';
import {
  OAUTH_CORS_HEADERS,
  OAUTH_NO_STORE_HEADERS,
  revokeOAuthToken,
} from '../../../../lib/mcp-oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}

export async function POST(request: NextRequest) {
  try {
    const ct = (request.headers.get('content-type') || '').toLowerCase();
    const text = await request.text();
    let token = '';
    if (ct.includes('application/json')) {
      try {
        const parsed = JSON.parse(text || '{}') as { token?: unknown };
        if (typeof parsed.token === 'string') token = parsed.token.trim();
      } catch {
        token = '';
      }
    } else {
      token = (new URLSearchParams(text).get('token') ?? '').trim();
    }
    if (token) {
      await revokeOAuthToken(token);
    }
    // RFC 7009: always return 200 OK even if the token was unknown or already revoked.
    return NextResponse.json({ revoked: true }, { status: 200, headers: OAUTH_NO_STORE_HEADERS });
  } catch (error) {
    console.error('[oauth] revoke failed', error);
    return NextResponse.json(
      { error: 'server_error', error_description: 'Token revocation failed.' },
      { status: 500, headers: OAUTH_NO_STORE_HEADERS },
    );
  }
}
