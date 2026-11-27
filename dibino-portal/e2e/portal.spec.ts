import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { SECRET_NOTE, SECRET_PROJECT, USERS } from './fixture';

const SHOTS = process.env.E2E_SHOTS_DIR;
const ICON_CHARS = /[\u2600-\u27BF\u2B00-\u2BFF\u{1F300}-\u{1FAFF}\uFF0B\u2318\u203A\u2039\u2715\u2713\u2714\u25A0-\u25FF]/u;

async function login(page: Page, username: string) {
  const user = USERS.find((u) => u.username === username);
  if (!user) throw new Error(username);
  await page.goto('/login');
  await page.getByLabel('نام کاربری').fill(user.username);
  await page.getByLabel('رمز عبور').fill(user.password);
  await page.getByRole('button', { name: 'ورود' }).click();
  await page.waitForURL('**/dashboard');
  await expect(page.getByTestId('dashboard-kpis')).toBeVisible();
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((t) => {
    localStorage.setItem('portal-theme', t);
    document.documentElement.dataset.theme = t;
  }, theme);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });
}

test('login validates inline and redirects unauthenticated users', async ({ page }) => {
  await page.goto('/projects');
  await page.waitForURL(/\/login\?next=%2Fprojects/);
  await page.getByRole('button', { name: 'ورود' }).click();
  await expect(page.getByText('نام کاربری را وارد کنید.')).toBeVisible();
});

test('admin (no memberId) sees the whole team dashboard', async ({ page }) => {
  await login(page, 'kamyar');
  await expect(page.getByTestId('floating-topbar')).toBeVisible();
  await expect(page.getByTestId('dashboard-project-row')).toHaveCount(5);
  await expect(page.getByTestId('dashboard-projects')).toContainText(SECRET_PROJECT);
  // ترتیب بر اساس امتیاز اولویت
  await expect(page.getByTestId('dashboard-project-row').first()).toContainText('فروشگاه آنلاین نارنج');
  await expect(page.getByTestId('kpi-overdueActions')).toContainText('۲');
  await expect(page.getByTestId('alert-awaiting-meetings')).toContainText('بازبینی اسپرینت');
  await expect(page.getByTestId('alert-held-no-outcome')).toContainText('جلسهٔ ماهانهٔ آوا');
  await expect(page.getByTestId('alert-no-prd')).toContainText(SECRET_PROJECT);
  // نمای «کارهای من» برای مدیر
  await page.getByRole('tab', { name: 'کارهای من' }).click();
  await expect(page.getByTestId('kpi-openActions')).toContainText('۰');
  await page.getByRole('tab', { name: 'همهٔ تیم' }).click();

  // فیلتر نوع پروژه از پیشوند کد
  await page.getByRole('combobox', { name: 'نوع پروژه' }).click();
  await page.getByRole('option', { name: /پشتیبانی/ }).click();
  await expect(page.getByTestId('dashboard-project-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'حذف فیلترها' }).click();
  await expect(page.getByTestId('dashboard-project-row')).toHaveCount(5);

  // ناوبری واقعی: URL عوض می‌شود و Back کار می‌کند
  await page.getByRole('link', { name: 'لیست پروژه‌ها' }).first().click();
  await page.waitForURL('**/projects');
  await expect(page.getByTestId('project-card')).toHaveCount(5);
  await page.getByRole('link', { name: 'فروشگاه آنلاین نارنج' }).click();
  await page.waitForURL('**/projects/p-naranj');
  await page.goBack();
  await page.waitForURL('**/projects');
  await page.goto('/projects/p-naranj?tab=milestones');
  await expect(page.getByRole('tab', { name: 'مایلستون‌ها' })).toHaveAttribute('aria-selected', 'true');

  // هیچ نویسهٔ آیکونی/ایموجی در متن صفحه‌ها نیست
  for (const url of ['/dashboard', '/projects', '/projects/p-naranj', '/timeline', '/milestones', '/customers', '/members', '/reports', '/settings']) {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    const text = await page.locator('body').innerText();
    expect(text, url).not.toMatch(ICON_CHARS);
  }
});

test('round 1: health source, order status, empty stage, agreement text, capacity and pulse', async ({ page }) => {
  await login(page, 'kamyar');
  // سلامت دستی نارنج (زرد) و محاسبه‌شدهٔ بقیه
  const naranj = page.getByTestId('dashboard-project-row').filter({ hasText: 'فروشگاه آنلاین نارنج' });
  await expect(naranj.getByTestId('health-badge')).toHaveAttribute('data-source', 'manual');
  await expect(naranj.getByTestId('health-badge')).toContainText('در خطر');
  const kian = page.getByTestId('dashboard-project-row').filter({ hasText: 'کلینیک کیان' });
  await expect(kian.getByTestId('health-badge')).toHaveAttribute('data-source', 'computed');
  await expect(kian).toContainText('نامشخص');
  await expect(kian).toContainText('در انتظار تسویه');
  await expect(page.getByTestId('capacity-row')).toHaveCount(2);
  await expect(page.getByTestId('dashboard-capacity')).toContainText('۲۰ ساعت/هفته');
  await expect(page.getByTestId('dashboard-pulses')).toContainText('درگاه پرداخت عقب افتاده');

  await page.goto('/projects/p-ava');
  await expect(page.getByTestId('agreement-text')).toContainText('contract.pdf');
  await expect(page.getByTestId('agreement-link')).toHaveCount(0);
  await page.goto('/projects/p-kian');
  await expect(page.getByTestId('project-health')).toContainText('خودکار');
  await expect(page.getByText('سفارش: در انتظار تسویه')).toBeVisible();

  // ثبت پالس با ردیف خالی آخر جدول
  const note = page.getByRole('textbox', { name: 'یادداشت کوتاه ردیف ۱', exact: true });
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/workspace') && r.request().method() === 'PUT' && r.ok());
  await note.fill('ممیزی شروع شد');
  await saved;
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'یادداشت کوتاه ردیف ۱', exact: true })).toHaveValue('ممیزی شروع شد');
});

