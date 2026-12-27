import { redactMemberSecrets, redactWorkspaceMembers } from '../lib/member-credentials';
import type { ErpMeeting, VaultAccessGrant, VaultCredential } from './erp-domain';
import type { AttendanceCorrectionRequest, LeaveRequest, WorkDay } from './hr-domain';
import type { ProjectAction } from './project-domain';
import {
  ALL_PERMISSIONS,
  canUserWrite,
  createDefaultRoles,
  DEFAULT_MEMBER_PERMISSIONS,
  findRoleById,
  findRoleByName,
  hasAnyWritePermission,
  hasPermission,
  isSystemAdmin,
  normalizeRoles,
  SYSTEM_ADMIN_ROLE_ID,
  SYSTEM_ADMIN_ROLE_NAME,
  userPermissions,
} from './roles';
import type { PermissionKey, RoleDefinition } from './roles';
import type { AuthUser, PortalProject, UserRole, WorkspaceMember, WorkspacePayload } from './types';
import { normalizeWorkspacePayload } from './workspace-config';

export { hasPermission, isSystemAdmin, userPermissions, canUserWrite };
export type { PermissionKey, RoleDefinition };

export type ProjectAccess = 'full' | 'partial' | 'none';

export interface AccessInfo {
  scope: 'all' | 'own';
  member: WorkspaceMember | null;
  fullProjectIds: string[];
  partialProjectIds: string[];
  permissions: PermissionKey[];
}

export function normalizeIdentity(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u200c\u200d\u200e\u200f]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function resolveMember(user: AuthUser, members: WorkspaceMember[]): WorkspaceMember | null {
  if (user.memberId) {
    const byId = members.find((m) => m.id === user.memberId);
    if (byId) return byId;
  }
  const uname = normalizeIdentity(user.username);
  return (
    members.find((m) => m.username && normalizeIdentity(m.username) === uname) ??
    members.find((m) => normalizeIdentity(m.name) === normalizeIdentity(user.displayName)) ??
    null
  );
}

export function identityKeys(user: AuthUser, members: WorkspaceMember[]): Set<string> {
  const keys = new Set<string>();
  const add = (v: unknown) => {
    const n = normalizeIdentity(v);
    if (n) keys.add(n);
  };
  const member = resolveMember(user, members);
  add(user.memberId);
  add(user.username);
  add(user.displayName);
  if (member) {
    add(member.id);
    add(member.name);
    add(member.username);
  }
  return keys;
}

export const refersTo = (value: unknown, keys: Set<string>): boolean => {
  const n = normalizeIdentity(value);
  return Boolean(n) && keys.has(n);
};

export function projectAccess(project: PortalProject, keys: Set<string>): ProjectAccess {
  if (refersTo(project.owner, keys) || refersTo(project.technicalManager, keys)) return 'full';
  if (project.actions.some((a) => refersTo(a.assigneeId, keys))) return 'partial';
  return 'none';
}

export const isAdmin = (user: AuthUser): boolean => isSystemAdmin(user);

/**
 * محاسبهٔ کاربر مؤثر و مجوزهایش صرفاً بر اساس نقش پویا (workspace.roles) و عضو متناظر.
 * حساب‌هایی که در PORTAL_USERS_JSON مدیر هستند همیشه نقش قفل‌شده «مدیر» را حفظ می‌کنند تا دسترسی قفل نشود.
 */
