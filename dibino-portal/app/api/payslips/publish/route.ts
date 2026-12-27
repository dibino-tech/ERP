import { NextRequest, NextResponse } from 'next/server';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../../lib/http';
import {
  fetchLiveTarazPayslipsForMember,
  getPayslipPublication,
  markPayslipNotified,
  notifyMemberPayslipPublished,
  publishPayslipRecord,
  unpublishPayslipRecord,
} from '../../../../lib/payslip-publications';
import { getTarazIntegration, requirePermissionApi, TarazApiError } from '../../../../lib/taraz-client';
import {
  buildPayslipPublicationView,
  jalaliMonthName,
  payslipPeriodKey,
  sanitizeAdminNote,
} from '../../../../src/payslip-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return jsonError(403, 'درخواست نامعتبر است.');
  }
  const auth = await requirePermissionApi(request, 'payslips.manage', 'این بخش فقط با مجوز مدیریت فیش حقوقی در دسترس است.');
  if (!auth.ok) {
    return jsonError(auth.status, auth.message);
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, 16_384);
  } catch (err) {
    if (err instanceof BodyError) return jsonError(err.status, err.message);
    return jsonError(400, 'درخواست نامعتبر است.');
  }

  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const memberId = typeof raw.memberId === 'string' ? raw.memberId.trim() : '';
  const year = Number(raw.year);
  const month = Number(raw.month);
  const action = raw.action === 'unpublish' ? 'unpublish' : 'publish';
  const hasAdminNote = typeof raw.adminNote === 'string';
  const adminNote = hasAdminNote ? sanitizeAdminNote(raw.adminNote) : undefined;
  const shouldNotify = raw.notify !== false;

  if (!memberId) return jsonError(400, 'شناسه همکار الزامی است.');
  if (!Number.isInteger(year) || year < 1300 || year > 1500) {
    return jsonError(400, 'سال فیش حقوقی نامعتبر است.');
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return jsonError(400, 'ماه فیش حقوقی نامعتبر است.');
  }

  const member = auth.workspace.members.find((m) => m.id === memberId);
  if (!member) {
    return jsonError(404, 'همکار مورد نظر یافت نشد.');
  }

  const actorName = auth.user.displayName || auth.user.username;

  if (action === 'unpublish') {
    const updated = await unpublishPayslipRecord({
      memberId,
      year,
      month,
      adminNote,
      updatedBy: actorName,
    });
    return NextResponse.json(
      {
        ok: true,
        publication: buildPayslipPublicationView(updated),
        notificationSent: false,
      },
      { headers: noStore },
    );
  }

  // action === 'publish'
  const tarazDoc = await getTarazIntegration();
  if (!tarazDoc?.accessTokenEnc || !tarazDoc?.tarazUrl) {
    return jsonError(400, 'اتصال تراز هنوز برقرار نشده است.');
  }

  try {
    const live = await fetchLiveTarazPayslipsForMember(member, tarazDoc);
    const periodKey = payslipPeriodKey(year, month);
    const livePayslip = live.byPeriodKey.get(periodKey) ?? null;

    let snapshot =
      live.matched && livePayslip && live.tarazPerson
        ? {
            payslip: livePayslip,
            member: live.memberInfo,
            tarazPerson: live.tarazPerson,
          }
        : null;

    if (!snapshot) {
      const existing = await getPayslipPublication(memberId, year, month);
      snapshot = existing?.publishedSnapshot ?? null;
    }

    if (!snapshot) {
      return jsonError(404, 'اطلاعات فیش حقوقی این دوره برای همکار در تراز یافت نشد.');
    }

    const { doc } = await publishPayslipRecord({
      memberId,
      year,
      month,
      adminNote,
      publishedBy: actorName,
      snapshot,
    });

    const notificationDetails = shouldNotify
      ? await notifyMemberPayslipPublished({
          memberId,
          year,
          month,
          monthName: snapshot.payslip.monthName || jalaliMonthName(month),
        })
      : {
          sent: 0,
          failed: 0,
          message: 'فیش حقوقی با موفقیت منتشر شد.',
        };

    if (notificationDetails.sent > 0) {
      await markPayslipNotified(memberId, year, month);
    }

    const refreshed = (await getPayslipPublication(memberId, year, month)) ?? doc;

    return NextResponse.json(
      {
        ok: true,
        publication: buildPayslipPublicationView(refreshed, livePayslip),
        notificationSent: notificationDetails.sent > 0,
        notificationDetails,
      },
      { headers: noStore },
    );
  } catch (err) {
    if (err instanceof TarazApiError) return jsonError(err.status, err.message);
    console.error('[payslips/publish] failed', err);
    return jsonError(502, 'انتشار فیش حقوقی با خطا مواجه شد.');
  }
}
