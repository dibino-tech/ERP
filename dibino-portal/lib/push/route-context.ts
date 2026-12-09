import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser } from '../auth';
import { jsonError } from '../http';
import { getWorkspaceRepository } from '../storage';
import { resolveMember } from '../../src/access';
import { isMemberEmploymentActive } from '../../src/hr-domain';
import type { AuthUser } from '../../src/types';
import { recipientKeyFor } from './service';

export const noStore = { 'Cache-Control': 'no-store' };

/** کاربر واردشده و کلید گیرندهٔ او؛ در غیر این صورت پاسخ خطا. */
export async function pushContext(request: NextRequest): Promise<{ user: AuthUser; recipientKey: string } | NextResponse> {
  let user: AuthUser | null;
  try {
    user = await getRequestUser(request);
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    throw error;
  }
  if (!user) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  const ws = await getWorkspaceRepository().read();
  const member = resolveMember(user, ws.members);
  if (user.role !== 'admin' && member && !isMemberEmploymentActive(member)) return jsonError(403, 'حساب همکاری شما غیرفعال است.');
  return { user, recipientKey: recipientKeyFor(user, ws.members) };
}
