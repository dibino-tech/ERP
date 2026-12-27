import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { canUserWrite } from '../src/roles';
import type { AuthUser, UserRole } from '../src/types';
import { isPasswordHash, safeEqual, verifyPasswordHash } from './passwords';
import { SessionStoreError, isSessionRevoked, revokeSession } from './session-store';

export { SessionStoreError };

export const SESSION_COOKIE_NAME = 'portal_session';
/** پیش‌فرض اعتبار نشست کاربر: ۹۰ روز (۳ ماه). با AUTH_SESSION_TTL_DAYS قابل تغییر است. */
export const DEFAULT_SESSION_TTL_DAYS = 90;
const DAY_SECONDS = 24 * 60 * 60;
/** سقف مجاز برای AUTH_SESSION_TTL_DAYS (یک سال). */
const MAX_SESSION_TTL_DAYS = 365;

/**
 * اعتبار نشست مرورگر و توکن امضاشده به ثانیه.
 * AUTH_SESSION_TTL_DAYS اختیاری است (عدد روز، مثلاً 30 یا 90)؛ مقدار نامعتبر نادیده گرفته و پیش‌فرض ۹۰ روز استفاده می‌شود.
 */
export function getSessionTtlSeconds(): number {
  const raw = process.env.AUTH_SESSION_TTL_DAYS?.trim();
  let days = DEFAULT_SESSION_TTL_DAYS;
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0 && n <= MAX_SESSION_TTL_DAYS) days = n;
    else warnOnce('ttl', 'AUTH_SESSION_TTL_DAYS="' + raw + '" is invalid; using default ' + DEFAULT_SESSION_TTL_DAYS + ' days.');
  }
  return Math.round(days * DAY_SECONDS);
}

/** @deprecated از getSessionTtlSeconds() استفاده کنید (پیش‌فرض ۹۰ روز). */
export const SESSION_TTL_SECONDS = DEFAULT_SESSION_TTL_DAYS * DAY_SECONDS;

/**
 * اعتبار توکن‌های سرویس MCP (تبدیل کلید MCP به نشست). عمداً کوتاه می‌ماند تا
 * باطل کردن کلید MCP حداکثر ظرف ۱۲ ساعت اثر کند؛ به نشست مرورگر کاربران ربطی ندارد.
 */
export const MCP_SESSION_TTL_SECONDS = 60 * 60 * 12;

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'مدیر سامانه',
  editor: 'ویرایشگر',
  viewer: 'فقط مشاهده',
};

/** نقش‌های قدیمی که فقط متن نمایشی بودند. */
const LEGACY_ROLE_MAP: Record<string, UserRole> = {
  'مدیر سامانه': 'admin',
  'مدیر': 'admin',
  'ویرایشگر': 'editor',
  'فقط مشاهده': 'viewer',
};

interface ConfiguredUser extends AuthUser {
  password?: string;
  passwordHash?: string;
}

