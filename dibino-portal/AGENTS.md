<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# راهنمای پروژه برای توسعه‌دهنده‌ها و ایجنت‌ها

## معماری

- `app/page.tsx` کامپوننت کلاینت است؛ `app/portal-shell.tsx` (JSX ثابت) را رندر می‌کند و بعد از mount، `initPortal()` از `src/main.ts` را صدا می‌زند تا رویدادها و رندر داده‌ها به همان DOM وصل شوند. `initPortal` یک تابع cleanup برمی‌گرداند؛ هر listener روی `document`/`window` باید آنجا پاک شود.
- سرور: `app/api/workspace` (GET/PUT با revision و 409)، `app/api/auth/*`. منطق مشترک در `lib/`.
- داده: `src/types.ts`، `src/workspace-config.ts` (normalize/repair/merge)، `src/workspace-schema.ts` (zod + محدودیت‌ها).

## قواعد

1. هر متن کاربر که در `innerHTML` می‌رود باید از `escapeHtml` رد شود.
2. فرم‌ها از اعتبارسنجی بومی مرورگر استفاده نمی‌کنند؛ `installFormValidation` روی همه `noValidate` می‌گذارد. قواعد را با attributeها بیان کنید (`required`، `type="url"`، `maxlength`، `pattern` + `data-error-pattern`، `data-jalali-date`، `data-after="<name>"`) و خطاهای منطقی (تکراری بودن و ...) را با `setFieldError(form, name, msg)` نشان دهید، نه با toast.
3. هر `<select>` تکی خودکار جست‌وجوپذیر می‌شود (`searchable-select.ts`). برای استثنا `data-native="true"` بگذارید. انتخاب چندتایی برچسب با `createLabelPicker` است؛ `select multiple` نسازید.
4. هیچ دادهٔ نمونه یا hardcode (نام مشتری، کاربر، رمز) وارد کد نشود. کاربرها فقط از env.
5. مرتب‌سازی فقط نمایش را عوض می‌کند؛ ترتیب ذخیره‌شده فقط با drag-and-drop در حالت «دستی» تغییر می‌کند.
6. وضعیت «نیازمند توجه» محاسبه‌ای است (`needsAttention`)، نه یک مقدار ذخیره‌شده.
7. رنگ‌ها از پالت نارنجی/قهوه‌ای برند و اندازهٔ فونت از توکن‌های `--text-*` (حداقل `--text-xs` = 11px) استفاده کنند؛ هر تغییر ظاهری در هر دو تم و موبایل بررسی شود.
8. فایل‌های `.env.local` و `data/` هرگز commit نشوند.

## دستورها

```bash
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

تست‌ها در `tests/` با `node:test` نوشته می‌شوند و از طریق `tsconfig.test.json` کامپایل می‌شوند؛ فایل جدید سرور/کتابخانه را به `include` آن اضافه کنید.
