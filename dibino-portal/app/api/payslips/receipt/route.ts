import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, SessionStoreError } from '../../../../lib/auth';
import { isSameOrigin, jsonError } from '../../../../lib/http';
import {
  clearPayslipReceiptMetadata,
  getPayslipPublication,
  setPayslipReceiptMetadata,
} from '../../../../lib/payslip-publications';
import {
  deletePayslipReceiptFile,
  getPayslipReceiptFile,
  getPayslipReceiptMeta,
  savePayslipReceiptFile,
} from '../../../../lib/payslip-receipts';
import { getWorkspaceRepository } from '../../../../lib/storage';
import { requirePermissionApi } from '../../../../lib/taraz-client';
import { effectiveUser, hasPermission, resolveMember } from '../../../../src/access';
import type { AuthUser, WorkspaceMember, WorkspacePayload } from '../../../../src/types';
import {
  buildPayslipPublicationView,
  MAX_PAYSLIP_RECEIPT_BYTES,
  resolvePayslipReceiptAccess,
  resolveTargetMemberForPayslip,
  validatePayslipReceiptUpload,
} from '../../../../src/payslip-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };
const MAX_MULTIPART_BYTES = MAX_PAYSLIP_RECEIPT_BYTES + 256 * 1024;

function parsePeriod(sp: URLSearchParams): { year: number; month: number } | { error: string } {
  const year = Number(sp.get('year') || '');
  const month = Number(sp.get('month') || '');
  if (!Number.isInteger(year) || year < 1300 || year > 1500) {
    return { error: 'سال فیش حقوقی نامعتبر است.' };
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { error: 'ماه فیش حقوقی نامعتبر است.' };
  }
  return { year, month };
}

function contentDisposition(fileName: string, inline: boolean): string {
  const ascii = fileName.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
  const encoded = encodeURIComponent(fileName);
  const kind = inline ? 'inline' : 'attachment';
  return `${kind}; filename="${ascii || 'receipt'}"; filename*=UTF-8''${encoded}`;
}

async function loadSession(request: NextRequest): Promise<
  | { error: NextResponse }
  | {
      user: AuthUser;
      workspace: WorkspacePayload;
      isAdmin: boolean;
      currentMember: WorkspaceMember | null;
    }
