import { redactMemberSecrets, redactWorkspaceMembers } from '../lib/member-credentials';
import type { ErpMeeting, VaultAccessGrant, VaultCredential } from './erp-domain';
import type { AttendanceCorrectionRequest, LeaveRequest, WorkDay } from './hr-domain';
import type { ProjectAction } from './project-domain';
import type { AuthUser, PortalProject, UserRole, WorkspaceMember, WorkspacePayload } from './types';
import { normalizeWorkspacePayload } from './workspace-config';

export type ProjectAccess = 'full' | 'partial' | 'none';

export interface AccessInfo {
  scope: 'all' | 'own';
  member: WorkspaceMember | null;
  fullProjectIds: string[];
  partialProjectIds: string[];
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

export const isAdmin = (user: AuthUser): boolean => user.role === 'admin';

export const ACCESS_LEVEL_LABELS: Record<UserRole, string> = {
  admin: 'مدیر سامانه',
  editor: 'ویرایشگر',
  viewer: 'فقط مشاهده',
};

export function effectiveUser(user: AuthUser, members: WorkspaceMember[]): AuthUser {
  if (user.role === 'admin') return user;
  const level = resolveMember(user, members)?.accessLevel;
  if (!level || level === user.role) return user;
  return { ...user, role: level, roleLabel: ACCESS_LEVEL_LABELS[level] };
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
  if (isAdmin(user)) {
    return {
      workspace: redactWorkspaceMembers({
        ...workspace,
        vaultCredentials: (workspace.vaultCredentials ?? []).map(sanitizeVaultCredentialForClient),
      }),
      access: { scope: 'all', member, fullProjectIds: workspace.projects.map((p) => p.id), partialProjectIds: [] },
    };
  }
  const keys = identityKeys(user, workspace.members);
  const full: string[] = [];
  const partial: string[] = [];
  const projects: PortalProject[] = [];
  for (const p of workspace.projects) {
    const level = projectAccess(p, keys);
    if (level === 'full') {
      full.push(p.id);
      projects.push(p);
    } else if (level === 'partial') {
      partial.push(p.id);
      projects.push(stripToMyActions(p, keys));
    }
  }
  const fullSet = new Set(full);
  const ownGrants = (workspace.vaultGrants ?? []).filter((g) => refersTo(g.memberId, keys));
  const grantedCredIds = new Set(ownGrants.map((g) => g.credentialId));
  const visibleVault = (workspace.vaultCredentials ?? [])
    .filter((c) => grantedCredIds.has(c.id))
    .map(sanitizeVaultCredentialForClient);

  return {
    workspace: redactWorkspaceMembers({
      ...workspace,
      projects,
      pulses: (workspace.pulses ?? []).filter((x) => fullSet.has(x.projectId)),
      workDays: (workspace.workDays ?? []).filter((wd) => refersTo(wd.memberId, keys)),
      attendanceCorrections: (workspace.attendanceCorrections ?? []).filter((c) => refersTo(c.memberId, keys)),
      leaveRequests: (workspace.leaveRequests ?? []).filter((l) => refersTo(l.memberId, keys)),
      erpMeetings: (workspace.erpMeetings ?? []).filter((m) => userCanSeeMeeting(m, keys, fullSet)),
      vaultCredentials: visibleVault,
      vaultGrants: ownGrants,
    }),
    access: { scope: 'own', member, fullProjectIds: full, partialProjectIds: partial },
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
        throw new AccessError('تأیید یا رد درخواست اصلاح تردد فقط با مدیر سامانه است.');
      }
      ownResult.set(c.id, c);
    } else if (!same(before, c)) {
      throw new AccessError('پس از ثبت درخواست اصلاح تردد، فقط مدیر سامانه می‌تواند وضعیت آن را تغییر دهد.');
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
        throw new AccessError('تأیید یا رد مرخصی فقط با مدیر سامانه است.');
      }
      ownResult.set(l.id, l);
    } else if (!same(before, l)) {
      const canModify = before.status === 'pending' || before.status === 'draft';
      const validNext = l.status === 'cancelled' || l.status === 'pending' || l.status === 'draft';
      if (!canModify || !validNext || l.reviewerId !== before.reviewerId || l.managerNote !== before.managerNote) {
        throw new AccessError('مرخصی بررسی‌شده فقط توسط مدیر سامانه قابل تغییر یا لغو است.');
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
      throw new AccessError('ثبت یا ویرایش جلسهٔ تیمی و پروژه‌های دیگر فقط برای مدیر سامانه مجاز است.');
    }
    if (before && (before.kind !== 'project' || !fullProjectIds.has(before.projectId))) {
      throw new AccessError('تغییر این جلسه فقط برای مدیر سامانه مجاز است.');
    }
    result.set(m.id, m);
  }
  return Array.from(result.values());
}

