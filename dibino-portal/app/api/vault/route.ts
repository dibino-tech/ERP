import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser } from '../../../lib/auth';
import { entityList } from '../../../lib/entity-route';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../lib/http';
import { getWorkspaceRepository } from '../../../lib/storage';
import { encryptSecret, isVaultConfigured } from '../../../lib/vault-crypto';
import { effectiveUser, resolveMember } from '../../../src/access';
import { applyEntityOp, EntityError } from '../../../src/entity-ops';
import { isMemberEmploymentActive } from '../../../src/hr-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

export function GET(request: NextRequest) {
  if (!isVaultConfigured()) return jsonError(503, 'گاوصندوق پیکربندی نشده است: VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده.');
  return entityList(request, 'vaultCredentials');
}

export async function POST(request: NextRequest) {
  if (!isVaultConfigured()) return jsonError(503, 'گاوصندوق پیکربندی نشده است: VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده.');
  let sessionUser;
  try {
    sessionUser = await getRequestUser(request);
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    throw error;
  }
  if (!sessionUser) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');

  let body: Record<string, unknown>;
  try {
    const raw = await readJsonBody(request, 256 * 1024);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return jsonError(400, 'بدنهٔ درخواست باید شیء JSON باشد.');
    body = raw as Record<string, unknown>;
  } catch (error) {
    if (error instanceof BodyError) return jsonError(error.status, error.message);
    return jsonError(400, 'درخواست نامعتبر است.');
  }

  const plainSecret = typeof body.secret === 'string' ? body.secret : '';
  const data: Record<string, unknown> = { ...body };
  // متن رمزشده فقط سمت سرور ساخته می‌شود؛ مقدار ارسالی کلاینت پذیرفته نمی‌شود.
  delete data.secretCiphertext;
  delete data.hasSecret;
  delete data.secret;
  data.secretCiphertext = plainSecret ? encryptSecret(plainSecret) : '';
  data.hasSecret = Boolean(data.secretCiphertext);

  try {
    const repo = getWorkspaceRepository();
    const { saved, result } = await repo.update((current) => {
      const member = resolveMember(sessionUser, current.members);
      if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
        throw new EntityError(403, 'حساب همکاری شما غیرفعال است.');
      }
      const { next, entity } = applyEntityOp(current, effectiveUser(sessionUser, current.members, current.roles), {
        kind: 'vaultCredentials',
        method: 'create',
        data,
      });
      return { next, result: entity };
    });
    return NextResponse.json(
      { item: result, revision: saved.revision },
      { status: 201, headers: { ...noStore, ETag: `"${saved.revision}"` } },
    );
  } catch (error) {
    if (error instanceof EntityError) return jsonError(error.status, error.message, error.issues ? { issues: error.issues } : {});
    console.error('[vault] create failed', error);
    return jsonError(502, 'ذخیره‌سازی اعتبارنامه ناموفق بود.');
  }
}
