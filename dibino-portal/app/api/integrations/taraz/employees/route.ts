import { NextRequest, NextResponse } from 'next/server';
import { jsonError } from '../../../../../lib/http';
import {
  fetchTarazEmployees,
  getTarazIntegration,
  registerLoopCallbackWithTaraz,
  requireAdminApi,
  TarazApiError,
} from '../../../../../lib/taraz-client';
import {
  getTarazPersonId,
  matchMemberToTarazPerson,
} from '../../../../../src/payslip-domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return jsonError(auth.status, auth.message);

  const doc = await getTarazIntegration();
  if (!doc?.accessTokenEnc || !doc?.tarazUrl) {
    return jsonError(400, 'اتصال تراز هنوز برقرار نشده است.');
  }

  try {
    const [employees] = await Promise.all([
      fetchTarazEmployees(doc),
      registerLoopCallbackWithTaraz(request, doc),
    ]);
    const mappings = doc.memberMappings ?? {};

    const members = auth.workspace.members
      .filter((m) => m.active)
      .map((m) => {
        const matched = matchMemberToTarazPerson(m, employees, mappings);
        const autoMatch = matchMemberToTarazPerson(m, employees, {});
        return {
          id: m.id,
          name: m.name,
          title: m.title,
          email: m.email,
          phone: m.phone,
          manualTarazPersonId: mappings[m.id] || '',
          matchedTarazPersonId: matched ? getTarazPersonId(matched.person) : '',
          matchedTarazPersonName: matched ? matched.person.name : '',
          matchKind: matched?.matchKind ?? null,
          autoMatchTarazPersonName: autoMatch ? autoMatch.person.name : '',
          autoMatchKind: autoMatch?.matchKind ?? null,
        };
      });

    return NextResponse.json(
      {
        employees: employees.map((e) => ({
          id: getTarazPersonId(e),
          name: e.name,
          email: e.email ?? '',
          phone: e.phone || e.mobile || '',
          cooperationType: e.employee?.cooperationType ?? '',
        })),
        members,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    if (err instanceof TarazApiError) return jsonError(err.status, err.message);
    return jsonError(502, 'دریافت لیست پرسنل از تراز ناموفق بود.');
  }
}