test('members and reports pages: navigation, admin editing, per-entity API', async ({ page }) => {
  await login(page, 'kamyar');
  await page.getByRole('link', { name: 'اعضا' }).first().click();
  await page.waitForURL('**/members');
  await expect(page.getByTestId('members-table')).toContainText('شناسه');
  await expect(page.getByRole('textbox', { name: 'ظرفیت (ساعت/هفته) ردیف ۱', exact: true })).toHaveValue('20');
  await page.getByRole('link', { name: 'گزارش‌ها' }).first().click();
  await page.waitForURL('**/reports');
  await expect(page.getByTestId('report-by-member')).toContainText('سارا محمدی');
  await expect(page.getByTestId('report-overdue')).toContainText('اتصال درگاه پرداخت');
  await expect(page.getByTestId('report-by-stage')).toContainText('نامشخص');
  await expect(page.getByTestId('report-by-health')).toBeVisible();
  await expect(page.getByTestId('report-by-department')).toContainText('سئو');
  await expect(page.getByTestId('report-history')).toContainText('تحویل طراحی');

  const api = page.request;
  const origin = new URL(page.url()).origin;
  const created = await api.post('/api/pulses', { data: { projectId: 'p-club', health: 'red', note: 'e2e' }, headers: { origin } });
  expect(created.status()).toBe(201);
  const id = (await created.json()).item.id as string;
  expect((await api.delete(`/api/pulses/${id}`, { headers: { origin } })).status()).toBe(200);
  expect((await api.get(`/api/pulses/${id}`)).status()).toBe(404);
});

test('Excel-like table: typing in the trailing row adds and saves an action', async ({ page }) => {
  await login(page, 'kamyar');
  await page.goto('/projects/p-kian?tab=actions');
  const draft = page.getByRole('textbox', { name: 'اقدام ردیف ۲', exact: true });
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/workspace') && r.request().method() === 'PUT' && r.ok());
  await draft.fill('نوشتن متای صفحه‌ها');
  await expect(page.getByRole('textbox', { name: 'اقدام ردیف ۳', exact: true })).toBeVisible();
  await saved;
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'اقدام ردیف ۲', exact: true })).toHaveValue('نوشتن متای صفحه‌ها');
});

