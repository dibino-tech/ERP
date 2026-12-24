import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, SessionStoreError } from '../../../../../lib/auth';
import { getWorkspaceRepository } from '../../../../../lib/storage';
import { resolveMember } from '../../../../../src/access';
import { buildTodayPresenceList, isMemberEmploymentActive } from '../../../../../src/hr-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };
const jsonError = (status: number, error: string) => NextResponse.json({ error }, { status, headers: noStore });

export async function GET(request: NextRequest) {
  let sessionUser;
  try {
    sessionUser = await getRequestUser(request);
  } catch (error) {
    if (error instanceof SessionStoreError) {
      return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    }
    throw error;
  }
  if (!sessionUser) {
    return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  }

  try {
    const repo = getWorkspaceRepository();
    const ws = await repo.read();
    const member = resolveMember(sessionUser, ws.members);
    if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
      return jsonError(403, 'حساب همکاری شما غیرفعال است.');
    }
    const payload = buildTodayPresenceList(ws.members, ws.workDays ?? []);
    return NextResponse.json(payload, { headers: noStore });
  } catch (error) {
    console.error('[hr/attendance/today-presence] failed', error);
    return jsonError(502, 'بارگذاری وضعیت حضور امروز ناموفق بود.');
  }
}
