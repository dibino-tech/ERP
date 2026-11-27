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
  for (const url of ['/dashboard', '/projects', '/projects/p-naranj', '/timeline', '/milestones', '/customers', '/settings']) {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    const text = await page.locator('body').innerText();
    expect(text, url).not.toMatch(ICON_CHARS);
  }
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
      await context.close();
    });
  }
});
