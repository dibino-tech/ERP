# API اتاق کار

همهٔ مسیرها کوکی نشست (`portal_session`) لازم دارند (بدون آن: `401`). درخواست‌های تغییردهنده
باید `Content-Type: application/json` داشته باشند و اگر هدر `Origin` دارند هم‌مبدأ باشند (وگرنه `403`).
داده همیشه از `scopeWorkspace` رد می‌شود: مدیر همه‌چیز را می‌بیند و کاربر عادی فقط پروژه‌هایی را که
مالک/مدیر فنی آن است کامل، و از بقیه فقط اقدام‌هایی را که مسئولش است.

## نقش‌ها

| نقش | خواندن | نوشتن |
| --- | --- | --- |
| `admin` | همه | همه |
| `editor` | دامنهٔ خودش | پروژه‌های خودش، اقدام‌های خودش، پالس پروژه‌های خودش، مشتری (بدون حذف)، ظرفیت/ایمیل/تلفن عضو خودش |
| `viewer` | دامنهٔ خودش | هیچ (`403`) |

حذف پروژه، حذف مشتری، و افزودن/حذف/ویرایش کامل اعضا فقط برای `admin` است.

## سند کامل (ورود انبوه)

- `GET /api/workspace` → `{ workspace, access, storageMode: "mongo", user }`
  - پاسخ هدر `ETag: "<revision>"` دارد؛ اگر کلاینت `If-None-Match: "<revision>"` بفرستد و نسخه عوض نشده باشد `304` بدون بدنه برمی‌گردد (برای polling سبک). `app/layout.tsx` همین درخواست را در `<head>` پیش‌بارگذاری می‌کند (`window.__dibinoWorkspace`) تا هم‌زمان با دانلود JS اجرا شود؛ `user` در همین پاسخ هست و درخواست جداگانهٔ `/api/auth/me` لازم نیست.
- `PUT /api/workspace` با بدنهٔ `{ workspace, baseRevision }`. اگر `revision` سرور عوض شده باشد `409` و نسخهٔ فعلی برمی‌گردد.
  برای ورود انبوه مناسب است؛ برای ثبت تکی از API موجودیت‌ها استفاده کنید.

## API موجودیت‌ها (بدون قفل revision سمت کاربر)

هر تغییر روی **آخرین نسخهٔ سند** و داخل قفل سرور اعمال می‌شود، پس دو نفر که هم‌زمان دو موجودیت
متفاوت را تغییر می‌دهند به `409` نمی‌خورند. پاسخ نوشتن: `{ item, revision }` (ساخت: `201`).
`PATCH` فقط فیلدهای ارسالی را عوض می‌کند (`ratings` و `keyDocuments` هم ادغام می‌شوند).

| موجودیت | فهرست / ساخت | خواندن / ویرایش / حذف |
| --- | --- | --- |
| پروژه | `GET`/`POST /api/projects` | `GET`/`PATCH`/`DELETE /api/projects/{id}` |
| اقدام | `GET`/`POST /api/projects/{id}/actions` | `GET`/`PATCH`/`DELETE /api/projects/{id}/actions/{actionId}` |
| عضو | `GET`/`POST /api/members` | `GET`/`PATCH`/`DELETE /api/members/{id}` |
| مشتری | `GET`/`POST /api/customers` | `GET`/`PATCH`/`DELETE /api/customers/{id}` |
| پالس هفتگی | `GET`/`POST /api/pulses` (`?projectId=` برای فیلتر) | `GET`/`PATCH`/`DELETE /api/pulses/{id}` |

کدهای خطا: `400` بدنهٔ نامعتبر، `403` دسترسی، `404` پیدا نشد (یا خارج از دامنهٔ کاربر)، `409` شناسه یا کد تکراری
یا حذف مشتری‌ای که پروژه دارد، `413`/`415` حجم یا نوع محتوا، `422` داده نامعتبر (با `issues`).

### فیلدهای تازه (دور اول بازخورد)