> {
  try {
    const sessionUser = await getRequestUser(request);
    if (!sessionUser) return { error: jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.') };
    const workspace = await getWorkspaceRepository().read();
    const eff = effectiveUser(sessionUser, workspace.members, workspace.roles);
    return {
      user: eff,
      workspace,
      isAdmin: hasPermission(eff, 'payslips.manage'),
      currentMember: resolveMember(eff, workspace.members),
    };
  } catch (err) {
    if (err instanceof SessionStoreError) {
      return { error: jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.') };
    }
    throw err;
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await loadSession(request);
  if ('error' in session) return session.error;

  const sp = request.nextUrl.searchParams;
  const period = parsePeriod(sp);
  if ('error' in period) return jsonError(400, period.error);

  const target = resolveTargetMemberForPayslip({
    isAdmin: session.isAdmin,
    requestedMemberId: sp.get('memberId'),
    currentMember: session.currentMember,
    members: session.workspace.members,
  });

  const publication = target.member
    ? await getPayslipPublication(target.member.id, period.year, period.month)
    : null;
  const meta = target.member
    ? await getPayslipReceiptMeta(target.member.id, period.year, period.month)
    : null;
  const hasReceipt = Boolean(meta) || Boolean(publication?.hasReceipt && publication.receiptFileName);

  const access = resolvePayslipReceiptAccess({
    isAdmin: session.isAdmin,
    targetForbidden: target.forbidden,
    targetMemberId: target.member?.id ?? null,
    currentMemberId: session.currentMember?.id ?? null,
    publicationStatus: publication ? publication.status : 'unpublished',
    hasReceipt,
  });
  if (!access.ok) return jsonError(access.status, access.error);

  const file = await getPayslipReceiptFile(target.member!.id, period.year, period.month);
  if (!file) return jsonError(404, 'رسید فیش حقوقی یافت نشد.');

  const inline = sp.get('inline') === '1';
  return new NextResponse(new Uint8Array(file.bytes), {
    status: 200,
    headers: {
      ...noStore,
      'Content-Type': file.contentType,
      'Content-Length': String(file.bytes.byteLength),
      'Content-Disposition': contentDisposition(file.fileName, inline),
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isSameOrigin(request)) {
    return jsonError(403, 'درخواست نامعتبر است.');
  }
  const auth = await requirePermissionApi(request, 'payslips.manage', 'این بخش فقط با مجوز مدیریت فیش حقوقی در دسترس است.');
  if (!auth.ok) {
    return jsonError(auth.status, auth.message);
  }

  const declared = Number(request.headers.get('content-length') || '0');
  if (declared > MAX_MULTIPART_BYTES) {
    return jsonError(413, 'حجم فایل رسید نباید بیشتر از ۵ مگابایت باشد.');
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(400, 'درخواست نامعتبر است.');
  }

  const memberId = String(form.get('memberId') ?? '').trim();
  const year = Number(form.get('year'));
  const month = Number(form.get('month'));
  const file = form.get('file');

  if (!memberId) return jsonError(400, 'شناسه همکار الزامی است.');
  if (!Number.isInteger(year) || year < 1300 || year > 1500) {
    return jsonError(400, 'سال فیش حقوقی نامعتبر است.');
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return jsonError(400, 'ماه فیش حقوقی نامعتبر است.');
  }
  if (!(file instanceof File)) {
    return jsonError(400, 'فایل رسید ارسال نشده است.');
  }

  const member = auth.workspace.members.find((m) => m.id === memberId);
  if (!member) return jsonError(404, 'همکار مورد نظر یافت نشد.');

  const bytes = new Uint8Array(await file.arrayBuffer());
  const validated = validatePayslipReceiptUpload({
    bytes,
    fileName: file.name,
    declaredType: file.type,
  });
  if (!validated.ok) {
    return jsonError(validated.error.includes('۵ مگابایت') ? 413 : 400, validated.error);
  }

  const actorName = auth.user.displayName || auth.user.username;
  await savePayslipReceiptFile({
    memberId,
    year,
    month,
    fileName: validated.fileName,
    contentType: validated.contentType,
    bytes,
    updatedBy: actorName,
  });
  const doc = await setPayslipReceiptMetadata({
    memberId,
    year,
    month,
    fileName: validated.fileName,
    contentType: validated.contentType,
    updatedBy: actorName,
  });

  return NextResponse.json(
    { ok: true, publication: buildPayslipPublicationView(doc) },
    { headers: noStore },
  );
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  if (!isSameOrigin(request)) {
    return jsonError(403, 'درخواست نامعتبر است.');
  }
  const auth = await requirePermissionApi(request, 'payslips.manage', 'این بخش فقط با مجوز مدیریت فیش حقوقی در دسترس است.');
  if (!auth.ok) {
    return jsonError(auth.status, auth.message);
  }

  const sp = request.nextUrl.searchParams;
  const period = parsePeriod(sp);
  if ('error' in period) return jsonError(400, period.error);
  const memberId = (sp.get('memberId') || '').trim();
  if (!memberId) return jsonError(400, 'شناسه همکار الزامی است.');

  const member = auth.workspace.members.find((m) => m.id === memberId);
  if (!member) return jsonError(404, 'همکار مورد نظر یافت نشد.');

  const actorName = auth.user.displayName || auth.user.username;
  await deletePayslipReceiptFile(memberId, period.year, period.month);
  const doc = await clearPayslipReceiptMetadata({
    memberId,
    year: period.year,
    month: period.month,
    updatedBy: actorName,
  });

  return NextResponse.json(
    {
      ok: true,
      publication: buildPayslipPublicationView(doc),
    },
    { headers: noStore },
  );
}
