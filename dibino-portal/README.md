# پورتال مدیریت پروژه‌ها

برنامه با Next.js، React 19 و TypeScript (`strict: true`) ساخته شده و شامل ورود امن کاربر، API سمت سرور، آداپتور آماده برای اتصال به API/دیتابیس کارفرما، تقویم کامل شمسی، محافظت XSS، ESLint و تست خودکار است.

## راه‌اندازی سریع (ویندوز / لینوکس / مک)

پیش‌نیاز: Node.js نسخهٔ ۲۰.۹ یا بالاتر.

1. فایل `.env.local.example` را کپی کنید و نام آن را به `.env.local` تغییر دهید (و رمز عبور و `AUTH_SESSION_SECRET` را عوض کنید).
2. در پوشهٔ پروژه ترمینال (PowerShell) باز کنید و اجرا کنید:

```powershell
npm.cmd install
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run dev
```

3. برنامه را در `http://127.0.0.1:3000` باز کنید و وارد شوید.

## اتصال به API و دیتابیس کارفرما

در حالت پیش‌فرض (`STORAGE_MODE=file`)، داده‌ها روی سرور در `data/workspace.json` ذخیره می‌شوند (و دیگر محدود به مرورگر یک کاربر نیستند).

برای اتصال مستقیم به بک‌اند/دیتابیس کارفرما بدون تغییر یک خط کد در رابط کاربری:
1. کارفرما دو اندپوینت `GET /workspace` و `PUT /workspace` را روی API خود فراهم می‌کند.
2. در `.env.local` مقادیر زیر را تنظیم کنید:

```env
STORAGE_MODE=remote-api
WORKSPACE_API_URL=https://api.example.com
WORKSPACE_API_TOKEN=your-bearer-token
```

3. برنامه را build و اجرا کنید:

```powershell
npm.cmd run build
npm.cmd run start
```