test('developer sees a personal dashboard and cannot reach others\' data', async ({ page }) => {
  await login(page, 'sara');
  const rows = page.getByTestId('dashboard-project-row');
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId('dashboard-projects')).not.toContainText(SECRET_PROJECT);
  await expect(page.getByTestId('dashboard-projects')).toContainText('فقط اقدام‌های من');
  await expect(page.locator('body')).not.toContainText(SECRET_NOTE);
  await expect(page.getByRole('tab', { name: 'کارهای من' })).toHaveCount(0);
  // فقط اقدام‌های خودش: a1 (معوق)، b1، d1
  await expect(page.getByTestId('kpi-openActions')).toContainText('۳');
  await expect(page.getByTestId('recent-actions')).not.toContainText('گزارش ماهانهٔ ترافیک');

  await page.goto('/projects/p-club');
  await expect(page.getByText('پروژه پیدا نشد')).toBeVisible();
  await page.goto('/projects/p-ava');
  await expect(page.getByText('فقط اقدام‌هایی که مسئولشان هستید')).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByText('تنظیمات فقط برای مدیر سامانه است')).toBeVisible();
  // اعضا: فهرست فقط‌خواندنی، اطلاعات خود قابل ویرایش
  await page.goto('/members');
  await expect(page.getByRole('heading', { name: 'اطلاعات من' })).toBeVisible();
  await expect(page.locator('#me-capacity')).toHaveValue('20');
  await page.locator('#me-capacity').fill('24');
  const ownSaved = page.waitForResponse((r) => r.url().endsWith('/api/workspace') && r.request().method() === 'PUT');
  await page.getByRole('button', { name: 'ذخیره' }).click();
  expect((await ownSaved).status()).toBe(200);
  await page.reload();
  await expect(page.locator('#me-capacity')).toHaveValue('24');
  await expect(page.getByRole('textbox', { name: 'ظرفیت (ساعت/هفته) ردیف ۱', exact: true })).toHaveCount(0);
  await page.goto('/reports');
  await expect(page.getByText('گزارش کارهای من')).toBeVisible();
  await expect(page.getByTestId('report-by-member')).not.toContainText('رضا کریمی');

  // API مستقیم
  const api = page.request;
  const wsText = await (await api.get('/api/workspace')).text();
  expect(wsText).not.toContain(SECRET_PROJECT);
  expect(wsText).not.toContain(SECRET_NOTE);
  expect(wsText).not.toContain('گزارش ماهانهٔ ترافیک');
  const dashText = await (await api.get('/api/dashboard?view=all')).text();
  expect(dashText).not.toContain(SECRET_PROJECT);
  expect(JSON.parse(dashText).view).toBe('mine');

  const body = JSON.parse(wsText) as { workspace: { revision: number; projects: Array<Record<string, unknown>> } };
  const origin = new URL(page.url()).origin;
  const put = (workspace: unknown) =>
    api.put('/api/workspace', { data: { workspace, baseRevision: body.workspace.revision }, headers: { origin } });
  // ساخت پروژه برای دیگری ممنوع
  const foreign = structuredClone(body.workspace);
  foreign.projects.push({ ...foreign.projects[0], id: 'p-evil', code: 'DB-9', name: 'نفوذ', owner: 'm-reza', technicalManager: '' });
  expect((await put(foreign)).status()).toBe(403);
  // حذف پروژه‌ها با ذخیرهٔ کل workspace داده را پاک نمی‌کند
  const wiped = { ...structuredClone(body.workspace), projects: [] };
  expect((await put(wiped)).status()).toBe(200);

  await page.context().clearCookies();
  await login(page, 'kamyar');
  await expect(page.getByTestId('dashboard-project-row')).toHaveCount(5);
});