export function effectiveUser(
  user: AuthUser,
  members: WorkspaceMember[],
  roles?: RoleDefinition[],
): AuthUser {
  const effectiveRoles = roles && roles.length > 0 ? roles : createDefaultRoles();
  const member = resolveMember(user, members);

  if (user.role === 'admin' && !member) {
    return {
      ...user,
      role: 'admin',
      roleId: SYSTEM_ADMIN_ROLE_ID,
      roleLabel: SYSTEM_ADMIN_ROLE_NAME,
      permissions: [...ALL_PERMISSIONS],
    };
  }

  // مدیر تعریف‌شده در env هرگز از طریق تغییر فیلد عضو پایین نمی‌آید
  if (user.role === 'admin' && (!user.roleId || user.roleId === SYSTEM_ADMIN_ROLE_ID)) {
    return {
      ...user,
      role: 'admin',
      roleId: SYSTEM_ADMIN_ROLE_ID,
      roleLabel: SYSTEM_ADMIN_ROLE_NAME,
      permissions: [...ALL_PERMISSIONS],
      ...(member && !user.memberId ? { memberId: member.id } : {}),
    };
  }

  if (member) {
    const roleDef =
      findRoleById(effectiveRoles, member.roleId) ??
      findRoleByName(effectiveRoles, member.title);
    if (roleDef) {
      const perms: PermissionKey[] = roleDef.isSystemAdmin
        ? [...ALL_PERMISSIONS]
        : [...roleDef.permissions];
      const derivedRole: UserRole = roleDef.isSystemAdmin
        ? 'admin'
        : hasAnyWritePermission(perms)
          ? 'editor'
          : 'viewer';
      return {
        ...user,
        role: derivedRole,
        roleId: roleDef.id,
        roleLabel: roleDef.name,
        permissions: perms,
        ...(user.memberId ? {} : { memberId: member.id }),
      };
    }
  }

  if (Array.isArray(user.permissions)) {
    return user;
  }

  if (user.role === 'editor') {
    return {
      ...user,
      permissions: [...DEFAULT_MEMBER_PERMISSIONS],
      ...(member && !user.memberId ? { memberId: member.id } : {}),
    };
  }

  return {
    ...user,
    permissions: [],
    ...(member && !user.memberId ? { memberId: member.id } : {}),
  };
}

export function sanitizeVaultCredentialForClient(cred: VaultCredential): VaultCredential {
  return {
    ...cred,
    hasSecret: Boolean(cred.secretCiphertext || cred.hasSecret),
    secretCiphertext: '',
  };
}

export function preserveVaultSecrets(current: WorkspacePayload, incoming: WorkspacePayload): WorkspacePayload {
  const existingSecrets = new Map((current.vaultCredentials ?? []).map((c) => [c.id, c.secretCiphertext]));
  return {
    ...incoming,
    // متن رمزشده فقط از مسیرهای /api/vault (رمزنگاری سمت سرور) ساخته می‌شود؛ مقدار ورودی نادیده گرفته می‌شود.
    vaultCredentials: (incoming.vaultCredentials ?? []).map((c) => {
      const kept = existingSecrets.get(c.id) ?? '';
      return { ...c, secretCiphertext: kept, hasSecret: Boolean(kept) };
    }),
  };
}

export function hasVaultGrant(credentialId: string, grants: VaultAccessGrant[], keys: Set<string>): boolean {
  return grants.some((g) => g.credentialId === credentialId && refersTo(g.memberId, keys));
}

function userCanSeeMeeting(meeting: ErpMeeting, keys: Set<string>, fullProjectIds: Set<string>): boolean {
  if (meeting.attendees.some((a) => a.kind === 'member' && refersTo(a.memberId, keys))) return true;
  if (meeting.projectId && fullProjectIds.has(meeting.projectId)) return true;
  return false;
}

function stripToMyActions(project: PortalProject, keys: Set<string>): PortalProject {
  return {
    ...project,
    desc: '',
    notes: '',
    ratings: { urgency: null, value: null, risk: null, dependency: null },
    keyDocuments: { prdUrl: '', prdStatus: 'undefined', agreementUrl: '', agreementStatus: 'none', driveFolderUrl: '' },
    phases: [],
    milestoneDetails: [],
    actions: project.actions.filter((a) => refersTo(a.assigneeId, keys)),
    meetings: [],
    assets: [],
    addresses: [],
    history: [],
  };
}