export function mergeScopedWrite(current: WorkspacePayload, incoming: WorkspacePayload, user: AuthUser): WorkspacePayload {
  if (isAdmin(user)) return preserveVaultSecrets(current, incoming);
  const me = resolveMember(user, current.members);
  const keys = identityKeys(user, current.members);
  const ownGrants = (current.vaultGrants ?? []).filter((g) => refersTo(g.memberId, keys));
  const grantedIds = new Set(ownGrants.map((g) => g.credentialId));
  const visibleCurrentVault = (current.vaultCredentials ?? [])
    .filter((c) => grantedIds.has(c.id))
    .map(sanitizeVaultCredentialForClient);
  const incomingSanitizedVault = (incoming.vaultCredentials ?? []).map(sanitizeVaultCredentialForClient);

  // incoming قبلاً یک بار نرمال شده است؛ برای مقایسهٔ منصفانه، نسخهٔ ذخیره‌شده هم یک بار دیگر از همان مسیر
  // نرمال‌سازی می‌گذرد تا تفاوت‌های ناچیز قالب (نه تغییر واقعی کاربر) باعث خطای دسترسی نشود.
  const stored = normalizeWorkspacePayload(current);
  if (
    !same(stored.settings, incoming.settings) ||
    !same(stored.hrSettings, incoming.hrSettings) ||
    !same(stored.moduleSettings, incoming.moduleSettings) ||
    !same(stored.labels, incoming.labels) ||
    !same(stored.tabColors, incoming.tabColors) ||
    !same(withoutOwnContact(stored.members, me?.id), withoutOwnContact(incoming.members, me?.id)) ||
    !same(visibleCurrentVault, incomingSanitizedVault) ||
    !same(ownGrants, incoming.vaultGrants ?? [])
  ) {
    throw new AccessError('فقط مدیر سامانه می‌تواند تنظیمات، اعضا، برچسب‌ها، رنگ تب‌ها و گاوصندوق را تغییر دهد.');
  }

  const members = current.members.map((m) => {
    if (!me || m.id !== me.id) return m;
    const next = incoming.members.find((x) => x.id === m.id);
    return next ? { ...m, weeklyCapacityHours: next.weeklyCapacityHours, email: next.email, phone: next.phone } : m;
  });

  const incomingById = new Map(incoming.projects.map((p) => [p.id, p]));
  const currentIds = new Set(current.projects.map((p) => p.id));

  const projects = current.projects.map((p) => {
    const next = incomingById.get(p.id);
    if (!next) return p;
    const level = projectAccess(p, keys);
    if (level === 'full') return next;
    if (level === 'partial') {
      return { ...p, actions: mergeMyActions(p.actions, next.actions, keys), updatedAt: next.updatedAt || p.updatedAt };
    }
    return p;
  });

  for (const p of incoming.projects) {
    if (currentIds.has(p.id)) continue;
    if (projectAccess(p, keys) !== 'full') {
      throw new AccessError('پروژهٔ جدید باید شما را به‌عنوان مالک یا مدیر فنی داشته باشد.');
    }
    projects.push(p);
  }

  const customerMap = new Map(current.customers.map((c) => [c.id, c]));
  for (const c of incoming.customers) customerMap.set(c.id, c);

  const fullIds = new Set(projects.filter((p) => projectAccess(p, keys) === 'full').map((p) => p.id));
  for (const x of incoming.pulses ?? []) {
    if (!fullIds.has(x.projectId)) {
      const before = (current.pulses ?? []).find((c) => c.id === x.id);
      if (!before || !same(before, x)) throw new AccessError('پالس فقط برای پروژه‌ای ثبت می‌شود که مالک یا مدیر فنی آن هستید.');
    }
  }
  const pulses = [
    ...(current.pulses ?? []).filter((x) => !fullIds.has(x.projectId)),
    ...(incoming.pulses ?? []).filter((x) => fullIds.has(x.projectId)),
  ];

  const workDays = mergeOwnWorkDays(current.workDays ?? [], incoming.workDays ?? [], keys);
  const attendanceCorrections = mergeOwnCorrections(
    current.attendanceCorrections ?? [],
    incoming.attendanceCorrections ?? [],
    keys,
  );
  const leaveRequests = mergeOwnLeaves(current.leaveRequests ?? [], incoming.leaveRequests ?? [], keys);
  const erpMeetings = mergeOwnMeetings(current.erpMeetings ?? [], incoming.erpMeetings ?? [], fullIds);

  return {
    ...current,
    members,
    projects,
    customers: Array.from(customerMap.values()),
    pulses,
    workDays,
    attendanceCorrections,
    leaveRequests,
    erpMeetings,
  };
}
