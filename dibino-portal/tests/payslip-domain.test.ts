import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMonthlyPayslips,
  formatCardNumber,
  formatIban,
  matchMemberToTarazPerson,
  normalizeIranPhone,
  resolveTargetMemberForPayslip,
  rialToToman,
  type TarazPayrollRecord,
  type TarazPerson,
} from '../src/payslip-domain';
import type { WorkspaceMember } from '../src/types';

function makeMember(partial: Partial<WorkspaceMember>): WorkspaceMember {
  return {
    id: partial.id ?? 'm1',
    name: partial.name ?? 'سارا محمدی',
    username: partial.username ?? 'sara',
    active: true,
    title: partial.title ?? 'طراح محصول',
    weeklyCapacityHours: 40,
    email: partial.email ?? 'sara@dibino.tech',
    phone: partial.phone ?? '09121234567',
    accessLevel: '',
    department: partial.department ?? 'محصول',
    cooperationType: 'monthly',
    employmentStatus: 'فعال',
    startDate: '',
    notes: '',
    weeklySchedule: [],
  };
}

test('rialToToman converts rials (*Minor) to integer tomans', () => {
  assert.equal(rialToToman(648_000_000), 64_800_000);
  assert.equal(rialToToman(0), 0);
  assert.equal(rialToToman(null), 0);
  assert.equal(rialToToman(125), 13);
});

test('normalizeIranPhone normalizes +98, 98, 0098, Persian digits and 9xx', () => {
  assert.equal(normalizeIranPhone('+98 912-123-4567'), '09121234567');
  assert.equal(normalizeIranPhone('۰۰۹۸۹۱۲۱۲۳۴۵۶۷'), '09121234567');
  assert.equal(normalizeIranPhone('9121234567'), '09121234567');
  assert.equal(normalizeIranPhone('0912 123 4567'), '09121234567');
});

test('matchMemberToTarazPerson prioritizes manual > phone > email', () => {
  const employees: TarazPerson[] = [
    { id: 'tp1', name: 'سارا محمدی', phone: '+989121234567', email: 'other@dibino.tech' },
    { id: 'tp2', name: 'سارا ایمیل', phone: '09120000000', email: 'SARA@dibino.tech' },
    { id: 'tp3', name: 'سارا دستی', phone: '09129999999', email: 'manual@dibino.tech' },
  ];
  const member = makeMember({ id: 'm1', phone: '09121234567', email: 'sara@dibino.tech' });

  const manual = matchMemberToTarazPerson(member, employees, { m1: 'tp3' });
  assert.equal(manual?.matchKind, 'manual');
  assert.equal(manual?.person.id, 'tp3');

  const byPhone = matchMemberToTarazPerson(member, employees, {});
  assert.equal(byPhone?.matchKind, 'phone');
  assert.equal(byPhone?.person.id, 'tp1');

  const memberEmailOnly = makeMember({ id: 'm2', phone: '', email: 'sara@dibino.tech' });
  const byEmail = matchMemberToTarazPerson(memberEmailOnly, employees, {});
  assert.equal(byEmail?.matchKind, 'email');
  assert.equal(byEmail?.person.id, 'tp2');
});

test('resolveTargetMemberForPayslip blocks non-admin from viewing another member', () => {
  const m1 = makeMember({ id: 'm1', name: 'سارا' });
  const m2 = makeMember({ id: 'm2', name: 'علی' });

  // Non-admin requesting own payslip
  const own = resolveTargetMemberForPayslip({
    isAdmin: false,
    requestedMemberId: 'm1',
    currentMember: m1,
    members: [m1, m2],
  });
  assert.equal(own.forbidden, false);
  assert.equal(own.member?.id, 'm1');

  // Non-admin requesting another member's payslip -> forbidden!
  const denied = resolveTargetMemberForPayslip({
    isAdmin: false,
    requestedMemberId: 'm2',
    currentMember: m1,
    members: [m1, m2],
  });
  assert.equal(denied.forbidden, true);
  assert.equal(denied.member, null);

  // Admin requesting another member's payslip -> allowed
  const adminView = resolveTargetMemberForPayslip({
    isAdmin: true,
    requestedMemberId: 'm2',
    currentMember: m1,
    members: [m1, m2],
  });
  assert.equal(adminView.forbidden, false);
  assert.equal(adminView.member?.id, 'm2');
});