- پروژه:
  - `stage`: یکی از `prd | pricing | order | in-progress | handover | support | paused | awaiting-payment | completed` یا `''` («نامشخص»). اگر داده نشود: کد `CTR-…` → `support`، بقیه `''`.
  - `manualHealth`: `'' | green | yellow | red`. خالی یعنی داشبورد سلامت محاسبه‌شده را نشان می‌دهد.
  - `orderStatus`: متن آزاد تا ۱۲۰ نویسه (پیشنهادها: «در حال اجرا»، «در انتظار تسویه»، «محاسبه قیمت»).
  - `keyDocuments.agreementUrl`: لینک http(s) یا متن آزاد (مثلاً `contract.pdf`). فقط لینک‌ها قابل کلیک‌اند.
- عضو: `title` (نقش؛ در فرم از فهرست ثابت انتخاب می‌شود)، `accessLevel` (`admin` | `editor` | `viewer` | خالی = طبق حساب ورود؛ فقط مدیر تغییر می‌دهد و سمت سرور اعمال می‌شود؛ حساب مدیرِ env هرگز پایین نمی‌آید)، `email`، `username`، و فیلدهای پنهان `weeklyCapacityHours` (۰ تا ۱۶۸ یا `null`)، `phone`، `active`. مدیر می‌تواند فیلد یک‌بارمصرف `password` بفرستد تا رمز ورود عضو تعیین/عوض شود (حداقل ۸ نویسه؛ سمت سرور به `passwordHash` تبدیل می‌شود و هرگز به کلاینت برنمی‌گردد). اگر `username` خالی باشد و رمز بیاید، `email` به‌عنوان نام کاربری استفاده می‌شود. کاربر غیرمدیر فقط ایمیل/تلفن/ظرفیت خودش را تغییر می‌دهد.
- پروژه: `phases` و `history` از دور ۴ در رابط نمایش داده نمی‌شوند و چیزی در `history` نوشته نمی‌شود؛ دادهٔ قدیمی برای سازگاری در سند می‌ماند. پیشرفت فقط از مایلستون‌ها (یا اقدام‌ها) محاسبه می‌شود.
- پالس: `{ id, weekStart, projectId, health: green|yellow|red, note, author, createdAt, updatedAt }`.
  `weekStart` به شنبهٔ همان هفته گرد می‌شود؛ `author` برای کاربر عادی خودکار خود اوست.

### نمونه

```bash
# ساخت پالس
curl -b cookies.txt -H 'content-type: application/json' \
  -d '{"projectId":"DB-1405-0024","health":"yellow","note":"منتظر تأیید مشتری"}' \
  https://team.dibino.tech/api/pulses

# ویرایش یک اقدام
curl -b cookies.txt -X PATCH -H 'content-type: application/json' \
  -d '{"status":"done","completedAt":"2026-11-27"}' \
  https://team.dibino.tech/api/projects/DB-1405-0024/actions/DB-1405-0024-action-1
```

## API منابع انسانی (HR)

همهٔ مسیرهای منابع انسانی از همان الگوی اتمیک موجودیت‌ها (`repo.update` + `scopeWorkspace` + `mergeScopedWrite`) پیروی می‌کنند:

| موجودیت | فهرست / ساخت | خواندن / ویرایش / حذف |
| --- | --- | --- |
| روز کاری و حضور و غیاب | `GET`/`POST /api/hr/attendance` | `GET`/`PATCH`/`DELETE /api/hr/attendance/{id}` |
| درخواست اصلاح تردد | `GET`/`POST /api/hr/corrections` | `GET`/`PATCH`/`DELETE /api/hr/corrections/{id}` |
| درخواست مرخصی | `GET`/`POST /api/hr/leaves` | `GET`/`PATCH`/`DELETE /api/hr/leaves/{id}` |

