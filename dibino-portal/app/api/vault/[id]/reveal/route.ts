import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser } from '../../../../../lib/auth';
import type { Ctx } from '../../../../../lib/entity-route';
import { isSameOrigin, jsonError } from '../../../../../lib/http';
import { getWorkspaceRepository } from '../../../../../lib/storage';
import { decryptSecret, isVaultConfigured } from '../../../../../lib/vault-crypto';
import { effectiveUser, hasPermission, hasVaultGrant, identityKeys, resolveMember } from '../../../../../src/access';
import { isMemberEmploymentActive } from '../../../../../src/hr-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, ctx: Ctx<{ id: string }>) {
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

  try {
    const ws = await getWorkspaceRepository().read();
    const member = resolveMember(sessionUser, ws.members);
    if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
      return jsonError(403, 'حساب همکاری شما غیرفعال است.');
    }
    const user = effectiveUser(sessionUser, ws.members, ws.roles);
    const cred = (ws.vaultCredentials ?? []).find((c) => c.id === id);
    if (!cred) return jsonError(404, 'اعتبارنامه پیدا نشد.');

    if (!hasPermission(user, 'vault.manage')) {
      const keys = identityKeys(user, ws.members);
      if (!hasVaultGrant(cred.id, ws.vaultGrants ?? [], keys)) {
        return jsonError(403, 'شما به این اعتبارنامه دسترسی ندارید.');
      }
    }

    const secret = decryptSecret(cred.secretCiphertext);
    return NextResponse.json(
      { id: cred.id, username: cred.username, secret },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[vault] reveal failed', error);
    return jsonError(502, 'خواندن اعتبارنامه ناموفق بود.');
  }
}
