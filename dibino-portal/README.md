# پورتال مدیریت پروژه‌ها

برنامهٔ Next.js 16 + React 19 + TypeScript (`strict`) برای مدیریت پروژه‌ها، مشتری‌ها، مایلستون‌ها و جلسات تیم؛ با تقویم شمسی، تم روشن/تیره و چیدمان راست‌به‌چپ.

## پیش‌نیاز

- Node.js نسخهٔ ۲۰.۹ یا بالاتر
- npm

## راه‌اندازی

```bash
cp .env.local.example .env.local      # ویندوز: copy .env.local.example .env.local
npm ci
npm run hash-password -- 'رمز-قوی'    # خروجی را در passwordHash کاربر بگذارید
npm run dev                           # http://127.0.0.1:3000
```

> در PowerShell ویندوز اگر اجرای اسکریپت `npm` مسدود بود، به‌جای `npm` از `npm.cmd` استفاده کنید (مثلاً `npm.cmd run dev`).

## دستورهای توسعه

| کار | دستور |
| --- | --- |
| بررسی نوع‌ها | `npm run typecheck` |
| لینت | `npm run lint` |
| تست‌ها (واحد + API) | `npm test` |
| بیلد تولید | `npm run build` |
| اجرای نسخهٔ تولید | `npm run start` |
| ساخت هش رمز | `npm run hash-password -- '<password>'` |

## متغیرهای محیطی

| متغیر | توضیح |
| --- | --- |
| `AUTH_SESSION_SECRET` | الزامی در production؛ حداقل ۱۶ و ترجیحاً ۳۲+ کاراکتر تصادفی. |
| `PORTAL_USERS_JSON` | آرایهٔ کاربران: `[{"username":"ali","displayName":"علی","role":"admin","passwordHash":"scrypt:..."}]`. نقش‌ها: `admin`، `editor`، `viewer`. فیلد `password` (متن ساده) هنوز پشتیبانی می‌شود ولی هشدار می‌دهد. فیلد اختیاری `memberId` کاربر را به عضو تیم (`members[].id`) وصل می‌کند؛ بدون آن، تطبیق با نام کاربری یا نام نمایشی عضو انجام می‌شود. |
| `AUTH_DEV_FALLBACK` | فقط برای توسعهٔ محلی: با `1` و بدون `PORTAL_USERS_JSON` یک کاربر admin موقت ساخته می‌شود. در production هیچ‌وقت فعال نمی‌شود. |
| `STORAGE_MODE` | `file` (پیش‌فرض)، `mongo` یا `remote-api`. |
| `STORAGE_DRIVER` | مستعار برای `file` / `mongo` اگر `STORAGE_MODE` خالی باشد (`STORAGE_MODE` اولویت دارد). |
| `MONGODB_URI` / `MONGODB_DB` | برای `STORAGE_MODE=mongo`؛ پیش‌فرض نام پایگاه: `dibino_portal`. |
| `DATA_DIR` | پوشهٔ داده در حالت file (پیش‌فرض `./data`). در Docker روی volume بگذارید. |
| `WORKSPACE_API_URL` / `WORKSPACE_API_TOKEN` | برای حالت `remote-api`. |
| `WORKSPACE_MAX_BYTES` | سقف حجم بدنهٔ PUT (پیش‌فرض ۵ مگابایت). |
| `LOGIN_RATE_WINDOW_MINUTES`، `LOGIN_MAX_FAILURES_PER_USER`، `LOGIN_MAX_FAILURES_PER_IP` | محدودیت تلاش ورود (پیش‌فرض ۱۵ دقیقه، ۵ و ۳۰). |
| `TRUSTED_PROXY_HOPS` | تعداد پراکسی معتمد جلوی برنامه برای خواندن IP از `X-Forwarded-For` (پیش‌فرض ۱). |
| `AUTH_COOKIE_INSECURE` | فقط برای تست بدون HTTPS؛ در production استفاده نکنید. |

## نقش‌ها

- **admin**: همهٔ کارها، از جمله تنظیمات، برچسب‌ها و رنگ تب‌ها.
- **editor**: ویرایش پروژه‌ها و مشتری‌ها؛ بدون تغییر تنظیمات/برچسب‌ها.
- **viewer**: فقط مشاهده؛ سرور هر PUT را با 403 رد می‌کند.

نقش‌های قدیمی فارسی (`مدیر سامانه`، `مدیر`) به admin نگاشت می‌شوند؛ نقش ناشناخته viewer در نظر گرفته می‌شود.

## ذخیره‌سازی و کنترل هم‌زمانی

هر workspace یک عدد `revision` دارد.

- `GET /api/workspace` → `{ workspace, storageMode, user }` همراه هدر `ETag`.
- `PUT /api/workspace` با بدنهٔ `{ workspace, baseRevision }`. اگر `baseRevision` با نسخهٔ فعلی سرور برابر نباشد، پاسخ `409` با `{ code: "conflict", workspace }` برمی‌گردد. کلاینت تغییرات خودش را با نسخهٔ سرور ادغام می‌کند (سه‌طرفه، در سطح هر پروژه/مشتری/برچسب) و دوباره ذخیره می‌کند.
- داده قبل از ذخیره با schema (zod) اعتبارسنجی می‌شود؛ دادهٔ نامعتبر `422` می‌گیرد. محدودیت تعداد آیتم‌ها در `src/workspace-schema.ts` (`WORKSPACE_LIMITS`) است.
- حالت file با قفل و نوشتن اتمی (فایل موقت + rename) کار می‌کند و نشست‌های خارج‌شده را در `DATA_DIR/revoked-sessions.json` نگه می‌دارد.

