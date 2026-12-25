import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { jsonError } from '../../../../../lib/http';
import { getWorkspaceRepository } from '../../../../../lib/storage';
import {
  fetchTarazEmployees,
  getTarazIntegration,
} from '../../../../../lib/taraz-client';
import { decryptSecret, isVaultConfigured } from '../../../../../lib/vault-crypto';
import { computeWorkDayDurationSeconds } from '../../../../../src/hr-domain';
import {
  getTarazPersonId,
  matchMemberToTarazPerson,
  roundHours,
} from '../../../../../src/payslip-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function safeTokenEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length || ab.length === 0) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization') || '';
  const match = /^\s*Bearer\s+(\S+)\s*$/i.exec(authHeader);
  const bearer = match?.[1] ?? '';
  if (!bearer) {
    return jsonError(401, 'توکن دسترسی ارسال نشده است.');
  }

  const doc = await getTarazIntegration();
  const storedToken =
    doc?.loopIntegrationTokenEnc && isVaultConfigured()
      ? decryptSecret(doc.loopIntegrationTokenEnc)
      : '';
  const envToken = process.env.LOOP_INTEGRATION_KEY?.trim() || '';

  const authorized =
    (storedToken && safeTokenEqual(bearer, storedToken)) ||
    (envToken && safeTokenEqual(bearer, envToken));
  if (!authorized) {
    return jsonError(401, 'توکن یکپارچه‌سازی نامعتبر است.');
  }

  const sp = request.nextUrl.searchParams;
  const employeeId = sp.get('employeeId')?.trim() || '';
  const from = sp.get('from')?.trim() || '';
  const to = sp.get('to')?.trim() || '';

  if (!employeeId) {
    return jsonError(400, 'شناسه همکار (employeeId) الزامی است.');
  }
  if (!ISO_DATE_RE.test(from) || !ISO_DATE_RE.test(to) || from > to) {
    return jsonError(400, 'بازه تاریخ (from و to) باید به قالب YYYY-MM-DD و معتبر باشد.');
  }

  const workspace = await getWorkspaceRepository().read();
  const mappings = doc?.memberMappings ?? {};

  // 1. Reverse manual mapping: loopMemberId -> tarazPersonId
  let member = workspace.members.find((m) => mappings[m.id]?.trim() === employeeId) ?? null;

  // 2. Direct memberId match (useful when called with Loop member id)
  if (!member) {
    member = workspace.members.find((m) => m.id === employeeId) ?? null;
  }

  // 3. Fallback: fetch Taraz employees & match by phone/email
  if (!member && doc?.accessTokenEnc && doc?.tarazUrl) {
    try {
      const tarazEmployees = await fetchTarazEmployees(doc);
      const targetTaraz = tarazEmployees.find((e) => getTarazPersonId(e) === employeeId);
      if (targetTaraz) {
        member =
          workspace.members.find((m) => {
            const matched = matchMemberToTarazPerson(m, [targetTaraz], mappings);
            return Boolean(matched);
          }) ?? null;
      }
    } catch {
      // ignore fallback error
    }
  }

  if (!member) {
    return jsonError(404, 'همکار متناظر با این شناسه در لوپ یافت نشد؛ لطفاً نگاشت همکار را در تنظیمات لوپ بررسی کنید.');
  }

  const workDays = (workspace.workDays ?? [])
    .filter((wd) => wd.memberId === member!.id && wd.date >= from && wd.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));

  let totalSeconds = 0;
  const days = workDays
    .map((wd) => {
      const seconds = computeWorkDayDurationSeconds(wd);
      totalSeconds += seconds;
      return {
        date: wd.date,
        hours: roundHours(seconds / 3600),
      };
    })
    .filter((d) => d.hours > 0);

  return NextResponse.json(
    {
      employeeId,
      memberId: member.id,
      memberName: member.name,
      from,
      to,
      totalHours: roundHours(totalSeconds / 3600),
      days,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
