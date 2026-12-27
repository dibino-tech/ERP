import { sanitizePlainText } from './sanitize';

export const ALL_PERMISSIONS = [
  'projects.view_all',
  'projects.edit_own',
  'projects.edit_all',
  'projects.delete',
  'projects.reorder',
  'customers.edit',
  'customers.delete',
  'members.manage',
  'roles.manage',
  'hr.self',
  'hr.view_team',
  'hr.manage',
  'payslips.manage',
  'vault.manage',
  'meetings.manage_team',
  'settings.manage',
  'mcp.manage',
  'taraz.manage',
  'notifications.admin',
] as const;

export type PermissionKey = (typeof ALL_PERMISSIONS)[number];

const PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);

export const WRITE_PERMISSIONS: readonly PermissionKey[] = [
  'projects.edit_own',
  'projects.edit_all',
  'projects.delete',
  'projects.reorder',
  'customers.edit',
  'customers.delete',
  'members.manage',
  'roles.manage',
  'hr.self',
  'hr.manage',
  'payslips.manage',
  'vault.manage',
  'meetings.manage_team',
  'settings.manage',
  'mcp.manage',
  'taraz.manage',
];

const WRITE_PERMISSION_SET = new Set<PermissionKey>(WRITE_PERMISSIONS);

/** مجوزهای پیش‌فرض نقش‌های عادی تیم (معادل دسترسی کاربری قبلی برای تداوم کار اعضای فعلی). */
export const DEFAULT_MEMBER_PERMISSIONS: readonly PermissionKey[] = [
  'projects.edit_own',
  'customers.edit',
  'hr.self',
];

export interface PermissionItemMeta {
  key: PermissionKey;
  label: string;
  description: string;
}

export interface PermissionGroupMeta {
  id: string;
  title: string;
  description: string;
  highlight?: boolean;
  items: PermissionItemMeta[];
}

