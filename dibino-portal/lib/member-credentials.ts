import {
  ALL_PERMISSIONS,
  createDefaultRoles,
  DEFAULT_MEMBER_PERMISSIONS,
  findRoleById,
  findRoleByName,
  hasAnyWritePermission,
} from '../src/roles';
import type { PermissionKey, RoleDefinition } from '../src/roles';
import type { AuthUser, UserRole, WorkspaceMember } from '../src/types';
import { hashPassword, isPasswordHash, verifyPasswordHash } from './passwords';

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'مدیر سامانه',
  editor: 'ویرایشگر',
  viewer: 'فقط مشاهده',
};

export const MIN_MEMBER_PASSWORD_LENGTH = 8;

export class MemberCredentialError extends Error {
  constructor(message: string) {
    super(message);
  }
}

/** رمزهای متنی ارسالی از کلاینت (فقط برای تعیین/تغییر؛ ذخیره نمی‌شوند). */
export function extractMemberPasswords(rawWorkspace: unknown): Map<string, string> {
  const out = new Map<string, string>();
  if (!rawWorkspace || typeof rawWorkspace !== 'object') return out;
  const members = (rawWorkspace as { members?: unknown }).members;
  if (!Array.isArray(members)) return out;
  for (const item of members) {
    if (!item || typeof item !== 'object') continue;
    const id = String((item as { id?: unknown }).id ?? '').trim();
    const password = (item as { password?: unknown }).password;
    if (!id || typeof password !== 'string' || password.length === 0) continue;
    out.set(id, password);
  }
  return out;
}

/** رمز متنی از بدنهٔ تک‌موجودیت (POST/PATCH /api/members). */
export function extractPasswordFromEntity(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const password = (data as { password?: unknown }).password;
  return typeof password === 'string' && password.length > 0 ? password : undefined;
}

function loginUsername(member: WorkspaceMember): string {
  return (member.username || member.email || '').trim();
}

/**
 * هش رمز را از نسخهٔ ذخیره‌شده نگه می‌دارد یا با رمز تازه جایگزین می‌کند.
 * passwordHash ارسالی از کلاینت هرگز پذیرفته نمی‌شود.
 */
export function applyMemberCredentials(
  incoming: WorkspaceMember[],
  previous: WorkspaceMember[],
  passwords: Map<string, string>,
): WorkspaceMember[] {
  const prevById = new Map(previous.map((m) => [m.id, m]));
  const next = incoming.map((m) => {
    const prev = prevById.get(m.id);
    const plain = passwords.get(m.id);
    let passwordHash = prev?.passwordHash && isPasswordHash(prev.passwordHash) ? prev.passwordHash : undefined;

    if (plain !== undefined) {
      if (plain.length < MIN_MEMBER_PASSWORD_LENGTH) {
        throw new MemberCredentialError(`رمز عبور «${m.name || m.id}» باید حداقل ${MIN_MEMBER_PASSWORD_LENGTH} نویسه باشد.`);
      }
      passwordHash = hashPassword(plain);
    }

    let username = m.username.trim();
    if (passwordHash && !username) {
      username = (m.email || prev?.username || '').trim();
    }
    if (plain !== undefined && !username) {
      throw new MemberCredentialError(`برای «${m.name || m.id}» نام کاربری یا ایمیل لازم است تا بتواند وارد شود.`);
    }

    const member: WorkspaceMember = {
      ...m,
      username,
    };
    if (passwordHash) member.passwordHash = passwordHash;
    else delete member.passwordHash;
    delete member.password;
    return member;
  });

  // یکتایی نام کاربری بین اعضای باقی‌مانده + به‌روزشده (حذف‌شده‌ها آزاد می‌شوند).
  const others = previous.filter((p) => !next.some((n) => n.id === p.id));
  const seen = new Map<string, string>();
  for (const m of [...others, ...next]) {
    if (!m.passwordHash || !m.username) continue;
    const key = m.username.toLowerCase();
    const other = seen.get(key);
    if (other && other !== m.id) {
      throw new MemberCredentialError(`نام کاربری «${m.username}» برای بیش از یک عضو تکرار شده است.`);
    }
    seen.set(key, m.id);
  }

  return next;
}

/** حذف رمز و هش قبل از ارسال به کلاینت. */
export function redactMemberSecrets(member: WorkspaceMember): WorkspaceMember {
  const rest = { ...member };
  delete rest.passwordHash;
  delete rest.password;
  return rest;
}

export function redactWorkspaceMembers<T extends { members: WorkspaceMember[] }>(workspace: T): T {
  return {
    ...workspace,
    members: workspace.members.map(redactMemberSecrets),
  };
}

export function authUserFromMember(member: WorkspaceMember, roles?: RoleDefinition[]): AuthUser {
  const effectiveRoles = roles && roles.length > 0 ? roles : createDefaultRoles();
  const roleDef = findRoleById(effectiveRoles, member.roleId) ?? findRoleByName(effectiveRoles, member.title);
  if (roleDef) {
    const perms: PermissionKey[] = roleDef.isSystemAdmin ? [...ALL_PERMISSIONS] : [...roleDef.permissions];
    const role: UserRole = roleDef.isSystemAdmin ? 'admin' : hasAnyWritePermission(perms) ? 'editor' : 'viewer';
    return {
      username: loginUsername(member),
      displayName: member.name,
      role,
      roleId: roleDef.id,
      roleLabel: roleDef.name,
      permissions: perms,
      memberId: member.id,
    };
  }
  return {
    username: loginUsername(member),
    displayName: member.name,
    role: 'editor',
    roleLabel: member.title || ROLE_LABELS.editor,
    permissions: [...DEFAULT_MEMBER_PERMISSIONS],
    memberId: member.id,
  };
}

/** ورود با حساب تعریف‌شده روی عضو تیم (پس از بررسی کاربران env). */
export function verifyMemberCredentials(
  members: WorkspaceMember[],
  username: string,
  password: string,
  roles?: RoleDefinition[],
): AuthUser | null {
  const key = username.trim().toLowerCase();
  if (!key) return null;
  const target = members.find((m) => {
    if (!m.active || !m.passwordHash || !isPasswordHash(m.passwordHash)) return false;
    const uname = loginUsername(m).toLowerCase();
    return Boolean(uname) && uname === key;
  });
  if (!target?.passwordHash) return null;
  if (!verifyPasswordHash(password, target.passwordHash)) return null;
  return authUserFromMember(target);
}
