import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, SessionStoreError } from '../../../lib/auth';
import { jsonError } from '../../../lib/http';
import {
  fetchLiveTarazPayslipsForMember,
  listMemberPayslipPublications,
} from '../../../lib/payslip-publications';
import { getPayslipReceiptMeta } from '../../../lib/payslip-receipts';
import { getWorkspaceRepository } from '../../../lib/storage';
import { getTarazIntegration, TarazApiError } from '../../../lib/taraz-client';
import { effectiveUser, hasPermission, resolveMember } from '../../../src/access';
import {
  buildEmployeePublishedPeriods,
  buildPayslipPublicationView,
  mergeAdminPeriodsWithPublications,
  payslipPeriodKey,
  resolveTargetMemberForPayslip,
  type PayslipPublicationView,
} from '../../../src/payslip-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

async function withReceiptMetadata(
  view: PayslipPublicationView | null,
  memberId: string,
  year: number,
  month: number,
): Promise<PayslipPublicationView | null> {
  if (!view) return null;
  const meta = await getPayslipReceiptMeta(memberId, year, month);
  if (!meta) {
    return { ...view, hasReceipt: false, receiptFileName: null, receiptContentType: null };
  }
  return {
    ...view,
    hasReceipt: true,
    receiptFileName: meta.fileName,
    receiptContentType: meta.contentType,
  };
}

