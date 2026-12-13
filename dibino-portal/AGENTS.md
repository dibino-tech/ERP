<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# راهنمای پروژه برای توسعه‌دهنده‌ها و ایجنت‌ها

## ریشهٔ مخزن

- کل اپ داخل `dibino-portal/` است. ویژگی جدید (مثل HR، تقویم، جلسات، گاوصندوق) را همین‌جا ادغام کنید؛ پوشهٔ موازی در ریشهٔ مخزن (`dibino-portal-hr-complete/`، `ERP/` و مشابه) نسازید و کپی کامل اپ را commit نکنید. کار تازه روی برنچ جدا و با Pull Request به main برود؛ push مستقیم روی main دیپلوی خودکار پروداکشن را اجرا می‌کند.
- ذخیره‌سازی فقط MongoDB است (`lib/storage.ts` → `lib/mongo-storage.ts`)؛ ذخیرهٔ فایلی یا حالت دیگر اضافه نکنید. دادهٔ تازه به‌صورت فیلد اختیاری در سند workspace اضافه می‌شود و در `normalizeWorkspacePayload` پیش‌فرض می‌گیرد.

## معماری

- رابط React است و هر بخش مسیر واقعی Next دارد: `app/(portal)/*` تحت `app/(portal)/layout.tsx` که `WorkspaceProvider` (بارگذاری، ذخیرهٔ debounce‌شده با revision، ادغام سه‌طرفه هنگام 409) و `AppShell` (نوار بالای شیشه‌ای شناور، سایدبار، تب‌بار موبایل) را می‌پیچد.
- سرور: `app/api/workspace` (GET/PUT با revision و 409، برای ورود انبوه)، API موجودیت‌ها (`/api/projects`، `/api/projects/[id]/actions`، `/api/members`، `/api/customers`، `/api/pulses`، `/api/hr/*`، `/api/meetings`، `/api/vault` — منطق خالص در `src/entity-ops.ts`، اجرا داخل `repo.update` با revision خوش‌بینانه؛ مستندات در `docs/api.md`)، `app/api/dashboard`، `app/api/auth/*`. منطق مشترک در `lib/`.
- گاوصندوق: رمزها فقط سمت سرور با `lib/vault-crypto.ts` (AES-256-GCM و کلید `VAULT_ENCRYPTION_KEY`) رمزنگاری می‌شوند؛ کلید پیش‌فرض یا جایگزین ممنوع است و متن رمزشده هرگز از ورودی کلاینت پذیرفته نمی‌شود.
- PWA «Loop»: `app/manifest.ts` و `public/sw.js`. scope اپ `/` است؛ ناوبری داخلی فقط با `next/link`/`router` (نه `<a>` ساده، `window.location` یا `target="_blank"`) تا در پنجرهٔ نصب‌شده نوار مرورگر ظاهر نشود. عنصر ثابت تازه در پایین/بالای صفحه باید `env(safe-area-inset-*)` را رعایت کند. سرویس‌ورکر API یا داده را کش نمی‌کند.
- اعلان Push: رویداد تازه را در `src/notifications.ts` (خالص و تست‌شده) اضافه کنید، نه داخل route. ارسال و dedupe در `lib/push/`؛ کلیدهای VAPID فقط در env و هرگز در کد یا مخزن.
- دسترسی: `src/access.ts` (scope خواندن و ادغام امن نوشتن برای غیرمدیر). هر API تازه که داده برمی‌گرداند باید از `scopeWorkspace` رد شود.
- داده: `src/types.ts`، `src/workspace-config.ts` (normalize/repair/merge)، `src/workspace-schema.ts` (zod + محدودیت‌ها)، `src/dashboard.ts`.

## قواعد

