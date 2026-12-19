# پورتال مدیریت پروژه‌ها

برنامهٔ Next.js 16 + React 19 + TypeScript (`strict`) برای مدیریت پروژه‌ها، مشتری‌ها، مایلستون‌ها، منابع انسانی (حضور و غیاب، مرخصی، اصلاح و ابطال تردد)، تقویم یکپارچه، جلسات تیمی/پروژه‌ای و گاوصندوق اعتبارنامه‌ها؛ با تقویم شمسی، تم روشن/تیره و چیدمان راست‌به‌چپ. تنها ذخیره‌سازی MongoDB است.

> کل اپ در همین پوشه (`dibino-portal/`) است. در Dokploy: `buildPath=/dibino-portal` و `dockerContextPath=dibino-portal`.

## پیش‌نیاز

- Node.js نسخهٔ ۲۰.۹ یا بالاتر (توسعه با Node 22 توصیه می‌شود)
- npm
- MongoDB (standalone یا replica set؛ برای اجرای برنامه replica set لازم نیست)

## راه‌اندازی

```bash
cp .env.example .env.local      # ویندوز: copy .env.example .env.local
# MONGODB_URI، AUTH_SESSION_SECRET و VAULT_ENCRYPTION_KEY را تنظیم کنید (الزامی)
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
| مهاجرت یک‌بار از فایل | `npm run migrate:mongo -- [options]` |

## متغیرهای محیطی

| متغیر | توضیح |
| --- | --- |
| `AUTH_SESSION_SECRET` | **الزامی** (حتی در توسعه؛ کلید پیش‌فرض داخل کد نیست)؛ حداقل ۱۶ و ترجیحاً ۳۲+ کاراکتر تصادفی. |
| `VAULT_ENCRYPTION_KEY` | **الزامی برای گاوصندوق**؛ حداقل ۳۲ کاراکتر تصادفی و جدا از `AUTH_SESSION_SECRET`. بدون آن همهٔ مسیرهای `/api/vault` پاسخ 503 می‌دهند و هیچ رمزی ذخیره یا نمایش داده نمی‌شود. تعویض کلید رمزهای قبلی را غیرقابل‌خواندن می‌کند. |
| `PORTAL_USERS_JSON` | آرایهٔ کاربران: `[{"username":"ali","displayName":"علی","role":"admin","passwordHash":"scrypt:..."}]`. نقش‌ها: `admin`، `editor`، `viewer`. فیلد `password` (متن ساده) هنوز پشتیبانی می‌شود ولی هشدار می‌دهد. فیلد اختیاری `memberId` کاربر را به عضو تیم (`members[].id`) وصل می‌کند؛ بدون آن، تطبیق با نام کاربری یا نام نمایشی عضو انجام می‌شود. |
| `AUTH_DEV_FALLBACK` | فقط برای توسعهٔ محلی: با `1` و بدون `PORTAL_USERS_JSON` یک کاربر admin موقت ساخته می‌شود. در production هیچ‌وقت فعال نمی‌شود. |
| `MONGODB_URI` | **الزامی** — اتصال MongoDB (URI در لاگ چاپ نمی‌شود). |
| `MONGODB_DB` | نام پایگاه (پیش‌فرض `dibino_portal`). |
| `WORKSPACE_ID` | شناسهٔ سند workspace در collection `workspaces` (پیش‌فرض `default`). |
| `MIGRATE_DATA_DIR` | فقط اسکript `migrate:mongo`: پوشهٔ legacy (پیش‌فرض `./data`؛ یا `--data-dir`). |
| `MONGO_TRANSACTIONS` | فقط migration: `false`، `0` یا `no` = بدون transaction (standalone). در غیر این صورت transaction امتحان می‌شود. |
| `WORKSPACE_MAX_BYTES` | سقف حجم بدنهٔ PUT (پیش‌فرض ۵ مگابایت). |
| `LOGIN_RATE_WINDOW_MINUTES`، `LOGIN_MAX_FAILURES_PER_USER`، `LOGIN_MAX_FAILURES_PER_IP` | محدودیت تلاش ورود (پیش‌فرض ۱۵ دقیقه، ۵ و ۳۰). |
| `TRUSTED_PROXY_HOPS` | تعداد پراکسی معتمد جلوی برنامه برای خواندن IP از `X-Forwarded-For` (پیش‌فرض ۱). |
| `AUTH_SESSION_TTL_DAYS` | اختیاری؛ اعتبار نشست ورود به روز. پیش‌فرض **۹۰ روز (۳ ماه)**؛ کوکی `portal_session` ماندگار است و `Max-Age` و `exp` توکن هر دو همین مدت‌اند. |
| `AUTH_COOKIE_INSECURE` | فقط برای تست بدون HTTPS؛ در production استفاده نکنید. |
| `VAPID_PUBLIC_KEY`، `VAPID_PRIVATE_KEY` | کلیدهای Web Push (ساخت: `npx web-push generate-vapid-keys`). اختیاری؛ بدون آن‌ها اعلان‌ها خاموش‌اند و بقیهٔ اپ کار می‌کند. کلید عمومی در زمان اجرا از `/api/push/config` خوانده می‌شود (نیازی به build دوباره نیست). تعویض کلیدها همهٔ اشتراک‌ها را باطل می‌کند. |
| `VAPID_SUBJECT` | آدرس تماس VAPID (`mailto:` یا `https://`؛ پیش‌فرض `mailto:admin@dibino.tech`). |
| `PUSH_SCHEDULER` | با `off` زمان‌بند یادآورهای زمانی خاموش می‌شود (پیش‌فرض روشن وقتی VAPID تنظیم است). |

