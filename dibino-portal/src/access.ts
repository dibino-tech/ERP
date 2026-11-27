import type { ProjectAction } from './project-domain';
import type { AuthUser, PortalProject, WorkspaceMember, WorkspacePayload } from './types';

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
  if (isAdmin(user)) {
    return {
      workspace,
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
  return {
    workspace: { ...workspace, projects },
    access: { scope: 'own', member, fullProjectIds: full, partialProjectIds: partial },
  };
}

export class AccessError extends Error {
  constructor(message: string) {
    super(message);
  }
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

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
  if (
    !same(current.settings, incoming.settings) ||
    !same(current.labels, incoming.labels) ||
    !same(current.tabColors, incoming.tabColors) ||
    !same(current.members, incoming.members)
  ) {
    throw new AccessError('فقط مدیر سامانه می‌تواند تنظیمات، اعضا، برچسب‌ها و رنگ تب‌ها را تغییر دهد.');
  }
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

  return { ...current, projects, customers: Array.from(customerMap.values()) };
}