export const PERMISSION_GROUPS: readonly PermissionGroupMeta[] = [
  {
    id: 'projects',
    title: 'پروژه‌ها و اقدامات',
    description: 'مشاهده، ویرایش، حذف و مرتب‌سازی پروژه‌ها، اقدامات و پالس‌های هفتگی',
    items: [
      {
        key: 'projects.view_all',
        label: 'مشاهده همه پروژه‌های تیم',
        description: 'نمایش تمام پروژه‌ها، مایلستون‌ها، اقدامات و پالس‌ها (بدون آن فقط پروژه‌ها و اقدامات خود فرد نمایش داده می‌شود)',
      },
      {
        key: 'projects.edit_own',
        label: 'ایجاد و ویرایش پروژه‌ها و اقدامات خود',
        description: 'ساخت پروژه با مالکیت/مدیریت فنی خود، ویرایش پروژه‌های خود، اقدامات محول‌شده و پالس پروژه‌های خود',
      },
      {
        key: 'projects.edit_all',
        label: 'ویرایش همه پروژه‌ها و اقدامات تیم',
        description: 'ویرایش جزئیات، اقدامات و پالس تمام پروژه‌های تیم حتی بدون مالکیت پروژه',
      },
      {
        key: 'projects.delete',
        label: 'حذف پروژه',
        description: 'حذف کامل پروژه و پالس‌های وابسته به آن',
      },
      {
        key: 'projects.reorder',
        label: 'تغییر ترتیب دستی پروژه‌ها',
        description: 'جابه‌جایی ترتیب نمایش پروژه‌ها در فهرست (Drag & Drop)',
      },
    ],
  },
  {
    id: 'customers',
    title: 'مشتریان',
    description: 'ثبت، ویرایش و حذف اطلاعات مشتریان',
    items: [
      {
        key: 'customers.edit',
        label: 'افزودن و ویرایش مشتریان',
        description: 'ثبت مشتری جدید و ویرایش اطلاعات مشتریان موجود',
      },
      {
        key: 'customers.delete',
        label: 'حذف مشتری',
        description: 'حذف مشتریانی که پروژه متصل ندارند',
      },
    ],
  },
  {
    id: 'members',
    title: 'اعضا و نقش‌ها',
    description: 'مدیریت پرونده همکاران، رمز عبور ورود و تعریف نقش‌ها',
    items: [
      {
        key: 'members.manage',
        label: 'مدیریت اعضا و رمز عبور',
        description: 'افزودن، ویرایش کامل پرونده، تغییر نقش، برنامه کاری، وضعیت همکاری و تعیین رمز عبور اعضا',
      },
      {
        key: 'roles.manage',
        label: 'مدیریت نقش‌ها و مجوزها',
        description: 'ساخت، ویرایش و حذف نقش‌ها و تنظیم تیک مجوزهای هر نقش در تنظیمات',
      },
    ],
  },
  {
    id: 'hr',
    title: 'منابع انسانی و حضور و غیاب',
    description: 'تردد روزانه، مرخصی، اصلاح تردد و نمای تیمی',
    items: [
      {
        key: 'hr.self',
        label: 'ثبت تردد، مرخصی و پروفایل شخصی',
        description: 'ثبت ورود و خروج روزانه، گزارش پایان روز، درخواست مرخصی/اصلاح تردد و ویرایش ایمیل/تلفن/ظرفیت شخصی',
      },
      {
        key: 'hr.view_team',
        label: 'مشاهده نمای تیمی (داشبورد، گزارش‌ها، تقویم و HR)',
        description: 'مشاهده تب تیم در منابع انسانی و نمای کامل تیمی در داشبورد، گزارش‌ها و تقویم یکپارچه',
      },
      {
        key: 'hr.manage',
        label: 'تایید مرخصی و مدیریت تردد تیم',
        description: 'تایید یا رد درخواست‌های مرخصی و اصلاح تردد، ویرایش مستقیم تردد همکاران و حذف روز کاری',
      },
    ],
  },
  {
    id: 'payslips',
    title: 'فیش حقوقی',
    description: 'دسترسی مستقل مدیریت فیش‌های حقوقی و رسیدهای پرداخت',
    highlight: true,
    items: [
      {
        key: 'payslips.manage',
        label: 'مدیریت و انتشار فیش حقوقی',
        description: 'مشاهده فیش حقوقی همه همکاران، ثبت یادداشت مدیر، بارگذاری/حذف رسید و انتشار یا لغو انتشار فیش حقوقی (هر عضو همیشه فیش منتشرشدهٔ خودش را می‌بیند)',
      },
    ],
  },
  {
    id: 'vault',
    title: 'گاوصندوق اعتبارنامه‌ها',
    description: 'مدیریت رمزها و تخصیص دسترسی فردبه‌فرد',
    items: [
      {
        key: 'vault.manage',
        label: 'مدیریت گاوصندوق و تخصیص دسترسی',
        description: 'مشاهده، ساخت، ویرایش و حذف همه اعتبارنامه‌ها و اعطا یا لغو دسترسی فردبه‌فرد (بدون آن فقط اعتبارنامه‌های تخصیص‌یافته به خود فرد دیده می‌شود)',
      },
    ],
  },
  {
    id: 'meetings',
    title: 'جلسات',
    description: 'جلسات تیمی و مدیریت سری جلسات تکرارشونده',
    items: [
      {
        key: 'meetings.manage_team',
        label: 'مدیریت جلسات تیمی و تکرارشونده',
        description: 'ساخت، ویرایش و حذف جلسات تیمی، مدیریت جلسات همه پروژه‌ها و توقف سری جلسات تکرارشونده',
      },
    ],
  },
  {
    id: 'settings',
    title: 'تنظیمات و یکپارچه‌سازی‌ها',
    description: 'پیکربندی سامانه، کلیدهای MCP، اتصال تراز و اعلان‌های مدیریتی',
    items: [
      {
        key: 'settings.manage',
        label: 'تنظیمات فضای کاری، برچسب‌ها و ماژول‌ها',
        description: 'ویرایش مشخصات فضای کاری، برچسب‌ها، رنگ تب‌ها، تنظیمات منابع انسانی و ماژول‌ها',
      },
      {
        key: 'mcp.manage',
        label: 'مدیریت کلیدهای MCP',
        description: 'مشاهده، ساخت و ابطال کلیدهای دسترسی MCP',
      },
      {
        key: 'taraz.manage',
        label: 'مدیریت اتصال تراز',
        description: 'اتصال و قطع اتصال OAuth تراز و تطبیق همکاران با پرسنل تراز',
      },
      {
        key: 'notifications.admin',
        label: 'دریافت اعلان‌های مدیریتی',
        description: 'دریافت اعلان‌های مدیریتی (مانند ثبت درخواست مرخصی یا اصلاح تردد همکاران)',
      },
    ],
  },
];

