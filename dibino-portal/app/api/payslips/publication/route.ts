import { NextRequest, NextResponse } from 'next/server';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../../lib/http';
import { savePayslipDraftNote } from '../../../../lib/payslip-publications';
import { requirePermissionApi } from '../../../../lib/taraz-client';
import { buildPayslipPublicationView, sanitizeAdminNote } from '../../../../src/payslip-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

export async function PUT(request: NextRequest) {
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
  const adminNote = sanitizeAdminNote(raw.adminNote);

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

  const updatedBy = auth.user.displayName || auth.user.username;
  const doc = await savePayslipDraftNote({
    memberId,
    year,
    month,
    adminNote,
    updatedBy,
  });

  return NextResponse.json(
    {
      ok: true,
      publication: buildPayslipPublicationView(doc),
    },
    { headers: noStore },
  );
}
