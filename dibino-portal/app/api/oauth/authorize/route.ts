import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, SessionStoreError } from '../../../../lib/auth';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../../lib/http';
import {
  createAuthorizationCode,
  OAuthError,
  validateAuthorizeRequest,
  type AuthorizeRequestParams,
} from '../../../../lib/mcp-oauth';
import { effectiveUser, resolveMember } from '../../../../src/access';
import { isMemberEmploymentActive } from '../../../../src/hr-domain';
import { getWorkspaceRepository } from '../../../../lib/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

function paramsFromUrl(url: URL): AuthorizeRequestParams {
  return {
    clientId: (url.searchParams.get('client_id') ?? '').trim(),
    redirectUri: (url.searchParams.get('redirect_uri') ?? '').trim(),
    responseType: (url.searchParams.get('response_type') ?? '').trim(),
    codeChallenge: (url.searchParams.get('code_challenge') ?? '').trim(),
    codeChallengeMethod: (url.searchParams.get('code_challenge_method') ?? '').trim(),
    state: url.searchParams.get('state') ?? '',
    scope: (url.searchParams.get('scope') ?? '').trim(),
    resource: (url.searchParams.get('resource') ?? '').trim(),
  };
}

function buildRedirectUrl(redirectUri: string, query: Record<string, string>): string {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(query)) {
    if (v) url.searchParams.set(k, v);
  }
  return url.toString();
}

async function resolveAuthenticatedUser(request: NextRequest) {
  const sessionUser = await getRequestUser(request);
  if (!sessionUser) return null;
  const ws = await getWorkspaceRepository().read();
  const member = resolveMember(sessionUser, ws.members);
  if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
    return null;
  }
  return effectiveUser(sessionUser, ws.members, ws.roles);
}

/** بررسی پارامترهای OAuth و وضعیت نشست کاربر برای صفحهٔ تأیید دسترسی. */
export async function GET(request: NextRequest) {
  try {
    const params = paramsFromUrl(request.nextUrl);
    const { client, scope } = await validateAuthorizeRequest(params);
    const user = await resolveAuthenticatedUser(request);
    let redirectHost = '';
    try {
      redirectHost = new URL(params.redirectUri).host;
    } catch {
      redirectHost = params.redirectUri;
    }
    return NextResponse.json(
      {
        valid: true,
        authenticated: Boolean(user),
        user: user
          ? {
              username: user.username,
              displayName: user.displayName,
              role: user.role,
              roleLabel: user.roleLabel,
            }
          : null,
        client: {
          clientId: client.clientId,
          clientName: client.clientName,
          redirectHost,
        },
        scope,
      },
      { headers: noStore },
    );
  } catch (error) {
    if (error instanceof OAuthError) {
      return NextResponse.json({ valid: false, error: error.code, error_description: error.message }, { status: error.status, headers: noStore });
    }
    if (error instanceof SessionStoreError) {
      return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    }
    console.error('[oauth] authorize GET failed', error);
    return jsonError(500, 'بررسی درخواست اتصال ناموفق بود.');
  }
}

/** ثبت تصمیم کاربر (تأیید یا انصراف) و ساخت کد مجوز یک‌بارمصرف. */
export async function POST(request: NextRequest) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
    const user = await resolveAuthenticatedUser(request);
    if (!user) return jsonError(401, 'ابتدا وارد حساب لوپ خود شوید.');

    let body: Record<string, unknown>;
    try {
      body = ((await readJsonBody(request, 16 * 1024)) ?? {}) as Record<string, unknown>;
    } catch (error) {
      if (error instanceof BodyError) return jsonError(error.status, 'درخواست نامعتبر است.');
      return jsonError(400, 'درخواست نامعتبر است.');
    }

    const decision = body.decision === 'approve' ? 'approve' : body.decision === 'deny' ? 'deny' : null;
    if (!decision) return jsonError(400, 'تصمیم نامعتبر است.');

    const params: AuthorizeRequestParams = {
      clientId: String(body.client_id ?? '').trim(),
      redirectUri: String(body.redirect_uri ?? '').trim(),
      responseType: String(body.response_type ?? '').trim(),
      codeChallenge: String(body.code_challenge ?? '').trim(),
      codeChallengeMethod: String(body.code_challenge_method ?? '').trim(),
      state: typeof body.state === 'string' ? body.state : '',
      scope: String(body.scope ?? '').trim(),
      resource: String(body.resource ?? '').trim(),
    };

    const { client, scope } = await validateAuthorizeRequest(params);

    if (decision === 'deny') {
      const redirectTo = buildRedirectUrl(params.redirectUri, {
        error: 'access_denied',
        error_description: 'User denied access',
        ...(params.state ? { state: params.state } : {}),
      });
      return NextResponse.json({ redirectTo }, { headers: noStore });
    }

    const code = await createAuthorizationCode({
      clientId: client.clientId,
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge,
      scope,
      resource: params.resource || undefined,
      user,
    });

    const redirectTo = buildRedirectUrl(params.redirectUri, {
      code,
      ...(params.state ? { state: params.state } : {}),
    });
    return NextResponse.json({ redirectTo }, { headers: noStore });
  } catch (error) {
    if (error instanceof OAuthError) {
      return NextResponse.json({ error: error.code, error_description: error.message }, { status: error.status, headers: noStore });
    }
    if (error instanceof SessionStoreError) {
      return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    }
    console.error('[oauth] authorize POST failed', error);
    return jsonError(500, 'صدور مجوز اتصال ناموفق بود.');
  }
}
