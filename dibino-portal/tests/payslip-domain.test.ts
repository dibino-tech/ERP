import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEmployeePublishedPeriods,
  buildPayslipPublicationView,
  canShowPayslipReceiptDownload,
  havePayslipNumbersChanged,
  MAX_ADMIN_NOTE_LENGTH,
  MAX_PAYSLIP_RECEIPT_BYTES,
  mergeAdminPeriodsWithPublications,
  resolvePayslipReceiptAccess,
  sanitizeAdminNote,
  validatePayslipReceiptUpload,
  type MonthlyPayslip,
  type PayslipPublicationRecord,
} from '../src/payslip-domain';
import {
  buildPayslipPublishedEvent,
  defaultNotificationPreferences,
  NOTIFICATION_CATEGORIES,
  normalizeNotificationPreferences,
} from '../src/notifications';
import {
  buildMonthlyPayslips,
  formatHoursPersian,
  roundHours,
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
    roleId: 'role-designer',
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


function makeSampleMonthlyPayslip(overrides: Partial<MonthlyPayslip> = {}): MonthlyPayslip {
  return {
    year: 1405,
    month: 9,
    monthName: 'آذر',
    periodRange: '۱ تا ۳۰ آذر ۱۴۰۵',
    totalToman: 50_000_000,
    paidToman: 50_000_000,
    remainingToman: 0,
    status: 'paid',
    lastPaidAt: '2026-12-20T10:00:00.000Z',
    lastPaidAtJalali: '۲۹ آذر ۱۴۰۵',
    recordCount: 1,
    groups: { monthly: [], hourly: [], bonus: [], project: [] },
    summary: { monthlyToman: 50_000_000, hourlyToman: 0, bonusToman: 0, projectToman: 0 },
    ...overrides,
  };
}

function makePubRecord(overrides: Partial<PayslipPublicationRecord> = {}): PayslipPublicationRecord {
  const payslip = makeSampleMonthlyPayslip({
    year: overrides.year ?? 1405,
    month: overrides.month ?? 9,
  });
  return {
    workspaceId: 'default',
    memberId: 'mem-negar',
    year: 1405,
    month: 9,
    status: 'published',
    adminNote: 'بابت عملکرد عالی این ماه پاداش اضافه شد.',
    publishedAt: '2026-12-22T09:00:00.000Z',
    publishedBy: 'کامیار',
    publishedSnapshot: {
      payslip,
      member: {
        id: 'mem-negar',
        name: 'نگار کاظم‌پور',
        title: 'طراح محصول',
        department: 'طراحی',
        cooperationType: 'monthly',
      },
      tarazPerson: {
        id: 'tp-negar',
        name: 'نگار کاظم‌پور',
        cooperationType: 'monthly',
        bankAccount: null,
      },
    },
    notifiedAt: null,
    updatedAt: '2026-12-22T09:00:00.000Z',
    updatedBy: 'کامیار',
    ...overrides,
  };
}

test('buildEmployeePublishedPeriods returns ONLY published payslips sorted newest first', () => {
  const pubs: PayslipPublicationRecord[] = [
    makePubRecord({ year: 1405, month: 8, status: 'published' }),
    makePubRecord({ year: 1405, month: 9, status: 'draft', publishedSnapshot: null }),
    makePubRecord({ year: 1405, month: 10, status: 'published' }),
  ];

  const periods = buildEmployeePublishedPeriods(pubs);
  assert.equal(periods.length, 2);
  assert.equal(periods[0]?.year, 1405);
  assert.equal(periods[0]?.month, 10);
  assert.equal(periods[0]?.publicationStatus, 'published');
  assert.equal(periods[1]?.month, 8);
});

test('unpublishing a payslip hides it from employee periods while preserving adminNote', () => {
  const published = makePubRecord({
    year: 1405,
    month: 9,
    status: 'published',
    adminNote: 'توضیح مهم مدیر برای آذر',
  });
  assert.equal(buildEmployeePublishedPeriods([published]).length, 1);

  const unpublished: PayslipPublicationRecord = {
    ...published,
    status: 'draft',
  };
  assert.equal(buildEmployeePublishedPeriods([unpublished]).length, 0);
  const view = buildPayslipPublicationView(unpublished);
  assert.equal(view.status, 'draft');
  assert.equal(view.adminNote, 'توضیح مهم مدیر برای آذر');
});

test('mergeAdminPeriodsWithPublications annotates unpublished, draft, and published periods', () => {
  const tarazPeriods = [
    { year: 1405, month: 9, monthName: 'آذر' },
    { year: 1405, month: 8, monthName: 'آبان' },
    { year: 1405, month: 7, monthName: 'مهر' },
  ];
  const pubs: PayslipPublicationRecord[] = [
    makePubRecord({ year: 1405, month: 8, status: 'published' }),
    makePubRecord({ year: 1405, month: 9, status: 'draft', publishedSnapshot: null }),
  ];

  const merged = mergeAdminPeriodsWithPublications(tarazPeriods, pubs);
  assert.equal(merged.length, 3);
  assert.equal(merged[0]?.month, 9);
  assert.equal(merged[0]?.publicationStatus, 'draft');
  assert.equal(merged[1]?.month, 8);
  assert.equal(merged[1]?.publicationStatus, 'published');
  assert.equal(merged[2]?.month, 7);
  assert.equal(merged[2]?.publicationStatus, 'unpublished');
});

test('havePayslipNumbersChanged detects Taraz changes after publication', () => {
  const published = makeSampleMonthlyPayslip({ totalToman: 50_000_000 });
  const unchanged = makeSampleMonthlyPayslip({ totalToman: 50_000_000 });
  const changed = makeSampleMonthlyPayslip({ totalToman: 55_000_000 });

  assert.equal(havePayslipNumbersChanged(published, unchanged), false);
  assert.equal(havePayslipNumbersChanged(published, changed), true);

  const pubRec = makePubRecord({ status: 'published' });
  assert.equal(buildPayslipPublicationView(pubRec, changed).hasTarazChanges, true);
  assert.equal(buildPayslipPublicationView(pubRec, unchanged).hasTarazChanges, false);
});

test('sanitizeAdminNote trims, normalizes newlines, and enforces max length', () => {
  assert.equal(sanitizeAdminNote('  سلام\r\nدنیا  '), 'سلام\nدنیا');
  assert.equal(sanitizeAdminNote(null), '');
  assert.equal(sanitizeAdminNote('الف'.repeat(MAX_ADMIN_NOTE_LENGTH + 50)).length, MAX_ADMIN_NOTE_LENGTH);
});

test('payslips notification category is enabled by default and buildPayslipPublishedEvent targets member', () => {
  assert.ok(NOTIFICATION_CATEGORIES.includes('payslips'));
  const defaults = defaultNotificationPreferences();
  assert.equal(defaults.payslips, true);
  // Existing users without payslips key in DB still get true by default
  const normalized = normalizeNotificationPreferences({ actions: false });
  assert.equal(normalized.actions, false);
  assert.equal(normalized.payslips, true);

  const event = buildPayslipPublishedEvent({
    memberId: 'mem-negar',
    year: 1405,
    month: 9,
    monthName: 'آذر',
  });
  assert.equal(event.category, 'payslips');
  assert.deepEqual(event.recipients, ['mem-negar']);
  assert.equal(event.payload.url, '/payslips?year=1405&month=9');
  assert.ok(event.payload.title.includes('آذر'));
  assert.ok(event.payload.title.includes('۱۴۰۵'));
});

test('roundHours and formatHoursPersian cap at 2 decimals without trailing zeros', () => {
  assert.equal(roundHours(87.61666666666666), 87.62);
  assert.equal(formatHoursPersian(87.61666666666666), '۸۷٫۶۲');
  assert.equal(formatHoursPersian(42.5), '۴۲٫۵');
  assert.equal(formatHoursPersian(40), '۴۰');
});

test('buildMonthlyPayslips extracts fixedDecreeItems and rounds hourly hours', () => {
  const { byPeriodKey } = buildMonthlyPayslips([
    {
      _id: 'p1',
      kind: 'project',
      fromDate: '2026-10-23',
      toDate: '2026-11-21',
      baseAmountMinor: 200_000_000,
      bonusMinor: 0,
      fixedAmountMinor: 50_000_000,
      fixedDecreeItems: [
        {
          decreeId: 'd1',
          title: 'حقوق ثابت پشتیبانی',
          kind: 'recurring',
          scheduledAmountMinor: 80_000_000,
          appliedAmountMinor: 50_000_000,
          overrideNote: 'کسر بابت مرخصی',
        },
      ],
      totalMinor: 250_000_000,
      paidMinor: 250_000_000,
      status: 'paid',
      coverages: [{ orderId: 'o1', amountMinor: 200_000_000 }],
    },
    {
      _id: 'h1',
      kind: 'hourly',
      fromDate: '2026-10-23',
      toDate: '2026-11-21',
      atraHours: 87.61666666666666,
      baseAmountMinor: 100_000_000,
      totalMinor: 100_000_000,
      paidMinor: 0,
      status: 'created',
    },
  ]);
  const slip = byPeriodKey.get('1405-08')!;
  assert.ok(slip);
  assert.equal(slip.groups.hourly[0].atraHours, 87.62);
  assert.equal(slip.groups.fixedDecrees?.length, 1);
  assert.equal(slip.groups.fixedDecrees?.[0].title, 'حقوق ثابت پشتیبانی');
  assert.equal(slip.groups.fixedDecrees?.[0].appliedToman, 5_000_000);
  assert.equal(slip.groups.fixedDecrees?.[0].overrideNote, 'کسر بابت مرخصی');
  assert.equal(slip.summary.fixedDecreesToman, 5_000_000);
  assert.equal(slip.summary.projectToman, 20_000_000);
  assert.equal(slip.totalToman, 35_000_000);
});

test('legacy payslip publications without receipt metadata stay compatible', () => {
  const legacy = makePubRecord();
  delete (legacy as { hasReceipt?: boolean }).hasReceipt;
  delete (legacy as { receiptFileName?: string | null }).receiptFileName;
  delete (legacy as { receiptContentType?: string | null }).receiptContentType;

  const view = buildPayslipPublicationView(legacy);
  assert.equal(view.hasReceipt, false);
  assert.equal(view.receiptFileName, null);
  assert.equal(view.receiptContentType, null);
  assert.equal(buildPayslipPublicationView(null).hasReceipt, false);

  const withReceipt = buildPayslipPublicationView(
    makePubRecord({
      hasReceipt: true,
      receiptFileName: 'receipt-azar.pdf',
      receiptContentType: 'application/pdf',
    }),
  );
  assert.equal(withReceipt.hasReceipt, true);
  assert.equal(withReceipt.receiptFileName, 'receipt-azar.pdf');
  assert.equal(withReceipt.receiptContentType, 'application/pdf');
});

test('validatePayslipReceiptUpload accepts jpeg/png/webp/pdf and rejects bad type or size', () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const webp = Uint8Array.from([
    0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
  const pdf = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
  const txt = Uint8Array.from([0x48, 0x65, 0x6c, 0x6c, 0x6f]);

  assert.equal(validatePayslipReceiptUpload({ bytes: jpeg, fileName: 'a.jpg' }).ok, true);
  assert.equal(validatePayslipReceiptUpload({ bytes: png, fileName: 'a.png' }).ok, true);
  assert.equal(validatePayslipReceiptUpload({ bytes: webp, fileName: 'a.webp' }).ok, true);
  const pdfOk = validatePayslipReceiptUpload({ bytes: pdf, fileName: 'رسید' });
  assert.equal(pdfOk.ok, true);
  if (pdfOk.ok) assert.equal(pdfOk.fileName, 'رسید.pdf');

  assert.equal(validatePayslipReceiptUpload({ bytes: txt, fileName: 'a.txt' }).ok, false);
  assert.equal(
    validatePayslipReceiptUpload({
      bytes: jpeg,
      fileName: 'a.jpg',
      declaredType: 'application/pdf',
    }).ok,
    false,
  );

  const huge = new Uint8Array(MAX_PAYSLIP_RECEIPT_BYTES + 1);
  huge[0] = 0xff;
  huge[1] = 0xd8;
  huge[2] = 0xff;
  assert.equal(validatePayslipReceiptUpload({ bytes: huge, fileName: 'big.jpg' }).ok, false);
});

test('payslip receipt access: admin sees member receipt; employee only own published receipt', () => {
  const ownPublished = resolvePayslipReceiptAccess({
    isAdmin: false,
    targetForbidden: false,
    targetMemberId: 'm1',
    currentMemberId: 'm1',
    publicationStatus: 'published',
    hasReceipt: true,
  });
  assert.equal(ownPublished.ok, true);

  const otherMember = resolvePayslipReceiptAccess({
    isAdmin: false,
    targetForbidden: true,
    targetMemberId: null,
    currentMemberId: 'm1',
    publicationStatus: 'published',
    hasReceipt: true,
  });
  assert.equal(otherMember.ok, false);
  if (!otherMember.ok) assert.equal(otherMember.status, 403);

  const unpublished = resolvePayslipReceiptAccess({
    isAdmin: false,
    targetForbidden: false,
    targetMemberId: 'm1',
    currentMemberId: 'm1',
    publicationStatus: 'draft',
    hasReceipt: true,
  });
  assert.equal(unpublished.ok, false);
  if (!unpublished.ok) assert.equal(unpublished.status, 404);

  const missing = resolvePayslipReceiptAccess({
    isAdmin: false,
    targetForbidden: false,
    targetMemberId: 'm1',
    currentMemberId: 'm1',
    publicationStatus: 'published',
    hasReceipt: false,
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 404);

  const adminDraft = resolvePayslipReceiptAccess({
    isAdmin: true,
    targetForbidden: false,
    targetMemberId: 'm2',
    currentMemberId: 'm1',
    publicationStatus: 'draft',
    hasReceipt: true,
  });
  assert.equal(adminDraft.ok, true);

  assert.equal(
    canShowPayslipReceiptDownload({ isAdmin: true, hasReceipt: true, publicationStatus: 'draft' }),
    true,
  );
  assert.equal(
    canShowPayslipReceiptDownload({
      isAdmin: false,
      hasReceipt: true,
      publicationStatus: 'published',
    }),
    true,
  );
  assert.equal(
    canShowPayslipReceiptDownload({ isAdmin: false, hasReceipt: true, publicationStatus: 'draft' }),
    false,
  );
});

test('payslip view renders one unified «اقلام حقوق و مزایا» box instead of separate earning cards', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const src = fs.readFileSync(path.join(process.cwd(), 'src/ui/payslips/payslip-view.tsx'), 'utf8');
  assert.equal((src.match(/data-testid="payslip-unified-items-card"/g) || []).length, 1);
  assert.ok(src.includes('اقلام حقوق و مزایا'));
  assert.ok(src.includes('ریز اقلام محاسبه‌شده در این دوره'));
  assert.ok(src.includes('جمع کل اقلام حقوق'));
  assert.ok(src.includes('ساعت کارکرد ثبت شده'));
  assert.equal((src.match(/پاداش جداگانه/g) || []).length, 1); // only the sidebar «خلاصه ماه» row
  assert.ok(!src.includes('جمع سهم پروژه‌ها'));
  assert.ok(!src.includes('جمع احکام ثابت'));
  assert.ok(!/آترا|اترا/.test(src));
  const order = ['{/* کارکرد ساعتی */}', '{/* سهم پروژه‌ها */}', '{/* احکام ثابت */}', '{/* حقوق پایه ماهانه */}', '{/* پاداش */}'].map((m) => src.indexOf(m));
  assert.ok(order.every((i) => i > 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(src.includes('data-testid="payslip-manager-note-card"'));
  assert.ok(src.includes('data-testid="payslip-receipt-input"'));
  assert.ok(src.includes('data-testid="payslip-receipt-download-btn"'));
  assert.ok(src.includes('data-testid="payslip-print-receipt"'));
  assert.ok(src.includes('دانلود رسید'));
  const css = fs.readFileSync(path.join(process.cwd(), 'app/globals.css'), 'utf8');
  assert.ok(css.includes('color-scheme: light !important'));
  assert.ok(css.includes('page-break-before: always'));
  assert.ok(css.includes('.payslip-print-receipt'));
});
