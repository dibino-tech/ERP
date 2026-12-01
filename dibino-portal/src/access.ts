import { redactMemberSecrets, redactWorkspaceMembers } from '../lib/member-credentials';
import type { ProjectAction } from './project-domain';
import type { AuthUser, PortalProject, UserRole, WorkspaceMember, WorkspacePayload } from './types';

/**
 * دسترسی نقش‌محور به دادهٔ workspace.
 *
 * - admin همه‌چیز را می‌بیند و می‌نویسد.
 * - کاربر عادی (editor/viewer) پروژه‌هایی را که «مالک» یا «مدیر فنی» آن‌هاست کامل می‌بیند
 *   و از بقیهٔ پروژه‌ها فقط اقدام‌هایی را که «مسئول» آن‌هاست.
 *
 * مالک، مدیر فنی و مسئول اقدام یا شناسهٔ عضو (members[].id) هستند یا متن آزاد قدیمی؛
 * تطبیق با شناسه، نام عضو، نام کاربری و نام نمایشی کاربر انجام می‌شود.
 */

export type ProjectAccess = 'full' | 'partial' | 'none';

export interface AccessInfo {
  /** همه‌چیز (admin) یا محدود. */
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

/** مجموعهٔ کلیدهایی که «من» را نشان می‌دهد. */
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

/**
 * نقش مؤثر کاربر: اگر برای عضو متناظر در فرم اعضا «سطح دسترسی» تعیین شده باشد همان اعمال می‌شود،
 * وگرنه نقش حساب ورود (PORTAL_USERS_JSON). حسابی که در env مدیر است هرگز از این راه پایین نمی‌آید
 * تا مدیر با یک اشتباه در فرم دسترسی خودش را از دست ندهد. فقط مدیر می‌تواند این فیلد را تغییر دهد.
 */
export function effectiveUser(user: AuthUser, members: WorkspaceMember[]): AuthUser {
  if (user.role === 'admin') return user;
  const level = resolveMember(user, members)?.accessLevel;
  if (!level || level === user.role) return user;
  return { ...user, role: level, roleLabel: ACCESS_LEVEL_LABELS[level] };
}

/** پروژه با فقط اقدام‌های من؛ بقیهٔ اطلاعات حساس حذف می‌شود. */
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

/** نسخهٔ قابل ارسال workspace برای کاربر. سمت سرور صدا زده می‌شود. */
export function scopeWorkspace(
  workspace: WorkspacePayload,
  user: AuthUser,
): { workspace: WorkspacePayload; access: AccessInfo } {
  const member = resolveMember(user, workspace.members);
  const publicMember = member ? redactMemberSecrets(member) : null;
  if (isAdmin(user)) {
    return {
      workspace: redactWorkspaceMembers(workspace),
      access: { scope: 'all', member: publicMember, fullProjectIds: workspace.projects.map((p) => p.id), partialProjectIds: [] },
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
  const meId = member?.id;
  return {
    // پالس‌ها فقط برای پروژه‌های با دسترسی کامل؛ هش رمز هرگز به کلاینت نمی‌رود.
    // موجودیت‌های HR برای غیرمدیر فقط رکوردهای خودشان.
    workspace: redactWorkspaceMembers({
      ...workspace,
      projects,
      pulses: (workspace.pulses ?? []).filter((x) => fullSet.has(x.projectId)),
      workDays: meId ? (workspace.workDays ?? []).filter((x) => x.memberId === meId) : [],
      leaveRequests: meId ? (workspace.leaveRequests ?? []).filter((x) => x.memberId === meId) : [],
      attendanceCorrections: meId
        ? (workspace.attendanceCorrections ?? []).filter((x) => x.memberId === meId)
        : [],
    }),
    access: { scope: 'own', member: publicMember, fullProjectIds: full, partialProjectIds: partial },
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

/** اعضا بدون فیلدهایی که خود کاربر مجاز به تغییرشان است (برای مقایسه). */
function withoutOwnContact(members: WorkspaceMember[], meId?: string): unknown[] {
  return members.map((m) => (m.id === meId ? { ...m, weeklyCapacityHours: null, email: '', phone: '' } : m));
}

function mergeMyActions(current: ProjectAction[], incoming: ProjectAction[], keys: Set<string>): ProjectAction[] {
  const incomingById = new Map(incoming.map((a) => [a.id, a]));
  const currentIds = new Set(current.map((a) => a.id));
  const out: ProjectAction[] = [];
  for (const a of current) {
    if (!refersTo(a.assigneeId, keys)) {
      out.push(a); // اقدام دیگران: دست‌نخورده
      continue;
    }
    const next = incomingById.get(a.id);
    if (next) out.push(next); // ویرایش اقدام خودم (حذف اقدام خودم هم مجاز است)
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

/**
 * ادغام سمت سرور برای نوشتن کاربر غیرمدیر.
 * مبنا نسخهٔ ذخیره‌شده است؛ فقط بخشی که کاربر اجازه دارد از ورودی برداشته می‌شود.
 * دادهٔ پنهان (پروژه‌ها و اقدام‌های دیگران) هرگز با ورودی جایگزین یا حذف نمی‌شود.
 */
export function mergeScopedWrite(current: WorkspacePayload, incoming: WorkspacePayload, user: AuthUser): WorkspacePayload {
  if (isAdmin(user)) return incoming;
  const me = resolveMember(user, current.members);
  if (
    !same(current.settings, incoming.settings) ||
    !same(current.labels, incoming.labels) ||
    !same(current.tabColors, incoming.tabColors) ||
    !same(current.hrSettings, incoming.hrSettings) ||
    !same(withoutOwnContact(current.members, me?.id), withoutOwnContact(incoming.members, me?.id))
  ) {
    throw new AccessError('فقط مدیر سامانه می‌تواند تنظیمات، اعضا، برچسب‌ها، رنگ تب‌ها و تنظیمات منابع انسانی را تغییر دهد.');
  }
  // کاربر عادی فقط ظرفیت و اطلاعات تماس خودش را تغییر می‌دهد.
  const members = current.members.map((m) => {
    if (!me || m.id !== me.id) return m;
    const next = incoming.members.find((x) => x.id === m.id);
    return next ? { ...m, weeklyCapacityHours: next.weeklyCapacityHours, email: next.email, phone: next.phone } : m;
  });
  const keys = identityKeys(user, current.members);
  const incomingById = new Map(incoming.projects.map((p) => [p.id, p]));
  const currentIds = new Set(current.projects.map((p) => p.id));

  const projects = current.projects.map((p) => {
    const next = incomingById.get(p.id);
    if (!next) return p; // کاربر عادی پروژه حذف نمی‌کند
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

  // مشتری‌ها: افزودن و ویرایش مجاز، حذف نه.
  const customerMap = new Map(current.customers.map((c) => [c.id, c]));
  for (const c of incoming.customers) customerMap.set(c.id, c);

  // پالس‌ها: فقط روی پروژه‌هایی که دسترسی کامل دارد (افزودن، ویرایش و حذف)؛ بقیه دست‌نخورده.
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

  const meId = me?.id;
  const mergeOwnHr = <T extends { id: string; memberId: string; status?: string }>(
    curList: T[],
    nextList: T[],
    kind: string,
    allowStatus: (before: T | undefined, next: T) => boolean,
  ): T[] => {
    if (!meId) {
      if (nextList.some((x) => !curList.some((c) => c.id === x.id && same(c, x)))) {
        throw new AccessError(`برای ثبت ${kind} باید عضو متناظر داشته باشید.`);
      }
      return curList;
    }
    const others = curList.filter((x) => x.memberId !== meId);
    const mineNext = nextList.filter((x) => x.memberId === meId);
    for (const item of mineNext) {
      if (item.memberId !== meId) throw new AccessError(`فقط ${kind} خودتان را می‌توانید تغییر دهید.`);
      const before = curList.find((c) => c.id === item.id);
      if (!allowStatus(before, item)) throw new AccessError(`تغییر وضعیت این ${kind} برای شما مجاز نیست.`);
    }
    // دیگران دست‌نخورده؛ مال خود از ورودی.
    return [...others, ...mineNext];
  };

  const workDays = mergeOwnHr(current.workDays ?? [], incoming.workDays ?? [], 'روز کاری', () => true);
  const leaveRequests = mergeOwnHr(
    current.leaveRequests ?? [],
    incoming.leaveRequests ?? [],
    'مرخصی',
    (before, next) => {
      if (!before) return next.status === 'draft' || next.status === 'pending';
      if (before.status === next.status) return true;
      if (before.status === 'draft' && (next.status === 'pending' || next.status === 'cancelled')) return true;
      if (before.status === 'pending' && next.status === 'cancelled') return true;
      return false;
    },
  );
  const attendanceCorrections = mergeOwnHr(
    current.attendanceCorrections ?? [],
    incoming.attendanceCorrections ?? [],
    'اصلاح تردد',
    (before, next) => {
      if (!before) return next.status === 'pending';
      return before.status === next.status && next.status !== 'approved' && next.status !== 'rejected'
        ? true
        : before.status === 'pending' && next.status === 'pending';
    },
  );

  return {
    ...current,
    members,
    projects,
    customers: Array.from(customerMap.values()),
    pulses,
    workDays,
    leaveRequests,
    attendanceCorrections,
  };
}
