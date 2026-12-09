/** دادهٔ نمونه برای E2E؛ تاریخ‌ها نسبت به امروز ساخته می‌شوند تا هشدارها همیشه معنی‌دار باشند. */
const DAY = 86_400_000;
const iso = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const at = (offset: number, time: string) => `${iso(offset)}T${time}`;

const action = (id: string, title: string, assigneeId: string, created: number, deadline: number | null, status = 'open', origin = 'جلسهٔ هفتگی') => ({
  id, title, origin, assigneeId, createdAt: iso(created), deadline: deadline === null ? '' : iso(deadline), completedAt: status === 'done' ? iso(-1) : '', status, description: '',
});

export const SECRET_PROJECT = 'اپلیکیشن باشگاه مشتریان';
export const SECRET_NOTE = 'یادداشت محرمانهٔ رضا';

export function buildFixture() {
  return {
    revision: 1,
    updatedAt: new Date().toISOString(),
    customers: [
      { id: 'c-naranj', name: 'فروشگاه نارنج', status: 'active', representative: 'خانم احمدی' },
      { id: 'c-ava', name: 'گروه آوا', status: 'active' },
      { id: 'c-kian', name: 'کلینیک کیان', status: 'active' },
    ],
    members: [
      { id: 'm-sara', name: 'سارا محمدی', username: 'sara', active: true, title: 'برنامه‌نویس', weeklyCapacityHours: 20, email: 'sara@example.com' },
      { id: 'm-reza', name: 'رضا کریمی', username: 'reza', active: true, title: 'مدیر فنی', weeklyCapacityHours: 40 },
    ],
    pulses: [
      { id: 'pu1', weekStart: iso(-14), projectId: 'p-naranj', health: 'green', note: 'طبق برنامه', author: 'm-sara' },
      { id: 'pu2', weekStart: iso(0), projectId: 'p-naranj', health: 'yellow', note: 'درگاه پرداخت عقب افتاده', author: 'm-sara' },
    ],
    labels: [
      { name: 'فوری', color: 'red' },
      { name: 'فروشگاهی', color: 'blue' },
    ],
    projects: [
      {
        id: 'p-naranj', code: 'DB-1405-0001', name: 'فروشگاه آنلاین نارنج', customerId: 'c-naranj', client: 'فروشگاه نارنج',
        team: 'برنامه‌نویسی', department: 'برنامه‌نویسی', owner: 'm-sara', technicalManager: 'm-reza', stage: 'in-progress', manualHealth: 'yellow',
        registeredAt: iso(-60), finalDeadline: iso(45), labels: ['فوری', 'فروشگاهی'], order: 0,
        ratings: { urgency: 5, value: 5, risk: 4, dependency: 3 },
        keyDocuments: { prdUrl: 'https://docs.example.com/prd', prdStatus: 'approved', agreementUrl: '', agreementStatus: 'signed', driveFolderUrl: 'https://drive.google.com/drive/folders/naranj' },
        phases: [{ id: 'ph1', title: 'طراحی', status: 'completed', order: 0 }, { id: 'ph2', title: 'پیاده‌سازی', status: 'active', order: 1 }],
        milestoneDetails: [
          { id: 'ms1', title: 'تحویل طراحی', customerDeadline: iso(-20), status: 'delivered', order: 0 },
          { id: 'ms2', title: 'سبد خرید و پرداخت', customerDeadline: iso(-3), developerDeadline: iso(-5), status: 'in-progress', order: 1 },
          { id: 'ms3', title: 'پنل مدیریت', customerDeadline: iso(10), developerDeadline: iso(8), status: 'planned', order: 2 },
        ],
        actions: [
          action('a1', 'اتصال درگاه پرداخت', 'm-sara', -6, -2),
          action('a2', 'بازبینی طراحی صفحهٔ محصول', 'm-reza', -4, 3, 'in-progress'),
          action('a3', 'تهیهٔ دادهٔ نمونه', '', -1, null),
          action('a4', 'جلسه با تیم محتوا', 'm-sara', -9, -7, 'done'),
        ],
        meetings: [
          { id: 'mt1', title: 'بازبینی اسپرینت', startsAt: at(-1, '10:00'), status: 'scheduled', attendees: ['سارا', 'رضا'] },
          { id: 'mt2', title: 'دمو برای مشتری', startsAt: at(2, '15:30'), status: 'scheduled', onlineUrl: 'https://meet.google.com/abc-defg-hij' },
          { id: 'mt3', title: 'کیک‌آف', startsAt: at(-50, '11:00'), status: 'held', outcome: 'دامنهٔ فاز یک تأیید شد', minutesUrl: '' },
        ],
        assets: [{ id: 'as1', title: 'فیگما', url: 'https://figma.com/file/naranj', kind: 'design' }],
        history: [{ id: 'h1', at: new Date(Date.now() - 2 * DAY).toISOString(), title: 'مایلستون «تحویل طراحی» تحویل شد', actor: 'سارا محمدی', source: 'system' }],
      },
      {
        id: 'p-ava', code: 'CTR-1405-0002', name: 'پشتیبانی وب‌سایت آوا', customerId: 'c-ava', client: 'گروه آوا',
        team: 'سایت', department: 'سایت', owner: 'm-reza', technicalManager: '', stage: 'support', order: 1,
        registeredAt: iso(-120), finalDeadline: iso(90), notes: SECRET_NOTE, desc: SECRET_NOTE,
        ratings: { urgency: 3, value: 3, risk: 2, dependency: 2 },
        keyDocuments: { prdStatus: 'approved', agreementStatus: 'sent', agreementUrl: 'contract.pdf' },
        actions: [
          action('b1', 'به‌روزرسانی افزونه‌ها', 'm-sara', -2, 5),
          action('b2', 'گزارش ماهانهٔ ترافیک', 'm-reza', -3, -1),
        ],
        meetings: [{ id: 'mt4', title: 'جلسهٔ ماهانهٔ آوا', startsAt: at(-3, '09:00'), status: 'held', outcome: '', minutesUrl: '' }],
      },
      {
        id: 'p-club', code: 'DB-1405-0003', name: SECRET_PROJECT, customerId: 'c-naranj', client: 'فروشگاه نارنج',
        team: 'برنامه‌نویسی', department: 'برنامه‌نویسی', owner: 'm-reza', technicalManager: 'm-reza', stage: 'prd', order: 2,
        registeredAt: iso(-10), finalDeadline: iso(120), notes: SECRET_NOTE,
        ratings: { urgency: 4, value: 5, risk: 3, dependency: 2 },
        keyDocuments: { prdStatus: 'drafting', agreementStatus: 'none' },
        actions: [action('c1', 'نوشتن PRD', 'm-reza', -5, 4)],
      },
      {
        id: 'p-kian', code: 'PRJ-1405-0004', name: 'سئو وب‌سایت کلینیک کیان', customerId: 'c-kian', client: 'کلینیک کیان',
        team: 'سئو', department: 'سئو', owner: 'm-reza', technicalManager: 'm-sara', stage: '', orderStatus: 'در انتظار تسویه', order: 3,
        registeredAt: iso(-30), finalDeadline: iso(30),
        ratings: { urgency: 2, value: 4, risk: 2, dependency: 1 },
        keyDocuments: { prdStatus: 'awaiting-approval', agreementStatus: 'signed' },
        milestoneDetails: [{ id: 'ms4', title: 'ممیزی فنی', customerDeadline: iso(6), status: 'in-progress', order: 0 }],
        actions: [action('d1', 'رفع خطاهای ایندکس', 'm-sara', -1, 6)],
      },
      {
        id: 'p-legacy', code: 'PRJ-1404-0007', name: 'بازطراحی داخلی', client: '', team: 'داخلی', department: 'داخلی',
        owner: 'رضا کریمی', stage: 'paused', order: 4, registeredAt: iso(-200),
      },
    ],
  };
}

export const USERS = [
  { username: 'kamyar', password: 'e2e-admin-pass', displayName: 'کامیار', role: 'admin', roleLabel: 'مدیر سامانه' },
  { username: 'sara', password: 'e2e-sara-pass', displayName: 'سارا محمدی', role: 'editor', roleLabel: 'برنامه‌نویس', memberId: 'm-sara' },
];
