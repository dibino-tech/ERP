import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser } from '../../../../lib/auth';
import { entityGet, entityWrite } from '../../../../lib/entity-route';
import type { Ctx } from '../../../../lib/entity-route';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../../lib/http';
import { getWorkspaceRepository } from '../../../../lib/storage';
import { encryptSecret, isVaultConfigured } from '../../../../lib/vault-crypto';
import { effectiveUser, resolveMember } from '../../../../src/access';
import { applyEntityOp, EntityError } from '../../../../src/entity-ops';
import { isMemberEmploymentActive } from '../../../../src/hr-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
  if (!isVaultConfigured()) return jsonError(503, 'گاوصندوق پیکربندی نشده است: VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده.');
  return entityGet(request, 'vaultCredentials', id);
}

export async function PATCH(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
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

  const data: Record<string, unknown> = { ...body };
  // متن رمزشده فقط سمت سرور ساخته می‌شود؛ مقدار ارسالی کلاینت پذیرفته نمی‌شود.
  delete data.secretCiphertext;
  delete data.hasSecret;
  if ('secret' in data) {
    const plainSecret = typeof data.secret === 'string' ? data.secret : '';
    delete data.secret;
    if (plainSecret) {
      data.secretCiphertext = encryptSecret(plainSecret);
      data.hasSecret = true;
    } else if (data.clearSecret === true) {
      data.secretCiphertext = '';
      data.hasSecret = false;
    }
  }
  delete data.clearSecret;

  try {
    const repo = getWorkspaceRepository();
    const { saved, result } = await repo.update((current) => {
      const member = resolveMember(sessionUser, current.members);
      if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
        throw new EntityError(403, 'حساب همکاری شما غیرفعال است.');
      }
      const { next, entity } = applyEntityOp(current, effectiveUser(sessionUser, current.members, current.roles), {
        kind: 'vaultCredentials',
        method: 'update',
        id,
        data,
      });
      return { next, result: entity };
    });
    return NextResponse.json(
      { item: result, revision: saved.revision },
      { headers: { ...noStore, ETag: `"${saved.revision}"` } },
    );
  } catch (error) {
    if (error instanceof EntityError) return jsonError(error.status, error.message, error.issues ? { issues: error.issues } : {});
    console.error('[vault] update failed', error);
    return jsonError(502, 'به‌روزرسانی اعتبارنامه ناموفق بود.');
  }
}

export async function DELETE(request: NextRequest, ctx: Ctx<{ id: string }>) {
  const { id } = await ctx.params;
  if (!isVaultConfigured()) return jsonError(503, 'گاوصندوق پیکربندی نشده است: VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده.');
  return entityWrite(request, { kind: 'vaultCredentials', method: 'delete', id });
}