export function scopeWorkspace(
  workspace: WorkspacePayload,
  user: AuthUser,
): { workspace: WorkspacePayload; access: AccessInfo } {
  const resolved = resolveMember(user, workspace.members);
  // هش رمز ورود اعضا هرگز به کلاینت نمی‌رود.
  const member = resolved ? redactMemberSecrets(resolved) : null;
  const perms = [...userPermissions(user)];

  const canViewAllProjects =
    hasPermission(user, 'projects.view_all') || hasPermission(user, 'projects.edit_all');
  const canEditAllProjects = hasPermission(user, 'projects.edit_all');
  const canViewTeamHr =
    hasPermission(user, 'hr.view_team') || hasPermission(user, 'hr.manage');
  const canViewAllMeetings =
    hasPermission(user, 'meetings.manage_team') || hasPermission(user, 'hr.view_team');
  const canManageVault = hasPermission(user, 'vault.manage');

  if (isAdmin(user)) {
    return {
      workspace: redactWorkspaceMembers({
        ...workspace,
        vaultCredentials: (workspace.vaultCredentials ?? []).map(sanitizeVaultCredentialForClient),
      }),
      access: {
        scope: 'all',
        member,
        fullProjectIds: workspace.projects.map((p) => p.id),
        partialProjectIds: [],
        permissions: perms,
      },
    };
  }

  const keys = identityKeys(user, workspace.members);
  const full: string[] = [];
  const partial: string[] = [];
  const projects: PortalProject[] = [];

  for (const p of workspace.projects) {
    const level = projectAccess(p, keys);
    if (canEditAllProjects || level === 'full') {
      full.push(p.id);
      projects.push(p);
    } else if (canViewAllProjects) {
      if (level === 'partial') partial.push(p.id);
      projects.push(p);
    } else if (level === 'partial') {
      partial.push(p.id);
      projects.push(stripToMyActions(p, keys));
    }
  }

  const fullSet = new Set(full);
  const visiblePulses = canViewAllProjects
    ? workspace.pulses ?? []
    : (workspace.pulses ?? []).filter((x) => fullSet.has(x.projectId));

  const visibleWorkDays = canViewTeamHr
    ? workspace.workDays ?? []
    : (workspace.workDays ?? []).filter((wd) => refersTo(wd.memberId, keys));
  const visibleCorrections = canViewTeamHr
    ? workspace.attendanceCorrections ?? []
    : (workspace.attendanceCorrections ?? []).filter((c) => refersTo(c.memberId, keys));
  const visibleLeaves = canViewTeamHr
    ? workspace.leaveRequests ?? []
    : (workspace.leaveRequests ?? []).filter((l) => refersTo(l.memberId, keys));

  const visibleMeetings = canViewAllMeetings
    ? workspace.erpMeetings ?? []
    : (workspace.erpMeetings ?? []).filter((m) => userCanSeeMeeting(m, keys, fullSet));

  const ownGrants = (workspace.vaultGrants ?? []).filter((g) => refersTo(g.memberId, keys));
  const grantedCredIds = new Set(ownGrants.map((g) => g.credentialId));
  const visibleVault = canManageVault
    ? (workspace.vaultCredentials ?? []).map(sanitizeVaultCredentialForClient)
    : (workspace.vaultCredentials ?? [])
        .filter((c) => grantedCredIds.has(c.id))
        .map(sanitizeVaultCredentialForClient);
  const visibleGrants = canManageVault ? workspace.vaultGrants ?? [] : ownGrants;

  return {
    workspace: redactWorkspaceMembers({
      ...workspace,
      projects,
      pulses: visiblePulses,
      workDays: visibleWorkDays,
      attendanceCorrections: visibleCorrections,
      leaveRequests: visibleLeaves,
      erpMeetings: visibleMeetings,
      vaultCredentials: visibleVault,
      vaultGrants: visibleGrants,
    }),
    access: {
      scope: canViewAllProjects ? 'all' : 'own',
      member,
      fullProjectIds: full,
      partialProjectIds: partial,
      permissions: perms,
    },
  };
}