## اپ موبایل (PWA «Loop») و اعلان‌ها

- مانیفست: `app/manifest.ts` (`/manifest.webmanifest`) با `id`/`scope` = `/`، `start_url` = `/dashboard` و `display: standalone`؛ آیکون‌ها (لوگوی دیبینو روی زمینهٔ سفید) در `public/icons/`، `app/icon.png`، `app/apple-icon.png`، `app/favicon.ico` و اسپلش iOS در `public/splash/`.
- سرویس‌ورکر: `public/sw.js` (فقط push، کلیک روی اعلان و صفحهٔ آفلاین؛ API و داده کش نمی‌شوند). ثبت در `src/ui/pwa/pwa-register.tsx`.
- همهٔ ناوبری داخلی با `next/link`/`router` است و همه در scope اپ‌اند؛ لینک بیرونی (`target="_blank"`) فقط برای درایو/PRD/جلسهٔ آنلاین.
- فاصلهٔ امن گوشی (`env(safe-area-inset-*)`) روی نوار بالا، تب‌بار پایین، toast و کشوها اعمال شده؛ ظاهر تب‌بار عوض نشده است.
- اعلان‌ها: `src/notifications.ts` (منطق خالص: تشخیص رویداد از تغییر سند + یادآورهای زمانی)، `lib/push/*` (ذخیرهٔ اشتراک/تنظیمات در Mongo، ارسال با `web-push`، زمان‌بند)، `instrumentation.ts` (شروع زمان‌بند در همان کانتینر). collectionها: `push_subscriptions`، `notification_prefs`، `notification_log` (dedupe با TTL ۴۵ روز) و `scheduler_locks`.
- رویدادها: اقدام سپرده‌شده به من، تغییر وضعیت/مهلت اقدام من، انجام اقدام در پروژهٔ من (مالک/مدیر فنی)، مهلت فردا/امروز/عقب‌افتاده (ساعت ۹ تهران)، مهلت مایلستون فردا، تغییر وضعیت/مرحله/ددلاین پروژهٔ فعال، سپرده‌شدن پروژه یا نقش مالک/مدیر فنی، گزارش هفتگی جدید، دعوت/تغییر/لغو جلسه و یادآور ۱۵ دقیقه قبل، درخواست مرخصی/اصلاح/ابطال تردد (برای مدیران) و نتیجهٔ آن (برای همکار)، یادآور گزارش پایان روز در پایان ساعت کاری، و دسترسی تازهٔ گاوصندوق. انجام‌دهنده از کار خودش اعلان نمی‌گیرد. هر کاربر در «تنظیمات ← اعلان‌ها» دسته‌ها را روشن/خاموش می‌کند.

## نقش‌ها

- **admin**: همهٔ کارها، از جمله تنظیمات، برچسب‌ها و رنگ تب‌ها.
- **editor**: ویرایش پروژه‌ها و مشتری‌ها؛ بدون تغییر تنظیمات/برچسب‌ها.
- **viewer**: فقط مشاهده؛ سرور هر PUT را با 403 رد می‌کند.

نقش‌های قدیمی فارسی (`مدیر سامانه`، `مدیر`) به admin نگاشت می‌شوند؛ نقش ناشناخته viewer در نظر گرفته می‌شود.

## ذخیره‌سازی (MongoDB)

تنها پایگاه دادهٔ runtime، MongoDB است.

- Workspace در collection `workspaces` با `_id` پیش‌فرض `default` و revision خوش‌بینانه (CAS اتمیک روی یک سند).
- نشست‌های باطل‌شده بعد از خروج در collection `revoked_sessions` با TTL روی `expiresAt` (انقضای خودکار).
- `GET /api/health` — `ping` به Mongo؛ `{ ok, mongo, storageMode: "mongo" }` بدون افشای URI.
- ماژول‌های منابع انسانی (`workDays`، `leaveRequests`، `attendanceCorrections` شامل درخواست ابطال تردد با `kind: "cancellation"`، `hrSettings`)، جلسات (`erpMeetings`)، گاوصندوق (`vaultCredentials` با متن رمزشده و `vaultGrants`) و `moduleSettings` همه فیلدهای همین سند‌اند. فیلدهای تازه اختیاری‌اند و سند قدیمی بدون آن‌ها با مقدار پیش‌فرض خوانده می‌شود؛ شکل قدیمی دادهٔ HR (مثل `enabled` در برنامهٔ هفتگی، وضعیت `open` روز کاری و فهرست‌های رشته‌ای `hrSettings`) هنگام خواندن به شکل جدید تبدیل و در اولین ذخیره با همان شکل نوشته می‌شود.

