import { NextRequest, NextResponse } from 'next/server';
import { BodyError, getClientIp, readJsonBody } from '../../../../lib/http';
import {
  OAUTH_CORS_HEADERS,
  OAUTH_NO_STORE_HEADERS,
  OAuthError,
  registerOAuthClient,
  type RegisterClientInput,
} from '../../../../lib/mcp-oauth';
import { LoginRateLimiter } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = new LoginRateLimiter({ windowMs: 15 * 60 * 1000, maxPerUser: 30, maxPerIp: 60 });

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (limiter.retryAfter(ip, 'oauth-register') > 0) {
    return NextResponse.json(
      { error: 'invalid_client_metadata', error_description: 'Too many registration requests.' },
      { status: 429, headers: OAUTH_NO_STORE_HEADERS },
    );
  }
  let body: RegisterClientInput;
  try {
    body = ((await readJsonBody(request, 16 * 1024)) ?? {}) as RegisterClientInput;
  } catch (error) {
    limiter.recordFailure(ip, 'oauth-register');
    const status = error instanceof BodyError ? error.status : 400;
    return NextResponse.json(
      { error: 'invalid_client_metadata', error_description: 'Invalid JSON request body.' },
      { status, headers: OAUTH_NO_STORE_HEADERS },
    );
  }

  try {
    const client = await registerOAuthClient(body);
    return NextResponse.json(client, { status: 201, headers: OAUTH_NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof OAuthError) {
      limiter.recordFailure(ip, 'oauth-register');
      return NextResponse.json(
        { error: error.code, error_description: error.message },
        { status: error.status, headers: OAUTH_NO_STORE_HEADERS },
      );
    }
    console.error('[oauth] register failed', error);
    return NextResponse.json(
      { error: 'server_error', error_description: 'Client registration failed.' },
      { status: 500, headers: OAUTH_NO_STORE_HEADERS },
    );
  }
}