const warned = new Set<string>();
function warnOnce(key: string, message: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[auth] ${message}`);
}

function getSessionSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) {
    if (secret.length < 32) warnOnce('secret', 'AUTH_SESSION_SECRET is shorter than 32 characters; use a longer random value.');
    return secret;
  }
  // هیچ کلید پیش‌فرض داخل کد نیست؛ بدون کلید معتبر هیچ نشستی امضا یا پذیرفته نمی‌شود.
  throw new Error('AUTH_SESSION_SECRET must be set (min 16, recommended 32+ chars).');
}

export function isDevFallbackEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.AUTH_DEV_FALLBACK === '1';
}

export function resolveRole(raw: unknown, username: string): UserRole {
  const value = String(raw ?? '').trim();
  if (value === 'admin' || value === 'editor' || value === 'viewer') return value;
  const legacy = LEGACY_ROLE_MAP[value];
  if (legacy) {
    warnOnce(`role:${username}`, `user "${username}" uses legacy role label "${value}"; mapped to "${legacy}". Use role: admin|editor|viewer.`);
    return legacy;
  }
  warnOnce(`role:${username}`, `user "${username}" has unknown role "${value}"; treated as read-only viewer.`);
  return 'viewer';
}

export function parseConfiguredUsers(raw: string | undefined): ConfiguredUser[] {
  if (!raw?.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('PORTAL_USERS_JSON is not valid JSON.');
  }
  if (!Array.isArray(parsed)) throw new Error('PORTAL_USERS_JSON must be a JSON array.');
  return parsed
    .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object'))
    .map((u) => {
      const username = String(u.username ?? '').trim();
      const role = resolveRole(u.role, username);
      return {
        username,
        displayName: String(u.displayName ?? username).trim() || username,
        role,
        roleLabel: String(u.roleLabel ?? '').trim() || ROLE_LABELS[role],
        memberId: typeof u.memberId === 'string' && u.memberId.trim() ? u.memberId.trim().slice(0, 100) : undefined,
        password: typeof u.password === 'string' ? u.password : undefined,
        passwordHash: typeof u.passwordHash === 'string' ? u.passwordHash : undefined,
      };
    })
    .filter((u) => u.username && (u.password || u.passwordHash));
}

function getConfiguredUsers(): ConfiguredUser[] {
  const users = parseConfiguredUsers(process.env.PORTAL_USERS_JSON);
  if (users.length) return users;
  if (isDevFallbackEnabled()) {
    return [
      {
        username: 'admin',
        displayName: 'مدیر محیط توسعه',
        role: 'admin',
        roleLabel: ROLE_LABELS.admin,
        password: 'ChangeMe@1405',
      },
    ];
  }
  throw new Error('PORTAL_USERS_JSON must be configured (or AUTH_DEV_FALLBACK=1 in development).');
}

// برای جلوگیری از افشای وجود نام کاربری با زمان پاسخ.
const DUMMY_HASH = 'scrypt:16384:8:1:AAAAAAAAAAAAAAAAAAAAAA==:' + Buffer.alloc(64).toString('base64');

export function verifyCredentials(username: string, password: string): AuthUser | null {
  const users = getConfiguredUsers();
  const target = users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
  if (!target) {
    verifyPasswordHash(password, DUMMY_HASH);
    return null;
  }
  let ok = false;
  if (target.passwordHash) {
    if (!isPasswordHash(target.passwordHash)) {
      warnOnce(`hash:${target.username}`, `user "${target.username}" has an invalid passwordHash format.`);
      return null;
    }
    ok = verifyPasswordHash(password, target.passwordHash);
  } else if (target.password) {
    warnOnce(
      `plain:${target.username}`,
      `user "${target.username}" uses a plain-text password; replace it with passwordHash (npm run hash-password).`,
    );
    ok = safeEqual(target.password, password);
  }
  if (!ok) return null;
  return publicUser(target);
}

/**
 * ورود: اول کاربران PORTAL_USERS_JSON، بعد اعضای تیم که در فرم اعضا برایشان رمز تعیین شده.
 * کاربران env همیشه اولویت دارند.
 */
export async function verifyLogin(username: string, password: string): Promise<AuthUser | null> {
  let envUsers: ConfiguredUser[] = [];
  try {
    envUsers = getConfiguredUsers();
  } catch (error) {
    // بدون کاربران env، ورود فقط از طریق اعضای تیم ممکن است.
    if (process.env.PORTAL_USERS_JSON?.trim() && !isDevFallbackEnabled()) throw error;
  }

  const key = username.trim().toLowerCase();
  const envTarget = envUsers.find((u) => u.username.toLowerCase() === key);
  if (envTarget) {
    let ok = false;
    if (envTarget.passwordHash) {
      if (!isPasswordHash(envTarget.passwordHash)) {
        warnOnce(`hash:${envTarget.username}`, `user "${envTarget.username}" has an invalid passwordHash format.`);
        return null;
      }
      ok = verifyPasswordHash(password, envTarget.passwordHash);
    } else if (envTarget.password) {
      warnOnce(
        `plain:${envTarget.username}`,
        `user "${envTarget.username}" uses a plain-text password; replace it with passwordHash (npm run hash-password).`,
      );
      ok = safeEqual(envTarget.password, password);
    }
    return ok ? publicUser(envTarget) : null;
  }

  const { getWorkspaceRepository } = await import('./storage');
  const { verifyMemberCredentials } = await import('./member-credentials');
  try {
    const ws = await getWorkspaceRepository().read();
    const memberUser = verifyMemberCredentials(ws.members, username, password, ws.roles);
    if (memberUser) return memberUser;
  } catch (error) {
    console.error('[auth] member credential lookup failed', error);
  }
  verifyPasswordHash(password, DUMMY_HASH);
  return null;
}

function publicUser(u: AuthUser): AuthUser {
  const out: AuthUser = { username: u.username, displayName: u.displayName, role: u.role, roleLabel: u.roleLabel };
  if (u.memberId) out.memberId = u.memberId;
  return out;
}

interface TokenPayload extends AuthUser {
  sid: string;
  exp: number;
}

function sign(encoded: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
}

export function createSessionToken(user: AuthUser, ttlSeconds: number = getSessionTtlSeconds()): string {
  const payload: TokenPayload = {
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    roleLabel: user.roleLabel,
    ...(user.memberId ? { memberId: user.memberId } : {}),
    sid: crypto.randomBytes(16).toString('base64url'),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${encoded}.${sign(encoded)}`;
}

function decodeToken(token: string | undefined): TokenPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts as [string, string];
  if (!encoded || !sig) return null;
  const expected = sign(encoded);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!parsed.sid || typeof parsed.sid !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function verifySessionToken(token: string | undefined): Promise<AuthUser | null> {
  const parsed = decodeToken(token);
  if (!parsed) return null;
  if (await isSessionRevoked(parsed.sid)) return null;
  const role = resolveRole(parsed.role, parsed.username);
  return publicUser({
    username: parsed.username,
    displayName: parsed.displayName,
    role,
    roleLabel: parsed.roleLabel || ROLE_LABELS[role],
    memberId: typeof parsed.memberId === 'string' ? parsed.memberId : undefined,
  });
}

/** ابطال سمت سرور برای خروج. */
export async function revokeSessionToken(token: string | undefined): Promise<void> {
  const parsed = decodeToken(token);
  if (parsed) await revokeSession(parsed.sid, parsed.exp);
}

export async function getRequestUser(request: NextRequest): Promise<AuthUser | null> {
  return verifySessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value);
}

export function canEdit(user: AuthUser): boolean {
  return canUserWrite(user);
}