1. آیکون فقط از `lucide-react`؛ ایموجی یا نویسهٔ آیکونی (☼ ☾ ✓ × و ...) در UI ممنوع است.
2. فرم‌ها اعتبارسنجی بومی مرورگر ندارند (`noValidate`)؛ خطا زیر همان فیلد با `Field error` نشان داده می‌شود، نه با toast.
3. هر انتخاب تکی `Combobox` جست‌وجوپذیر است و انتخاب چندتایی `MultiCombobox`؛ `<select>` بومی نسازید.
4. آرایه‌ها در فرم‌ها با `ExcelTable` ویرایش می‌شوند: ردیف خالی آخر برای افزودن، بدون دکمهٔ «افزودن». در موبایل (زیر ۷۶۸px، `useIsMobile`) همهٔ فهرست‌ها و جدول‌ها، از جمله جدول‌های ویرایشی، کارت با همهٔ جزئیات‌اند؛ `<table>` در موبایل رندر نشود. کارت ردیف تازه در موبایل پشت دکمهٔ «افزودن» است (دسکتاپ بدون دکمه). placeholder تاریخ همیشه «سال/ماه/روز» است، نه یک تاریخ واقعی. هر input باید `id` یا `name` داشته باشد (هشدار Issues مرورگر). فیلدها روی موبایل ۱۶px هستند تا iOS زوم نکند.
11. تاریخچه و فازها حذف شده‌اند: رویداد تاریخچه ننویسید و فاز نمایش ندهید (دادهٔ قدیمی در سند می‌ماند). «مشخصات» پروژه تب نیست و همیشه بالای صفحهٔ پروژه است؛ تعویض تب با `window.history.replaceState` (بدون درخواست سرور).
5. هیچ دادهٔ نمونه یا hardcode (نام مشتری، کاربر، رمز) وارد کد برنامه نشود (دادهٔ نمونهٔ E2E فقط در `e2e/`). حساب ورود می‌تواند از `PORTAL_USERS_JSON` یا از فرم اعضا (نام کاربری + رمز → `passwordHash` روی عضو) باشد؛ رمز متنی هرگز ذخیره یا به کلاینت برنمی‌گردد.
6. مرتب‌سازی فقط نمایش را عوض می‌کند؛ ترتیب ذخیره‌شده فقط با drag-and-drop در حالت «دستی» تغییر می‌کند.
7. «نیازمند توجه» محاسبه‌ای است. «سلامت پروژه» محاسبه‌ای است مگر `manualHealth` پر باشد؛ داشبورد همیشه منبع (دستی/خودکار) را نشان می‌دهد.
10. هر فیلد تازه باید با سند ذخیره‌شدهٔ قدیمی سازگار باشد: در schema اختیاری و در `normalizeWorkspacePayload` مقدار پیش‌فرض بگیرد. مرحلهٔ ناموجود هرگز بی‌صدا «در حال توسعه» نمی‌شود.
8. رنگ‌ها از توکن‌های `app/globals.css` (کلاس‌های `bg-surface`، `text-muted`، `bg-accent-soft` و ...)؛ حداقل اندازهٔ متن 11px؛ هر تغییر ظاهری در هر دو تم و موبایل بررسی شود.
9. فایل‌های `.env.local` و `data/` هرگز commit نشوند.
12. سبک بصری Loop (ملاک: ویدیوی معرفی) با توکن‌های `app/globals.css` (گردی rounded-card/rounded-control/rounded-tile/rounded-panel، فاصله p-card/px-page-x، سایه shadow-card/shadow-pop، حرکت --ease-loop) پیاده می‌شود، نه مقدار دستی. انیمیشن فقط از `src/ui/motion.tsx` (GSAP): ورود کارت‌ها خودکار است (RouteReveal در AppShell؛ برای حذف data-no-reveal)، نوار پیشرفت با data-grow-x/data-grow-y، عدد با CountUp، تایپ با TypeText. همه‌چیز با prefers-reduced-motion خاموش می‌شود و فقط transform/opacity انیمیت می‌شود. فونت وزیرمتن از بستهٔ @fontsource-variable/vazirmatn روی همین سرور است (نه CDN).

## دستورها

```bash
npm ci
npm run typecheck && npm run lint && npm test && npm run build
npm run e2e   # Playwright؛ مرورگر: PLAYWRIGHT_CHROME_PATH یا npx playwright install chromium
```

تست‌ها در `tests/` با `node:test` نوشته می‌شوند و از طریق `tsconfig.test.json` کامپایل می‌شوند؛ فایل جدید سرور/کتابخانه را به `include` آن اضافه کنید.
