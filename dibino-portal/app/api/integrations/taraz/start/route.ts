import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../../../lib/http';
import {
  createPkcePair,
  getPublicOrigin,
  getTarazIntegration,
  normalizeTarazUrl,
  requireAdminApi,
  TarazApiError,
  upsertTarazIntegration,
} from '../../../../../lib/taraz-client';
import { isVaultConfigured } from '../../../../../lib/vault-crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OAUTH_SCOPES = 'people:read payroll:read orders:read';

export async function POST(request: NextRequest) {
  if (!isVaultConfigured()) {
    return jsonError(
      503,
      'برای ذخیره امن توکن اتصال تراز، متغیر محیطی VAULT_ENCRYPTION_KEY باید روی سرور تنظیم شده باشد.',
    );
  }
  const auth = await requireAdminApi(request);
  if (!auth.ok) return jsonError(auth.status, auth.message);
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');

  let body: Record<string, unknown>;
  try {
    const raw = await readJsonBody(request, 16 * 1024);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return jsonError(400, 'بدنهٔ درخواست نامعتبر است.');
    }
    body = raw as Record<string, unknown>;
  } catch (err) {
    if (err instanceof BodyError) return jsonError(err.status, err.message);
    return jsonError(400, 'بدنهٔ درخواست نامعتبر است.');
  }

  let tarazUrl: string;
  try {
    tarazUrl = normalizeTarazUrl(typeof body.tarazUrl === 'string' ? body.tarazUrl : '');
  } catch (err) {
    if (err instanceof TarazApiError) return jsonError(err.status, err.message);
    return jsonError(400, 'آدرس تراز نامعتبر است.');
  }

  const origin = getPublicOrigin(request);
  const redirectUri = `${origin}/api/integrations/taraz/callback`;
  const existing = await getTarazIntegration();

  let clientId = existing?.tarazUrl === tarazUrl && existing.clientId ? existing.clientId : '';

  if (!clientId) {
    let regRes: Response;
    try {
      regRes = await fetch(`${tarazUrl}/api/oauth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: 'لوپ دیبینو',
          redirect_uris: [redirectUri],
          grant_types: ['authorization_code', 'refresh_token'],
          token_endpoint_auth_method: 'none',
        }),
        cache: 'no-store',
      });
    } catch {
      return jsonError(
        502,
        'امکان ارتباط با سرور تراز وجود ندارد. آدرس تراز و دسترس‌پذیری آن را بررسی کنید.',
      );
    }

    if (!regRes.ok) {
      return jsonError(
        502,
        `ثبت خودکار OAuth در تراز ناموفق بود (کد ${regRes.status}). مطمئن شوید نسخه جدید تراز با قابلیت OAuth دیپلوی شده است.`,
      );
    }

    const regData = (await regRes.json()) as { client_id?: string };
    if (!regData.client_id) {
      return jsonError(502, 'پاسخ ثبت کلاینت از تراز نامعتبر است.');
    }
    clientId = regData.client_id;
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const { codeVerifier, codeChallenge } = createPkcePair();

  await upsertTarazIntegration({
    tarazUrl,
    clientId,
    pendingOAuth: {
      state,
      codeVerifier,
      redirectUri,
      tarazUrl,
      clientId,
      createdAt: new Date(),
    },
  });

  const authorize = new URL(`${tarazUrl}/oauth/authorize`);
  authorize.searchParams.set('client_id', clientId);
  authorize.searchParams.set('redirect_uri', redirectUri);
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('state', state);
  authorize.searchParams.set('scope', OAUTH_SCOPES);
  authorize.searchParams.set('code_challenge', codeChallenge);
  authorize.searchParams.set('code_challenge_method', 'S256');

  return NextResponse.json(
    { authorizeUrl: authorize.toString() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