export class AccessError extends Error {
  constructor(message: string) {
    super(message);
  }
}

/** مقایسهٔ عمیق بدون حساسیت به ترتیب کلیدها (normalize ممکن است ترتیب فیلدها را عوض کند). */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return a === b;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => same(item, b[i]));
  }
  const aRec = a as Record<string, unknown>;
  const bRec = b as Record<string, unknown>;
  const keys = Object.keys(aRec);
  if (keys.length !== Object.keys(bRec).length) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(bRec, key) && same(aRec[key], bRec[key]));
}

/** اعتبارسنجی تغییرات نقش‌ها: نقش قفل‌شده «مدیر» هرگز حذف یا محدود نمی‌شود و نقشِ در حال استفاده حذف نمی‌شود. */
export function assertValidRoleMutation(
  currentRoles: RoleDefinition[],
  incomingRoles: RoleDefinition[],
  members: WorkspaceMember[],
): RoleDefinition[] {
  const adminRole = incomingRoles.find((r) => r.id === SYSTEM_ADMIN_ROLE_ID);
  if (!adminRole) {
    throw new AccessError('نقش سیستمی «مدیر» قفل است و قابل حذف نیست.');
  }
  const normalized = normalizeRoles(incomingRoles);
  const incomingIds = new Set(normalized.map((r) => r.id));
  for (const prev of currentRoles) {
    if (!incomingIds.has(prev.id)) {
      if (prev.isSystemAdmin || prev.id === SYSTEM_ADMIN_ROLE_ID) {
        throw new AccessError('نقش سیستمی «مدیر» قفل است و قابل حذف نیست.');
      }
      const inUse = members.some((m) => m.roleId === prev.id);
      if (inUse) {
        throw new AccessError(`نقش «${prev.name}» به همکارانی تخصیص داده شده است؛ ابتدا نقش آن‌ها را تغییر دهید.`);
      }
    }
  }
  return normalized;
}

/** اعضا بدون فیلدهایی که خود کاربر مجاز به تغییرشان است و بدون هش رمز (برای مقایسه). */
function withoutOwnContact(members: WorkspaceMember[], meId?: string): unknown[] {
  return members.map((raw) => {
    const m = redactMemberSecrets(raw);
    return m.id === meId ? { ...m, weeklyCapacityHours: null, email: '', phone: '' } : m;
  });
}

function mergeMyActions(current: ProjectAction[], incoming: ProjectAction[], keys: Set<string>): ProjectAction[] {
  const incomingById = new Map(incoming.map((a) => [a.id, a]));
  const currentIds = new Set(current.map((a) => a.id));
  const out: ProjectAction[] = [];
  for (const a of current) {
    if (!refersTo(a.assigneeId, keys)) {
      out.push(a);
      continue;
    }
    const next = incomingById.get(a.id);
    if (next) out.push(next);
  }
  for (const a of incoming) {
    if (currentIds.has(a.id)) continue;
    if (!refersTo(a.assigneeId, keys)) {
      throw new AccessError('در پروژه‌ای که مالکش نیستید فقط می‌توانید اقدام برای خودتان ثبت کنید.');
    }
    out.push(a);
  }
  return out;
}