هر workspace یک عدد `revision` دارد.

- `GET /api/workspace` → `{ workspace, storageMode, user }` همراه هدر `ETag`.
- `PUT /api/workspace` با بدنهٔ `{ workspace, baseRevision }`. اگر `baseRevision` با نسخهٔ فعلی سرور برابر نباشد، پاسخ `409` با `{ code: "conflict", workspace }` برمی‌گردد. کلاینت تغییرات خودش را با نسخهٔ سرور ادغام می‌کند (سه‌طرفه، در سطح هر پروژه/مشتری/برچسب) و دوباره ذخیره می‌کند.
- داده قبل از ذخیره با schema (zod) اعتبارسنجی می‌شود؛ دادهٔ نامعتبر `422` می‌گیرد. محدودیت تعداد آیتم‌ها در `src/workspace-schema.ts` (`WORKSPACE_LIMITS`) است.

### مهاجرت از فایل (یک‌بار)

برای انتقال از نصب قدیمی مبتنی بر فایل:

```bash
npm run migrate:mongo -- [--dry-run] [--force] [--no-transaction] [--data-dir <path>]
```

- منبع: `workspace.json` (الزامی) و اختیاری `revoked-sessions.json` (فقط sidهای منقضی‌نشده).
- `--data-dir` یا `MIGRATE_DATA_DIR`؛ پیش‌فرض `./data`.
- نیاز به `MONGODB_URI`. روی **mongod standalone** (بدون replica set) از `MONGO_TRANSACTIONS=false` یا `--no-transaction` استفاده کنید؛ در غیر این صورت اسکریپت یک‌بار transaction را امتحان می‌کند و در صورت خطای standalone به نوشتن sequential (workspace → sessions → ثبت migration) برمی‌گردد.
- **برنامهٔ در حال اجرا** (API، نشست، health، ایندکس‌ها) هیچ‌وقت transaction MongoDB شروع نمی‌کند؛ فقط اسکریپت migration در صورت امکان از transaction استفاده می‌کند.
- اجرای دوباره با همان منبع idempotent است؛ اگر revision Mongo جدیدتر از فایل باشد، بدون `--force` متوقف می‌شود.

## ساختار

```
app/(portal)/        صفحه‌ها با مسیر واقعی: dashboard، projects، projects/[id]، timeline، milestones، customers، members، hr، calendar، meetings، vault، reports، settings
app/login/           صفحهٔ ورود
app/api/             auth، workspace، dashboard، health و API موجودیت‌ها (projects، members، customers، pulses، hr، meetings، vault)
lib/                 احراز هویت، هش رمز، rate limit، Mongo، ابزار HTTP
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
- فهرست پروژه‌ها به ترتیب دستی (کشیدن و رها کردن، همان ترتیب صفحهٔ پروژه‌ها) با فیلتر سلامت/مرحله و نمایش ستون‌ها؛ سلامت (بحرانی، در خطر، سالم، متوقف، تمام‌شده) خودکار محاسبه می‌شود.
- فیلتر: مشتری، بخش، مرحله، مالک یا مدیر فنی، سلامت و نوع پروژه از پیشوند کد (DB = توسعه، CTR = پشتیبانی).
- مدیر بین «همهٔ تیم» و «کارهای من» جابه‌جا می‌شود؛ کاربر عادی همیشه نمای شخصی دارد.
- `GET /api/dashboard` همین داده را سمت سرور و با همان فیلتر دسترسی برمی‌گرداند
  (پارامترهای اختیاری: `view=mine`، `customerId`، `department`، `stage`، `owner`، `health`، `kind`).

## تست E2E

نیاز به MongoDB محلی (`MONGODB_URI` و اختیاری `MONGODB_DB` در محیط). `global-setup` fixture را در همان پایگاه seed می‌کند.

```bash
export MONGODB_URI='mongodb://127.0.0.1:27017'
export MONGODB_DB=dibino_portal_e2e
npm run build
PLAYWRIGHT_CHROME_PATH=/usr/bin/google-chrome npm run e2e      # یا: npx playwright install chromium
E2E_SHOTS_DIR=./shots npm run e2e                               # همراه با اسکرین‌شات دسکتاپ و موبایل، روشن و تیره
```

## دسترسی نقش‌محور

- `admin` همهٔ پروژه‌ها، اقدام‌ها و هشدارها را می‌بیند و تنظیمات، اعضا و برچسب‌ها را مدیریت می‌کند.
- کاربر عادی (`editor`/`viewer`) پروژه‌هایی را که «مالک» یا «مدیر فنی» آن‌هاست کامل می‌بیند و از بقیهٔ پروژه‌ها فقط اقدام‌هایی که «مسئول» آن‌هاست.
- این فیلتر سمت سرور در `GET /api/workspace` و `GET /api/dashboard` اعمال می‌شود (`src/access.ts`).
- در `PUT /api/workspace` برای غیرمدیر، سرور نسخهٔ ذخیره‌شده را مبنا می‌گیرد و فقط بخش مجاز را ادغام می‌کند؛ پروژه‌های پنهان دست نمی‌خورند و پروژه حذف نمی‌شود.