test('buildMonthlyPayslips groups by Jalali month, excludes voided records, and converts to toman', () => {
  // 2026-11-22 is 1405-09-01 (آذر ۱۴۰۵)
  // 2026-10-25 is 1405-08-03 (آبان ۱۴۰۵)
  const records: TarazPayrollRecord[] = [
    {
      id: 'r1',
      kind: 'monthly',
      fromDate: '2026-11-22',
      toDate: '2026-12-21',
      baseAmountMinor: 400_000_000, // 40M toman
      bonusMinor: 20_000_000, // 2M toman
      bonusDescription: 'عملکرد عالی',
      totalMinor: 420_000_000,
      paidMinor: 420_000_000,
      status: 'paid',
      paidAt: '2026-12-25T10:00:00.000Z',
    },
    {
      id: 'r2',
      kind: 'hourly',
      fromDate: '2026-11-25',
      toDate: '2026-12-20',
      atraHours: 36.5,
      baseAmountMinor: 73_000_000, // 7.3M toman -> 200,000 toman/hr
      totalMinor: 73_000_000,
      paidMinor: 0,
      status: 'created',
    },
    {
      id: 'r3',
      kind: 'project',
      fromDate: '2026-12-01',
      toDate: '2026-12-21',
      coverages: [{ orderId: 'ord-1', amountMinor: 105_000_000 }],
      baseAmountMinor: 105_000_000,
      totalMinor: 105_000_000,
      paidMinor: 0,
      status: 'created',
    },
    {
      id: 'r4',
      kind: 'bonus',
      createdAt: '2026-12-10T09:00:00.000Z',
      bonusMinor: 50_000_000,
      bonusDescription: 'پاداش تحویل نسخه جدید',
      totalMinor: 50_000_000,
      paidMinor: 50_000_000,
      status: 'paid',
      paidAt: '2026-12-26T10:00:00.000Z',
    },
    // Voided record in Mehr should NOT appear in availablePeriods!
    {
      id: 'r-void',
      kind: 'monthly',
      fromDate: '2026-09-25',
      totalMinor: 300_000_000,
      paidMinor: 0,
      deletedAt: '2026-10-01T00:00:00.000Z',
    },
    // Earlier month (Aban 1405)
    {
      id: 'r-aban',
      kind: 'monthly',
      fromDate: '2026-10-25',
      toDate: '2026-11-21',
      baseAmountMinor: 400_000_000,
      totalMinor: 400_000_000,
      paidMinor: 400_000_000,
      status: 'paid',
      paidAt: '2026-11-24T10:00:00.000Z',
    },
  ];

  const { availablePeriods, byPeriodKey } = buildMonthlyPayslips(records, {
    'ord-1': { code: 'ORD-1405-042', title: 'طراحی داشبورد برندسنتر' },
  });

  // Only Azar & Aban (newest first); Mehr was voided
  assert.equal(availablePeriods.length, 2);
  assert.equal(availablePeriods[0]?.year, 1405);
  assert.equal(availablePeriods[0]?.month, 9);
  assert.equal(availablePeriods[1]?.month, 8);

  const azar = byPeriodKey.get('1405-09')!;
  assert.equal(azar.totalToman, 64_800_000);
  assert.equal(azar.paidToman, 47_000_000);
  assert.equal(azar.remainingToman, 17_800_000);
  assert.equal(azar.status, 'partially_paid');
  assert.equal(azar.recordCount, 4);
  assert.equal(azar.groups.hourly[0]?.hourlyRateToman, 200_000);
  assert.equal(azar.groups.project[0]?.coverages[0]?.orderCode, 'ORD-1405-042');
  assert.equal(azar.groups.project[0]?.coverages[0]?.orderTitle, 'طراحی داشبورد برندسنتر');

  const aban = byPeriodKey.get('1405-08')!;
  assert.equal(aban.status, 'paid');
  assert.equal(aban.remainingToman, 0);
});

test('formatCardNumber and formatIban format cleanly', () => {
  assert.equal(formatCardNumber('6219861912345678'), '6219 8619 1234 5678');
  assert.equal(
    formatIban('ir060560080180001234567801'),
    'IR 0605 6008 0180 0012 3456 7801',
  );
});