export async function GET(request: NextRequest) {
  let sessionUser;
  try {
    sessionUser = await getRequestUser(request);
  } catch (err) {
    if (err instanceof SessionStoreError) {
      return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    }
    throw err;
  }
  if (!sessionUser) {
    return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  }

  const workspace = await getWorkspaceRepository().read();
  const eff = effectiveUser(sessionUser, workspace.members, workspace.roles);
  const isAdmin = hasPermission(eff, 'payslips.manage');
  const currentMember = resolveMember(eff, workspace.members);

  const sp = request.nextUrl.searchParams;
  const requestedMemberId = sp.get('memberId');
  const target = resolveTargetMemberForPayslip({
    isAdmin,
    requestedMemberId,
    currentMember,
    members: workspace.members,
  });

  if (target.forbidden) {
    return jsonError(403, 'شما فقط مجاز به مشاهده فیش حقوقی خودتان هستید.');
  }

  const reqYear = Number(sp.get('year') || '');
  const reqMonth = Number(sp.get('month') || '');

  // --- NON-ADMIN: ONLY published payslips of THIS member from Loop ---
  if (!isAdmin) {
    if (!target.member) {
      return NextResponse.json(
        {
          connected: true,
          matched: false,
          isAdmin: false,
          member: null,
          tarazPerson: null,
          availablePeriods: [],
          selectedPeriod: null,
          payslip: null,
          publication: null,
        },
        { headers: noStore },
      );
    }

    const publishedDocs = await listMemberPayslipPublications(target.member.id, true);
    const availablePeriods = buildEmployeePublishedPeriods(publishedDocs);

    let selectedPeriod = availablePeriods[0] ?? null;
    if (reqYear && reqMonth) {
      const exact = availablePeriods.find((p) => p.year === reqYear && p.month === reqMonth);
      if (exact) selectedPeriod = exact;
    }

    const selectedDoc = selectedPeriod
      ? publishedDocs.find(
          (d) => d.year === selectedPeriod.year && d.month === selectedPeriod.month,
        ) ?? null
      : null;

    const snap = selectedDoc?.publishedSnapshot ?? null;
    const publication = selectedDoc
      ? await withReceiptMetadata(
          buildPayslipPublicationView(selectedDoc),
          target.member.id,
          selectedDoc.year,
          selectedDoc.month,
        )
      : null;

    return NextResponse.json(
      {
        connected: true,
        matched: true,
        isAdmin: false,
        member: snap?.member ?? {
          id: target.member.id,
          name: target.member.name,
          title: target.member.title,
          department: target.member.department,
          cooperationType: target.member.cooperationType || '',
        },
        tarazPerson: snap?.tarazPerson ?? null,
        availablePeriods,
        selectedPeriod,
        payslip: snap?.payslip ?? null,
        publication,
      },
      { headers: noStore },
    );
  }

  // --- ADMIN: Can select any member, sees live Taraz data + publication workflow ---
  const adminMembers = workspace.members
    .filter((m) => m.active)
    .map((m) => ({
      id: m.id,
      name: m.name,
      title: m.title,
      department: m.department,
    }));

  const doc = await getTarazIntegration();
  if (!doc?.accessTokenEnc || !doc?.tarazUrl) {
    return NextResponse.json(
      {
        connected: false,
        matched: false,
        isAdmin: true,
        member: target.member
          ? {
              id: target.member.id,
              name: target.member.name,
              title: target.member.title,
              department: target.member.department,
              cooperationType: target.member.cooperationType || '',
            }
          : null,
        tarazPerson: null,
        availablePeriods: [],
        selectedPeriod: null,
        payslip: null,
        publication: null,
        members: adminMembers,
      },
      { headers: noStore },
    );
  }

  if (!target.member) {
    return NextResponse.json(
      {
        connected: true,
        matched: false,
        isAdmin: true,
        member: null,
        tarazPerson: null,
        availablePeriods: [],
        selectedPeriod: null,
        payslip: null,
        publication: null,
        members: adminMembers,
      },
      { headers: noStore },
    );
  }

  try {
    const [live, publications] = await Promise.all([
      fetchLiveTarazPayslipsForMember(target.member, doc),
      listMemberPayslipPublications(target.member.id, false),
    ]);

    const pubByKey = new Map(publications.map((p) => [payslipPeriodKey(p.year, p.month), p]));
    const availablePeriods = mergeAdminPeriodsWithPublications(
      live.availablePeriods,
      publications,
    );

    if (!live.matched && availablePeriods.length === 0) {
      return NextResponse.json(
        {
          connected: true,
          matched: false,
          isAdmin: true,
          member: live.memberInfo,
          tarazPerson: null,
          availablePeriods: [],
          selectedPeriod: null,
          payslip: null,
          publication: null,
          members: adminMembers,
        },
        { headers: noStore },
      );
    }

    let selectedPeriod = availablePeriods[0] ?? null;
    if (reqYear && reqMonth) {
      const exact = availablePeriods.find((p) => p.year === reqYear && p.month === reqMonth);
      if (exact) selectedPeriod = exact;
    }

    const selectedKey = selectedPeriod
      ? payslipPeriodKey(selectedPeriod.year, selectedPeriod.month)
      : '';
    const livePayslip = selectedKey ? (live.byPeriodKey.get(selectedKey) ?? null) : null;
    const selectedPub = selectedKey ? (pubByKey.get(selectedKey) ?? null) : null;
    const payslip = livePayslip ?? selectedPub?.publishedSnapshot?.payslip ?? null;

    return NextResponse.json(
      {
        connected: true,
        matched: true,
        isAdmin: true,
        member: live.matched
          ? live.memberInfo
          : selectedPub?.publishedSnapshot?.member ?? live.memberInfo,
        tarazPerson: live.tarazPerson ?? selectedPub?.publishedSnapshot?.tarazPerson ?? null,
        availablePeriods,
        selectedPeriod,
        payslip,
        publication: selectedPeriod
          ? await withReceiptMetadata(
              buildPayslipPublicationView(selectedPub, livePayslip),
              target.member.id,
              selectedPeriod.year,
              selectedPeriod.month,
            )
          : null,
        members: adminMembers,
      },
      { headers: noStore },
    );
  } catch (err) {
    if (err instanceof TarazApiError) return jsonError(err.status, err.message);
    console.error('[payslips] fetch failed', err);
    return jsonError(502, 'دریافت اطلاعات فیش حقوقی از تراز ناموفق بود.');
  }
}
