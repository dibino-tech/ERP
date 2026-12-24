import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, SessionStoreError } from '../../../lib/auth';
import { jsonError } from '../../../lib/http';
import { getWorkspaceRepository } from '../../../lib/storage';
import {
  fetchTarazEmployees,
  fetchTarazOrdersLookup,
  fetchTarazPayrollRecords,
  getTarazIntegration,
  TarazApiError,
} from '../../../lib/taraz-client';
import { effectiveUser, resolveMember } from '../../../src/access';
import {
  buildMonthlyPayslips,
  getTarazPersonId,
  matchMemberToTarazPerson,
  resolveTargetMemberForPayslip,
} from '../../../src/payslip-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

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
  const eff = effectiveUser(sessionUser, workspace.members);
  const isAdmin = eff.role === 'admin';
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

  const adminMembers = isAdmin
    ? workspace.members
        .filter((m) => m.active)
        .map((m) => ({
          id: m.id,
          name: m.name,
          title: m.title,
          department: m.department,
        }))
    : undefined;

  const doc = await getTarazIntegration();
  if (!doc?.accessTokenEnc || !doc?.tarazUrl) {
    return NextResponse.json(
      {
        connected: false,
        matched: false,
        isAdmin,
        member: target.member
          ? {
              id: target.member.id,
              name: target.member.name,
              title: target.member.title,
              department: target.member.department,
              cooperationType: target.member.cooperationType,
            }
          : null,
        tarazPerson: null,
        availablePeriods: [],
        selectedPeriod: null,
        payslip: null,
        ...(adminMembers ? { members: adminMembers } : {}),
      },
      { headers: noStore },
    );
  }

  if (!target.member) {
    return NextResponse.json(
      {
        connected: true,
        matched: false,
        isAdmin,
        member: null,
        tarazPerson: null,
        availablePeriods: [],
        selectedPeriod: null,
        payslip: null,
        ...(adminMembers ? { members: adminMembers } : {}),
      },
      { headers: noStore },
    );
  }

  try {
    const employees = await fetchTarazEmployees(doc);
    const match = matchMemberToTarazPerson(
      target.member,
      employees,
      doc.memberMappings ?? {},
    );

    if (!match) {
      return NextResponse.json(
        {
          connected: true,
          matched: false,
          isAdmin,
          member: {
            id: target.member.id,
            name: target.member.name,
            title: target.member.title,
            department: target.member.department,
            cooperationType: target.member.cooperationType,
          },
          tarazPerson: null,
          availablePeriods: [],
          selectedPeriod: null,
          payslip: null,
          ...(adminMembers ? { members: adminMembers } : {}),
        },
        { headers: noStore },
      );
    }

    const personId = getTarazPersonId(match.person);
    const records = await fetchTarazPayrollRecords(doc, personId);

    const orderIds: string[] = [];
    for (const rec of records) {
      if (rec.kind === 'project' && Array.isArray(rec.coverages)) {
        for (const cov of rec.coverages) {
          if (cov.orderId) orderIds.push(String(cov.orderId));
        }
      }
    }
    const orderLookup = await fetchTarazOrdersLookup(doc, orderIds);
    const { availablePeriods, byPeriodKey } = buildMonthlyPayslips(records, orderLookup);

    const reqYear = Number(sp.get('year') || '');
    const reqMonth = Number(sp.get('month') || '');
    let selectedPeriod = availablePeriods[0] ?? null;
    if (reqYear && reqMonth) {
      const exact = availablePeriods.find((p) => p.year === reqYear && p.month === reqMonth);
      if (exact) selectedPeriod = exact;
    }

    const selectedKey = selectedPeriod
      ? `${selectedPeriod.year}-${String(selectedPeriod.month).padStart(2, '0')}`
      : '';
    const payslip = selectedKey ? (byPeriodKey.get(selectedKey) ?? null) : null;

    const firstBank = (match.person.bankAccounts ?? []).find(
      (b) => b && (b.bankName || b.cardNumber || b.iban),
    );

    return NextResponse.json(
      {
        connected: true,
        matched: true,
        isAdmin,
        member: {
          id: target.member.id,
          name: target.member.name,
          title: target.member.title,
          department: target.member.department,
          cooperationType:
            match.person.employee?.cooperationType || target.member.cooperationType || '',
        },
        tarazPerson: {
          id: personId,
          name: match.person.name,
          cooperationType: match.person.employee?.cooperationType ?? '',
          bankAccount: firstBank
            ? {
                bankName: firstBank.bankName ?? '',
                cardNumber: firstBank.cardNumber ?? '',
                iban: firstBank.iban ?? '',
              }
            : null,
        },
        availablePeriods,
        selectedPeriod,
        payslip,
        ...(adminMembers ? { members: adminMembers } : {}),
      },
      { headers: noStore },
    );
  } catch (err) {
    if (err instanceof TarazApiError) return jsonError(err.status, err.message);
    console.error('[payslips] fetch failed', err);
    return jsonError(502, 'دریافت اطلاعات فیش حقوقی از تراز ناموفق بود.');
  }
}
