# Dibino ERP MCP

Separate Node service exposing the ERP portal as an MCP server (Streamable HTTP, `POST/GET/DELETE /mcp`, `GET /health`).
It calls the portal's existing `/api/*` routes over HTTP, so every ERP rule (roles, scoping, validation, push notifications) applies unchanged.
**The portal app itself is not modified.** Deploy as its own app (`Dockerfile.mcp`, port 3200); merging this folder does not affect the portal build.

## Auth
The MCP logs in to the portal with `POST /api/auth/login` and forwards the `portal_session` cookie (cached ~11h, re-login on 401).
Credentials come from the connector's `Authorization` header on each MCP request:

| Header | Meaning |
|---|---|
| `Basic base64(username:password)` | log in as that ERP user (per-user permissions) |
| `Bearer <MCP_ACCESS_KEY>` | optional service-account mode: log in as `MCP_ERP_USERNAME`/`MCP_ERP_PASSWORD` |
| `Bearer <portal_session token>` | use an existing signed portal session token (12h) |

## Env
| Var | |
|---|---|
| `ERP_BASE_URL` | required, portal origin without `/api` (e.g. `https://team.dibino.tech`) |
| `MCP_PORT` (3200), `MCP_HOST` (0.0.0.0 in Docker), `MCP_CORS_ORIGIN` (*) | |
| `MCP_ACCESS_KEY` (>=24 chars), `MCP_ERP_USERNAME`, `MCP_ERP_PASSWORD` | optional service-account mode |

## Tools (41)
Read: `me`, `dashboard`, `projects_list`, `project_get`, `actions_list`, `action_get`, `milestones_list`, `meetings_list`, `meeting_get`, `members_list`, `member_get`, `customers_list`, `customer_get`, `pulses_list`, `attendance_list`, `leaves_list`, `corrections_list`, `vault_list` (metadata only), `vault_grants_list`, `calendar_events`.
Write: `project_create/update`, `projects_reorder`, `action_create/update/delete`, `milestone_create/update/delete`, `meeting_create/update/delete`, `member_create/update`, `customer_create/update`, `pulse_create/update`, `leave_create`, `leave_review`, `correction_review`.
Deliberately absent: vault secret reveal/writes, passwords/access levels, project deletion, push endpoints, raw workspace PUT.

## Local
```
cd mcp && npm ci && npm run build
ERP_BASE_URL=http://127.0.0.1:3000 MCP_PORT=3200 node dist/main.js
```

## کلید MCP (پیشنهادی)

به‌جای نام کاربری و رمز، از **تنظیمات ← MCP** در پورتال (فقط مدیر سامانه) یک کلید بسازید. کلید فقط یک‌بار نمایش داده می‌شود.

- آدرس: `https://team.dibino.tech/mcp`
- هدر: `Authorization: Bearer erp_mcp_...`

کلید با دسترسی همان کاربری کار می‌کند که آن را ساخته و هر لحظه از همان صفحه قابل ابطال است (حداکثر یک دقیقه بعد اعمال می‌شود).
در دیتابیس فقط هش کلید ذخیره می‌شود. سرویس MCP کلید را با `POST /api/mcp-keys/verify` در پورتال بررسی می‌کند و توکن نشست همان کاربر را می‌گیرد؛ env مشترک جدیدی لازم نیست.
روش‌های قبلی (Basic با نام کاربری و رمز، `MCP_ACCESS_KEY`) همچنان کار می‌کنند.

## ترتیب دستی پروژه‌ها

`projects_reorder` با `{ projectIds: string[] }` (شناسه یا کد پروژه، به ترتیب دلخواه از بالا) ترتیب دستی پروژه‌ها را عوض می‌کند؛ همان فیلد `order` که درگ‌اند‌دراپ صفحهٔ پروژه‌ها ذخیره می‌کند، از طریق `POST /api/projects/reorder` در پورتال (فقط مدیر سامانه).
اگر همهٔ پروژه‌ها فهرست شوند دقیقاً همان ترتیب اعمال می‌شود؛ اگر فقط بخشی فهرست شود (مثلاً بدون بایگانی‌ها)، همان‌ها در جایگاه‌های فعلی خودشان جابه‌جا می‌شوند و بقیه سر جایشان می‌مانند.
`projects_list` بر اساس ترتیب دستی مرتب است و `order` را برمی‌گرداند؛ `project_get` و `project_update` هم `order` را دارند.