قواعد کلیدی:
- کاربر عادی (`editor`/`viewer`) فقط روزهای کاری، درخواست‌های اصلاح تردد و مرخصی‌های خودش را می‌بیند.
- بستن روز کاری (`status: "closed"`) بدون `eodReport` با خطای `422` رد می‌شود.
- تأیید/رد مرخصی و اصلاح تردد فقط برای `admin` مجاز است و هنگام رد، `managerNote` اجباری است (`422`).
- با تأیید درخواست اصلاح تردد (`status: "approved"`)، زمان‌های پیشنهادی به‌صورت اتمیک روی `workDays` همان همکار اعمال می‌شود.
- تنظیمات منابع انسانی (`hrSettings`) در سند workspace نگهداری می‌شود و تغییر آن فقط برای `admin` مجاز است.
- کاربرانی که در پروندهٔ منابع انسانی در وضعیت «معلق» یا «خاتمه‌یافته» (یا `active: false`) باشند در ورود و مسیرهای API با کد `403` مسدود می‌شوند.
- درخواست مرخصی می‌تواند ابتدا با وضعیت `draft` (پیش‌نویس) ذخیره، ویرایش و سپس به `pending` ارسال شود.

## API اعلان Push

| مسیر | توضیح |
| --- | --- |
| `GET /api/push/config` | `{ enabled, publicKey }`؛ کلید عمومی VAPID در زمان اجرا. بدون env، `enabled: false`. |
| `GET /api/push/subscription?endpoint=` | `{ configured, devices, subscribed }` برای کاربر جاری و این دستگاه. |
| `POST /api/push/subscription` | بدنه `{ subscription }` (خروجی `PushSubscription.toJSON()`؛ endpoint فقط https). بدون VAPID پاسخ `503`. |
| `DELETE /api/push/subscription` | بدنه `{ endpoint }`؛ فقط اشتراک خود کاربر حذف می‌شود. |
| `GET`/`PUT /api/push/preferences` | `{ preferences: { actions, deadlines, projects, meetings, hr, vault } }` (بولین؛ کلید ناشناخته نادیده گرفته می‌شود). |
| `POST /api/push/test` | اعلان آزمایشی به دستگاه‌های خود کاربر؛ بدون دستگاه فعال `404`. |

اشتراک‌هایی که سرویس Push برایشان `404/410` برمی‌گرداند خودکار حذف می‌شوند. اعلان‌ها پس از هر ذخیرهٔ موفق (`PUT /api/workspace` و API موجودیت‌ها) بدون معطل کردن پاسخ ارسال می‌شوند.

## API جلسات و گاوصندوق اعتبارنامه‌ها (بخش‌های ۱۲ و ۱۳ PRD)

| موجودیت | فهرست / ساخت | خواندن / ویرایش / حذف / عملیات ویژه |
| --- | --- | --- |
| جلسات (تیمی و پروژه‌ای) | `GET`/`POST /api/meetings` | `GET`/`PATCH`/`DELETE /api/meetings/{id}` |
| اعتبارنامه‌های گاوصندوق | `GET`/`POST /api/vault` | `GET`/`PATCH`/`DELETE /api/vault/{id}` و `POST /api/vault/{id}/reveal` |
| تخصیص دسترسی نفر‌به‌نفر | `GET`/`POST /api/vault/grants` | `DELETE /api/vault/grants/{id}` |

قواعد کلیدی:
- رمزهای گاوصندوق سمت سرور با `AES-256-GCM` رمزنگاری می‌شوند (فقط با `VAULT_ENCRYPTION_KEY`؛ بدون آن همهٔ مسیرهای `/api/vault` پاسخ `503` می‌دهند و کلید جایگزین یا پیش‌فرضی وجود ندارد) و در `GET /api/workspace` یا `GET /api/vault` هرگز ارسال نمی‌شوند (`secretCiphertext: ""`).
- رمزگشایی در `POST /api/vault/{id}/reveal` صرفاً برای مدیر سامانه یا همکاری که در `vaultGrants` به همان اعتبارنامه دسترسی صریح دارد مجاز است (عضویت در پروژه به‌تنهایی دسترسی نمی‌دهد).
- ساخت/ویرایش جلسهٔ تیمی فقط برای `admin` است؛ برای جلسهٔ آنلاین لینک و برای مهمان تایپی نام + توضیح هویت اجباری است.