test('round 2: reconciled report columns, project list order/attention, empty draft rows, view mode, milestone grid', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, 'kamyar');
  // داشبورد: فهرست معوق‌ها مستقیم، برچسب‌های تازه، مالک جدا از مدیر فنی
  await expect(page.getByTestId('dashboard-overdue')).toContainText('اتصال درگاه پرداخت');
  await expect(page.getByTestId('dashboard-overdue')).toContainText('روز تأخیر');
  await expect(page.getByTestId('kpi-meetingsWithoutOutcome')).toContainText('جلسهٔ گذشته بدون نتیجه');
  await expect(page.getByText('سلامت دستی (از صفحهٔ پروژه)')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'مالک' }).click();
  await expect(page.getByRole('option')).toHaveCount(2);
  await page.keyboard.press('Escape');

  // گزارش‌ها: جمع ستون‌ها = کارت‌ها
  await page.goto('/reports');
  const totals = page.getByTestId('report-member-totals');
  const cell = async (k: string) => (await totals.locator(`[data-bucket="${k}"]`).innerText()).trim();
  const fa = (t: string) => Number(t.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))));
  const open = fa(await cell('open')) + fa(await cell('in-progress')) + fa(await cell('overdue'));
  await expect(page.getByTestId('report-totals')).toContainText(`اقدام باز (شامل معوق)`);
  const openCard = page.getByTestId('report-totals').locator('.card').nth(2);
  expect(fa((await openCard.locator('.text-xl, .text-2xl').first().innerText()).trim())).toBe(open);
  await page.getByRole('combobox', { name: 'فیلتر پروژه' }).click();
  await page.getByRole('option', { name: 'پشتیبانی وب‌سایت آوا' }).click();
  await expect(page.getByTestId('report-member-row')).toHaveCount(2);

  // پروژه‌ها: مرتب‌سازی پیش‌فرض با امتیاز، «نیازمند توجه»، پیشرفت «—»
  await page.goto('/projects');
  await expect(page.getByTestId('project-card').first()).toContainText('فروشگاه آنلاین نارنج');
  await expect(page.getByTestId('project-card').nth(1)).toContainText(SECRET_PROJECT);
  await expect(page.getByRole('tab', { name: /نیازمند توجه/ })).toContainText('۳');
  await expect(page.getByTestId('project-card').filter({ hasText: 'بازطراحی داخلی' }).getByTestId('project-progress')).toHaveText('—');
  await expect(page.getByTestId('project-card').filter({ hasText: 'پشتیبانی وب‌سایت آوا' })).toContainText('معوق');

  // صفحهٔ پروژه: خلاصه، نمای مشخصات و «ویرایش»، ردیف خالی پالس واقعاً خالی
  await page.goto('/projects/p-ava');
  await expect(page.getByTestId('project-summary')).toContainText('۱ معوق');
  await expect(page.getByTestId('spec-view')).toContainText('ارسال‌شده');
  await expect(page.getByTestId('save-project')).toHaveCount(0);
  await page.getByTestId('edit-project').click();
  await expect(page.getByTestId('save-project')).toBeVisible();
  await page.getByRole('button', { name: 'انصراف' }).click();
  await expect(page.getByTestId('spec-view')).toBeVisible();
  const pulseDraftDate = page.getByRole('textbox', { name: 'هفته (شروع شنبه) ردیف ۱', exact: true });
  await expect(pulseDraftDate).toHaveValue('');
  await expect(page.getByRole('combobox', { name: 'وضعیت ردیف ۱', exact: true }).first()).toHaveValue('');

  // اقدام‌ها بدون اسکرول افقی در دسکتاپ
  await page.goto('/projects/p-naranj?tab=actions');
  const wrap = page.locator('table:has(caption:text("اقدام‌ها"))').locator('..');
  const overflow = await wrap.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  // مشتری‌ها: پیوند پروژه‌ها
  await page.goto('/customers');
  await expect(page.getByTestId('customer-projects').first()).toContainText('فروشگاه آنلاین نارنج');

  // مایلستون‌ها: افزودن با ردیف خالی آخر و انتخاب پروژه با جست‌وجو
  await page.goto('/milestones');
  const grid = page.getByTestId('milestones-grid');
  const rowsBefore = await grid.locator('tbody tr:not([data-draft])').count();
  const n = rowsBefore + 1;
  const digits = (x: number) => String(x).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!);
  await grid.getByRole('combobox', { name: `پروژه ردیف ${digits(n)}`, exact: true }).click();
  await page.keyboard.type('کیان');
  await page.getByRole('option', { name: 'سئو وب‌سایت کلینیک کیان' }).click();
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/workspace') && r.request().method() === 'PUT' && r.ok());
  await grid.getByRole('textbox', { name: `عنوان ردیف ${digits(n)}`, exact: true }).fill('گزارش ماه اول');
  await saved;
  await page.goto('/projects/p-kian?tab=milestones');
  await expect(page.getByRole('textbox', { name: 'عنوان ردیف ۲', exact: true })).toHaveValue('گزارش ماه اول');
});