export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
  permissions: PermissionKey[];
  /** نقش سیستمی قفل‌شده («مدیر»): همیشه همه مجوزها را دارد و قابل حذف یا محدودسازی نیست. */
  isSystemAdmin?: boolean;
}

export const SYSTEM_ADMIN_ROLE_ID = 'role-admin';
export const SYSTEM_ADMIN_ROLE_NAME = 'مدیر';

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === 'string' && PERMISSION_SET.has(value);
}

export function normalizePermissionList(value: unknown): PermissionKey[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<PermissionKey>();
  for (const item of value) {
    if (isPermissionKey(item)) seen.add(item);
  }
  return ALL_PERMISSIONS.filter((p) => seen.has(p));
}

export function createSystemAdminRole(): RoleDefinition {
  return {
    id: SYSTEM_ADMIN_ROLE_ID,
    name: SYSTEM_ADMIN_ROLE_NAME,
    description: 'دسترسی کامل به تمام بخش‌ها و تنظیمات سامانه (نقش سیستمی قفل‌شده)',
    permissions: [...ALL_PERMISSIONS],
    isSystemAdmin: true,
  };
}

export function createDefaultRoles(): RoleDefinition[] {
  const memberPerms = [...DEFAULT_MEMBER_PERMISSIONS];
  return [
    createSystemAdminRole(),
    {
      id: 'role-pm',
      name: 'مدیر پروژه',
      description: 'مدیریت پروژه‌ها و اقدامات خود، مشتریان و تردد/مرخصی شخصی',
      permissions: [...memberPerms],
    },
    {
      id: 'role-tech-lead',
      name: 'مدیر فنی',
      description: 'مدیریت فنی پروژه‌های خود، مشتریان و تردد/مرخصی شخصی',
      permissions: [...memberPerms],
    },
    {
      id: 'role-developer',
      name: 'برنامه‌نویس',
      description: 'انجام اقدامات و پروژه‌های محول‌شده و ثبت تردد/مرخصی شخصی',
      permissions: [...memberPerms],
    },
    {
      id: 'role-designer',
      name: 'طراح UI/UX',
      description: 'انجام اقدامات طراحی و ثبت تردد/مرخصی شخصی',
      permissions: [...memberPerms],
    },
    {
      id: 'role-analyst',
      name: 'تحلیلگر',
      description: 'تحلیل و پیگیری اقدامات محول‌شده و ثبت تردد/مرخصی شخصی',
      permissions: [...memberPerms],
    },
    {
      id: 'role-qa',
      name: 'تست و کنترل کیفیت',
      description: 'پیگیری و ثبت نتایج تست و تردد/مرخصی شخصی',
      permissions: [...memberPerms],
    },
    {
      id: 'role-support',
      name: 'پشتیبانی',
      description: 'پیگیری اقدامات پشتیبانی، مشتریان و تردد/مرخصی شخصی',
      permissions: [...memberPerms],
    },
    {
      id: 'role-seo',
      name: 'سئو و محتوا',
      description: 'اقدامات سئو و محتوا و ثبت تردد/مرخصی شخصی',
      permissions: [...memberPerms],
    },
    {
      id: 'role-sales',
      name: 'فروش و ارتباط با مشتری',
      description: 'مدیریت مشتریان، اقدامات فروش و تردد/مرخصی شخصی',
      permissions: [...memberPerms],
    },
  ];
}