function mergeOwnWorkDays(current: WorkDay[], incoming: WorkDay[], keys: Set<string>): WorkDay[] {
  const currentById = new Map(current.map((w) => [w.id, w]));
  const others = current.filter((w) => !refersTo(w.memberId, keys));
  const ownIncoming: WorkDay[] = [];
  for (const w of incoming) {
    if (!refersTo(w.memberId, keys)) {
      const before = currentById.get(w.id);
      if (!before || !same(before, w)) {
        throw new AccessError('فقط می‌توانید حضور و گزارش پایان روز خودتان را ثبت کنید.');
      }
      continue;
    }
    const before = currentById.get(w.id);
    if (before && before.status === 'closed' && !same(before, w)) {
      throw new AccessError('روز کاری پس از بسته شدن قفل است؛ برای اصلاح از «درخواست اصلاح تردد» استفاده کنید.');
    }
    ownIncoming.push(w);
  }
  const incomingIds = new Set(ownIncoming.map((w) => w.id));
  for (const before of current) {
    if (refersTo(before.memberId, keys) && !incomingIds.has(before.id)) {
      ownIncoming.push(before);
    }
  }
  return [...others, ...ownIncoming];
}

function mergeOwnCorrections(
  current: AttendanceCorrectionRequest[],
  incoming: AttendanceCorrectionRequest[],
  keys: Set<string>,
): AttendanceCorrectionRequest[] {
  const currentById = new Map(current.map((c) => [c.id, c]));
  const others = current.filter((c) => !refersTo(c.memberId, keys));
  const ownResult = new Map(current.filter((c) => refersTo(c.memberId, keys)).map((c) => [c.id, c]));
  for (const c of incoming) {
    if (!refersTo(c.memberId, keys)) {
      const before = currentById.get(c.id);
      if (!before || !same(before, c)) {
        throw new AccessError('فقط می‌توانید برای خودتان درخواست اصلاح تردد ثبت کنید.');
      }
      continue;
    }
    const before = currentById.get(c.id);
    if (!before) {
      if (c.status !== 'pending' || c.reviewerId || c.managerNote) {
        throw new AccessError('تأیید یا رد درخواست اصلاح تردد نیاز به مجوز مدیریت منابع انسانی دارد.');
      }
      ownResult.set(c.id, c);
    } else if (!same(before, c)) {
      throw new AccessError('درخواست اصلاح تردد پس از ثبت فقط توسط مدیر منابع انسانی بررسی می‌شود.');
    }
  }
  return [...others, ...Array.from(ownResult.values())];
}

function mergeOwnLeaves(current: LeaveRequest[], incoming: LeaveRequest[], keys: Set<string>): LeaveRequest[] {
  const currentById = new Map(current.map((l) => [l.id, l]));
  const others = current.filter((l) => !refersTo(l.memberId, keys));
  const ownResult = new Map(current.filter((l) => refersTo(l.memberId, keys)).map((l) => [l.id, l]));
  for (const l of incoming) {
    if (!refersTo(l.memberId, keys)) {
      const before = currentById.get(l.id);
      if (!before || !same(before, l)) {
        throw new AccessError('فقط می‌توانید برای خودتان درخواست مرخصی ثبت کنید.');
      }
      continue;
    }
    const before = currentById.get(l.id);
    if (!before) {
      if ((l.status !== 'pending' && l.status !== 'draft') || l.reviewerId || l.managerNote) {
        throw new AccessError('تأیید یا رد مرخصی نیاز به مجوز مدیریت منابع انسانی دارد.');
      }
      ownResult.set(l.id, l);
    } else if (!same(before, l)) {
      const canModify = before.status === 'pending' || before.status === 'draft';
      const validNext = l.status === 'cancelled' || l.status === 'pending' || l.status === 'draft';
      if (!canModify || !validNext || l.reviewerId !== before.reviewerId || l.managerNote !== before.managerNote) {
        throw new AccessError('مرخصی بررسی‌شده فقط با مجوز مدیریت منابع انسانی قابل تغییر یا لغو است.');
      }
      ownResult.set(l.id, l);
    }
  }
  return [...others, ...Array.from(ownResult.values())];
}