test.describe('screenshots', () => {
  test.skip(!SHOTS, 'E2E_SHOTS_DIR not set');
  for (const theme of ['light', 'dark'] as const) {
    test(`desktop ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await login(page, 'kamyar');
      await setTheme(page, theme);
      await shot(page, `desktop-${theme}-dashboard-admin`);
      await page.goto('/projects');
      await shot(page, `desktop-${theme}-projects`);
      await page.goto('/projects/p-naranj?tab=actions');
      await shot(page, `desktop-${theme}-project-actions`);
      await page.goto('/projects/p-naranj');
      await shot(page, `desktop-${theme}-project-overview`);
      await page.goto('/timeline');
      await shot(page, `desktop-${theme}-timeline`);
      await page.goto('/members');
      await shot(page, `desktop-${theme}-members`);
      await page.goto('/reports');
      await shot(page, `desktop-${theme}-reports`);
      await page.getByTestId('report-by-stage').scrollIntoViewIfNeeded();
      await shot(page, `desktop-${theme}-reports-breakdowns`);
      await page.goto('/dashboard');
      await page.getByTestId('dashboard-capacity').scrollIntoViewIfNeeded();
      await shot(page, `desktop-${theme}-dashboard-capacity-pulse`);
      await page.goto('/projects/p-ava');
      await page.getByTestId('agreement-text').scrollIntoViewIfNeeded();
      await shot(page, `desktop-${theme}-project-docs-pulse`);
      await page.goto('/projects/p-kian');
      await shot(page, `desktop-${theme}-project-empty-stage`);
      await page.getByTestId('edit-project').click();
      await shot(page, `desktop-${theme}-project-edit-mode`);
      await page.goto('/projects/p-ava');
      await page.getByRole('heading', { name: 'پالس هفتگی' }).scrollIntoViewIfNeeded();
      await shot(page, `desktop-${theme}-project-pulse-empty-row`);
      await page.goto('/customers');
      await shot(page, `desktop-${theme}-customers`);
      await page.goto('/milestones');
      await shot(page, `desktop-${theme}-milestones-grid`);
      await page.goto('/reports');
      await page.getByTestId('report-history').scrollIntoViewIfNeeded();
      await shot(page, `desktop-${theme}-reports-history`);
      await page.context().clearCookies();
      await login(page, 'sara');
      await shot(page, `desktop-${theme}-dashboard-developer`);
    });
    test(`mobile ${theme}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fa-IR', timezoneId: 'Asia/Tehran' });
      const page = await context.newPage();
      await login(page, 'kamyar');
      await setTheme(page, theme);
      await expect(page.getByTestId('mobile-tabbar')).toBeVisible();
      await shot(page, `mobile-${theme}-dashboard`);
      await page.goto('/projects');
      await shot(page, `mobile-${theme}-projects`);
      await page.goto('/projects/p-naranj?tab=actions');
      await shot(page, `mobile-${theme}-project-actions`);
      await page.goto('/dashboard');
      await page.getByTestId('dashboard-capacity').scrollIntoViewIfNeeded();
      await shot(page, `mobile-${theme}-dashboard-capacity`);
      await page.getByRole('button', { name: 'بیشتر' }).click();
      await expect(page.getByTestId('mobile-more')).toBeVisible();
      await shot(page, `mobile-${theme}-more-menu`);
      await page.goto('/members');
      await shot(page, `mobile-${theme}-members`);
      await page.goto('/reports');
      await shot(page, `mobile-${theme}-reports`);
      await page.goto('/projects/p-kian');
      await shot(page, `mobile-${theme}-project-detail`);
      await page.goto('/customers');
      await shot(page, `mobile-${theme}-customers`);
      await page.goto('/milestones');
      await shot(page, `mobile-${theme}-milestones`);
      await context.close();
    });
  }
});