### MongoDB (`mongo`)

- Workspace در collection `workspaces` با `_id` پیش‌فرض `default` و revision خوش‌بینانه (CAS اتمیک روی یک سند).
- اسکریپت انتقال از فایل: `npm run migrate:mongo` (اختیاری: `--dry-run`، `--force`). نیاز به `MONGODB_URI` و فایل `DATA_DIR/workspace.json`.
- **replica set:** ثبت migration داخل transaction است؛ برای `migrate:mongo` به MongoDB با replica set (حتی تک‌گره) نیاز است، مثلاً `mongodb://localhost:27017/?replicaSet=rs0`.
- اجرای دوباره با همان فایل منبع no-op است؛ اگر revision Mongo جدیدتر از فایل باشد، بدون `--force` متوقف می‌شود.

### قرارداد `remote-api`

بک‌اند کارفرما باید این دو اندپوینت را داشته باشد:

- `GET {WORKSPACE_API_URL}/workspace` → JSON workspace شامل `revision`.
- `PUT {WORKSPACE_API_URL}/workspace` با هدر `If-Match: "<revision>"` و بدنهٔ `{ workspace, expectedRevision }`. در صورت ناهمخوانی نسخه، `409` یا `412` برگرداند (ترجیحاً همراه workspace فعلی). در موفقیت، workspace ذخیره‌شده را با `revision` جدید برگرداند.

## ساختار

```
app/(portal)/        صفحه‌ها با مسیر واقعی: dashboard، projects، projects/[id]، timeline، milestones، customers، settings
app/login/           صفحهٔ ورود
app/api/             auth (login/logout/me)، workspace و dashboard
lib/                 احراز هویت، هش رمز، rate limit، ذخیره‌سازی، ابزار HTTP
src/ui/              پوسته (نوار بالا و تب‌بار شیشه‌ای)، autocomplete، جدول Excel‌گونه، تقویم جلالی و ...
src/access.ts        فیلتر و ادغام سمت سرور بر اساس نقش
src/dashboard.ts     محاسبهٔ KPI، اولویت، سلامت پروژه و هشدارها
src/workspace-schema.ts  schema و محدودیت‌های داده
tests/               تست‌های node:test (هسته، سرور، API، داشبورد)
e2e/                 تست‌های Playwright با دادهٔ نمونه
```

## داشبورد

- KPIها: تاریخ امروز (جلالی)، اقدام‌های باز و معوق، جلسه‌های پیش رو، جلسه‌های در انتظار تعیین وضعیت
  (جلسهٔ «برنامه‌ریزی‌شده» که زمانش گذشته)، مایلستون‌های معوق، PRD تأییدنشده و قرارداد امضانشده.
- فهرست پروژه‌ها به ترتیب امتیاز اولویت؛ سلامت (بحرانی، در خطر، سالم، متوقف، تمام‌شده) خودکار محاسبه می‌شود.
- فیلتر: مشتری، بخش، مرحله، مالک یا مدیر فنی، سلامت و نوع پروژه از پیشوند کد (DB = توسعه، CTR = پشتیبانی).
- مدیر بین «همهٔ تیم» و «کارهای من» جابه‌جا می‌شود؛ کاربر عادی همیشه نمای شخصی دارد.
- `GET /api/dashboard` همین داده را سمت سرور و با همان فیلتر دسترسی برمی‌گرداند
  (پارامترهای اختیاری: `view=mine`، `customerId`، `department`، `stage`، `owner`، `health`، `kind`).

## تست E2E

```bash
npm run build
PLAYWRIGHT_CHROME_PATH=/usr/bin/google-chrome npm run e2e      # یا: npx playwright install chromium
E2E_SHOTS_DIR=./shots npm run e2e                               # همراه با اسکرین‌شات دسکتاپ و موبایل، روشن و تیره
```

## دسترسی نقش‌محور

- `admin` همهٔ پروژه‌ها، اقدام‌ها و هشدارها را می‌بیند و تنظیمات، اعضا و برچسب‌ها را مدیریت می‌کند.
- کاربر عادی (`editor`/`viewer`) پروژه‌هایی را که «مالک» یا «مدیر فنی» آن‌هاست کامل می‌بیند و از بقیهٔ پروژه‌ها فقط اقدام‌هایی که «مسئول» آن‌هاست.
- این فیلتر سمت سرور در `GET /api/workspace` و `GET /api/dashboard` اعمال می‌شود (`src/access.ts`).
- در `PUT /api/workspace` برای غیرمدیر، سرور نسخهٔ ذخیره‌شده را مبنا می‌گیرد و فقط بخش مجاز را ادغام می‌کند؛ پروژه‌ها و اقدام‌های پنهان دست نمی‌خورند و پروژه حذف نمی‌شود.