export function normalizeRoleKey(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u200c\u200d\u200e\u200f]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** نرمال‌سازی فهرست نقش‌ها با تضمین وجود نقش قفل‌شده «مدیر» و همه مجوزهایش. */
export function normalizeRoles(raw: unknown): RoleDefinition[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createDefaultRoles();
  }
  const seenIds = new Set<string>();
  const out: RoleDefinition[] = [];
  let hasAdmin = false;

  for (let i = 0; i < raw.length && out.length < 100; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const rawId = sanitizePlainText(rec.id, 100);
    const isAdminRole = rawId === SYSTEM_ADMIN_ROLE_ID || rec.isSystemAdmin === true;
    const id = isAdminRole ? SYSTEM_ADMIN_ROLE_ID : rawId || `role-${i + 1}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    if (isAdminRole) {
      hasAdmin = true;
      const customDesc = sanitizePlainText(rec.description, 300);
      out.unshift({
        id: SYSTEM_ADMIN_ROLE_ID,
        name: SYSTEM_ADMIN_ROLE_NAME,
        description: customDesc || createSystemAdminRole().description,
        permissions: [...ALL_PERMISSIONS],
        isSystemAdmin: true,
      });
      continue;
    }

    const name = sanitizePlainText(rec.name, 100);
    if (!name) continue;
    out.push({
      id,
      name,
      description: sanitizePlainText(rec.description, 300),
      permissions: normalizePermissionList(rec.permissions),
    });
  }

  if (!hasAdmin) {
    out.unshift(createSystemAdminRole());
  }
  return out;
}

export function findRoleById(roles: RoleDefinition[] | undefined, roleId: string | undefined): RoleDefinition | null {
  if (!roles || !roleId) return null;
  return roles.find((r) => r.id === roleId) ?? null;
}

export function findRoleByName(roles: RoleDefinition[] | undefined, name: string | undefined): RoleDefinition | null {
  const key = normalizeRoleKey(name);
  if (!roles || !key) return null;
  return roles.find((r) => normalizeRoleKey(r.name) === key) ?? null;
}

export function hasAnyWritePermission(permissions: readonly PermissionKey[]): boolean {
  return permissions.some((p) => WRITE_PERMISSION_SET.has(p));
}

export interface PermissionSubject {
  role?: 'admin' | 'editor' | 'viewer';
  roleId?: string;
  permissions?: readonly PermissionKey[];
}

export function userPermissions(user: PermissionSubject | null | undefined): Set<PermissionKey> {
  if (!user) return new Set();
  if (user.roleId === SYSTEM_ADMIN_ROLE_ID) return new Set(ALL_PERMISSIONS);
  if (Array.isArray(user.permissions)) return new Set(user.permissions);
  if (user.role === 'admin') return new Set(ALL_PERMISSIONS);
  if (user.role === 'editor') return new Set(DEFAULT_MEMBER_PERMISSIONS);
  return new Set();
}

export function hasPermission(user: PermissionSubject | null | undefined, permission: PermissionKey): boolean {
  return userPermissions(user).has(permission);
}

export function hasAnyPermission(user: PermissionSubject | null | undefined, permissions: readonly PermissionKey[]): boolean {
  const set = userPermissions(user);
  return permissions.some((p) => set.has(p));
}

export function isSystemAdmin(user: PermissionSubject | null | undefined): boolean {
  if (!user) return false;
  if (user.roleId === SYSTEM_ADMIN_ROLE_ID) return true;
  if (Array.isArray(user.permissions)) {
    return ALL_PERMISSIONS.every((p) => user.permissions!.includes(p));
  }
  return user.role === 'admin';
}

export function canUserWrite(user: PermissionSubject | null | undefined): boolean {
  const set = userPermissions(user);
  for (const p of WRITE_PERMISSIONS) {
    if (set.has(p)) return true;
  }
  return false;
}

export function createRoleId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `role-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `role-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