function mergeOwnMeetings(
  current: ErpMeeting[],
  incoming: ErpMeeting[],
  fullProjectIds: Set<string>,
): ErpMeeting[] {
  const currentById = new Map(current.map((m) => [m.id, m]));
  const result = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) {
    const before = currentById.get(m.id);
    if (before && same(before, m)) continue;
    if (m.kind !== 'project' || !m.projectId || !fullProjectIds.has(m.projectId)) {
      throw new AccessError('ثبت یا ویرایش جلسهٔ تیمی و پروژه‌های دیگر نیاز به مجوز مدیریت جلسات تیمی دارد.');
    }
    if (before && (before.kind !== 'project' || !fullProjectIds.has(before.projectId))) {
      throw new AccessError('تغییر این جلسه نیاز به مجوز مدیریت جلسات تیمی دارد.');
    }
    result.set(m.id, m);
  }
  return Array.from(result.values());
}

export function mergeScopedWrite(current: WorkspacePayload, incoming: WorkspacePayload, user: AuthUser): WorkspacePayload {
  const stored = normalizeWorkspacePayload(current);
  const canManageRoles = hasPermission(user, 'roles.manage');
  const canManageSettings = hasPermission(user, 'settings.manage');
  const canManageMembers = hasPermission(user, 'members.manage');
  const canManageVault = hasPermission(user, 'vault.manage');
  const canEditAllProjects = hasPermission(user, 'projects.edit_all');
  const canEditOwnProjects = hasPermission(user, 'projects.edit_own');
  const canDeleteProjects = hasPermission(user, 'projects.delete');
  const canEditCustomers = hasPermission(user, 'customers.edit');
  const canDeleteCustomers = hasPermission(user, 'customers.delete');
  const canManageHr = hasPermission(user, 'hr.manage');
  const canSelfHr = hasPermission(user, 'hr.self');
  const canManageTeamMeetings = hasPermission(user, 'meetings.manage_team');

  if (isAdmin(user)) {
    const validRoles = assertValidRoleMutation(stored.roles, incoming.roles, incoming.members);
    return preserveVaultSecrets(current, { ...incoming, roles: validRoles });
  }

  const me = resolveMember(user, current.members);
  const keys = identityKeys(user, current.members);

  // 1. Settings / HR Settings / Module Settings / Labels / TabColors
  const settingsChanged =
    !same(stored.settings, incoming.settings) ||
    !same(stored.hrSettings, incoming.hrSettings) ||
    !same(stored.moduleSettings, incoming.moduleSettings) ||
    !same(stored.labels, incoming.labels) ||
    !same(stored.tabColors, incoming.tabColors);
  if (settingsChanged && !canManageSettings) {
    throw new AccessError('نقش شما مجوز تغییر تنظیمات، برچسب‌ها و رنگ تب‌ها را ندارد.');
  }

  // 2. Roles
  let nextRoles = current.roles;
  if (!same(stored.roles, incoming.roles)) {
    if (!canManageRoles) {
      throw new AccessError('نقش شما مجوز مدیریت نقش‌ها و مجوزها را ندارد.');
    }
    nextRoles = assertValidRoleMutation(stored.roles, incoming.roles, canManageMembers ? incoming.members : current.members);
  }

  // 3. Vault
  const ownGrants = (current.vaultGrants ?? []).filter((g) => refersTo(g.memberId, keys));
  const grantedIds = new Set(ownGrants.map((g) => g.credentialId));
  const visibleCurrentVault = (current.vaultCredentials ?? [])
    .filter((c) => canManageVault || grantedIds.has(c.id))
    .map(sanitizeVaultCredentialForClient);
  const incomingSanitizedVault = (incoming.vaultCredentials ?? []).map(sanitizeVaultCredentialForClient);
  const visibleCurrentGrants = canManageVault ? current.vaultGrants ?? [] : ownGrants;
  if (
    !canManageVault &&
    (!same(visibleCurrentVault, incomingSanitizedVault) || !same(visibleCurrentGrants, incoming.vaultGrants ?? []))
  ) {
    throw new AccessError('نقش شما مجوز مدیریت گاوصندوق اعتبارنامه‌ها را ندارد.');
  }

  // 4. Members
  let members: WorkspaceMember[];
  if (canManageMembers) {
    members = incoming.members;
  } else {
    if (!same(withoutOwnContact(stored.members, me?.id), withoutOwnContact(incoming.members, me?.id))) {
      throw new AccessError('نقش شما مجوز مدیریت اطلاعات و نقش اعضا را ندارد.');
    }
    const ownChanged =
      me &&
      !same(
        stored.members.find((m) => m.id === me.id),
        incoming.members.find((m) => m.id === me.id),
      );
    if (ownChanged && !canSelfHr) {
      throw new AccessError('نقش شما مجوز ویرایش اطلاعات تماس شخصی را ندارد.');
    }
    members = current.members.map((m) => {
      if (!me || m.id !== me.id) return m;
      const next = incoming.members.find((x) => x.id === m.id);
      return next ? { ...m, weeklyCapacityHours: next.weeklyCapacityHours, email: next.email, phone: next.phone } : m;
    });
  }

  // 5. Projects
  const incomingById = new Map(incoming.projects.map((p) => [p.id, p]));
  const currentIds = new Set(current.projects.map((p) => p.id));
  const projects: PortalProject[] = [];

  for (const p of current.projects) {
    const next = incomingById.get(p.id);
    if (!next) {
      if (canDeleteProjects) continue;
      projects.push(p);
      continue;
    }
    if (canEditAllProjects) {
      projects.push(next);
      continue;
    }
    const level = projectAccess(p, keys);
    if (level === 'full') {
      if (!same(p, next) && !canEditOwnProjects) {
        throw new AccessError('نقش شما مجوز ویرایش پروژه را ندارد.');
      }
      projects.push(canEditOwnProjects ? next : p);
    } else if (level === 'partial') {
      const mergedActions = canEditOwnProjects ? mergeMyActions(p.actions, next.actions, keys) : p.actions;
      if (!canEditOwnProjects && !same(p.actions.filter((a) => refersTo(a.assigneeId, keys)), next.actions.filter((a) => refersTo(a.assigneeId, keys)))) {
        throw new AccessError('نقش شما مجوز ویرایش اقدامات را ندارد.');
      }
      projects.push({ ...p, actions: mergedActions, updatedAt: next.updatedAt || p.updatedAt });
    } else {
      if (!same(p, next)) {
        throw new AccessError('نقش شما مجوز ویرایش این پروژه را ندارد.');
      }
      projects.push(p);
    }
  }

  for (const p of incoming.projects) {
    if (currentIds.has(p.id)) continue;
    if (!canEditAllProjects && !canEditOwnProjects) {
      throw new AccessError('نقش شما مجوز ایجاد پروژهٔ جدید را ندارد.');
    }
    if (!canEditAllProjects && projectAccess(p, keys) !== 'full') {
      throw new AccessError('پروژهٔ جدید باید شما را به‌عنوان مالک یا مدیر فنی داشته باشد.');
    }
    projects.push(p);
  }

  // 6. Customers
  const customerMap = new Map(current.customers.map((c) => [c.id, c]));
  const incomingCustIds = new Set(incoming.customers.map((c) => c.id));
  for (const c of current.customers) {
    if (!incomingCustIds.has(c.id)) {
      if (canDeleteCustomers) customerMap.delete(c.id);
    }
  }
  for (const c of incoming.customers) {
    const prev = customerMap.get(c.id);
    if (!prev || !same(prev, c)) {
      if (!canEditCustomers) throw new AccessError('نقش شما مجوز افزودن یا ویرایش مشتریان را ندارد.');
      customerMap.set(c.id, c);
    }
  }

  // 7. Pulses
  const fullIds = new Set(
    projects.filter((p) => canEditAllProjects || projectAccess(p, keys) === 'full').map((p) => p.id),
  );
  let pulses = current.pulses ?? [];
  if (canEditAllProjects) {
    pulses = incoming.pulses ?? [];
  } else {
    for (const x of incoming.pulses ?? []) {
      const before = (current.pulses ?? []).find((c) => c.id === x.id);
      if (!before || !same(before, x)) {
        if (!canEditOwnProjects || !fullIds.has(x.projectId)) {
          throw new AccessError('پالس فقط برای پروژه‌ای ثبت می‌شود که مالک یا مدیر فنی آن هستید.');
        }
      }
    }
    pulses = [
      ...(current.pulses ?? []).filter((x) => !fullIds.has(x.projectId)),
      ...(incoming.pulses ?? []).filter((x) => fullIds.has(x.projectId)),
    ];
  }

  // 8. HR (workDays, attendanceCorrections, leaveRequests)
  let workDays = current.workDays ?? [];
  let attendanceCorrections = current.attendanceCorrections ?? [];
  let leaveRequests = current.leaveRequests ?? [];
  if (canManageHr) {
    workDays = incoming.workDays ?? [];
    attendanceCorrections = incoming.attendanceCorrections ?? [];
    leaveRequests = incoming.leaveRequests ?? [];
  } else if (canSelfHr) {
    workDays = mergeOwnWorkDays(current.workDays ?? [], incoming.workDays ?? [], keys);
    attendanceCorrections = mergeOwnCorrections(
      current.attendanceCorrections ?? [],
      incoming.attendanceCorrections ?? [],
      keys,
    );
    leaveRequests = mergeOwnLeaves(current.leaveRequests ?? [], incoming.leaveRequests ?? [], keys);
  } else {
    const ownWd = (current.workDays ?? []).filter((w) => refersTo(w.memberId, keys));
    const ownCorr = (current.attendanceCorrections ?? []).filter((c) => refersTo(c.memberId, keys));
    const ownLeaves = (current.leaveRequests ?? []).filter((l) => refersTo(l.memberId, keys));
    if (
      !same(ownWd, (incoming.workDays ?? []).filter((w) => refersTo(w.memberId, keys))) ||
      !same(ownCorr, (incoming.attendanceCorrections ?? []).filter((c) => refersTo(c.memberId, keys))) ||
      !same(ownLeaves, (incoming.leaveRequests ?? []).filter((l) => refersTo(l.memberId, keys)))
    ) {
      throw new AccessError('نقش شما مجوز ثبت یا تغییر تردد و مرخصی را ندارد.');
    }
  }

  // 9. Meetings
  let erpMeetings = current.erpMeetings ?? [];
  if (canManageTeamMeetings) {
    erpMeetings = incoming.erpMeetings ?? [];
  } else if (canEditOwnProjects || canEditAllProjects) {
    erpMeetings = mergeOwnMeetings(current.erpMeetings ?? [], incoming.erpMeetings ?? [], fullIds);
  } else {
    const visibleMeetings = (current.erpMeetings ?? []).filter((m) => userCanSeeMeeting(m, keys, fullIds));
    if (!same(visibleMeetings, incoming.erpMeetings ?? [])) {
      throw new AccessError('نقش شما مجوز ثبت یا ویرایش جلسات را ندارد.');
    }
  }

  const merged: WorkspacePayload = {
    ...current,
    roles: nextRoles,
    members,
    projects,
    customers: Array.from(customerMap.values()),
    pulses,
    workDays,
    attendanceCorrections,
    leaveRequests,
    erpMeetings,
    ...(canManageSettings
      ? {
          settings: incoming.settings,
          hrSettings: incoming.hrSettings,
          moduleSettings: incoming.moduleSettings,
          labels: incoming.labels,
          tabColors: incoming.tabColors,
        }
      : {}),
    ...(canManageVault
      ? {
          vaultCredentials: incoming.vaultCredentials,
          vaultGrants: incoming.vaultGrants,
        }
      : {}),
  };

  return preserveVaultSecrets(current, merged);
}
