/**
 * عملیات تک‌موجودیتی (ساخت/ویرایش/حذف) روی سند workspace.
 *
 * - تابع خالص است: آخرین نسخهٔ سند را می‌گیرد و نسخهٔ بعدی را برمی‌گرداند؛
 *   مسیرهای API آن را داخل `repo.update` (قفل فایل) اجرا می‌کنند تا اتمیک باشد.
 * - کاربر غیرمدیر روی «نمای scope‌شدهٔ خودش» تغییر می‌دهد و نتیجه با `mergeScopedWrite`
 *   ادغام می‌شود؛ یعنی دقیقاً همان قواعد دسترسی PUT /api/workspace اعمال می‌شود.
 */
import {
  applyMemberCredentials,
  extractPasswordFromEntity,
  MemberCredentialError,
  redactMemberSecrets,
} from '../lib/member-credentials';
import { AccessError, isAdmin, mergeScopedWrite, resolveMember, scopeWorkspace } from './access';
import { weekStartOf } from './dashboard';
import { getTodayIsoTehran } from './jalali';
import { createProjectId } from './project-domain';
import { nextProjectOrder } from './project-order';
import type { ProjectAction } from './project-domain';
import type { AuthUser, CustomerRecord, PortalProject, WeeklyPulse, WorkspaceMember, WorkspacePayload } from './types';
import { normalizeWorkspacePayload } from './workspace-config';
import { ActionSchema, validateWorkspace } from './workspace-schema';
import type { ValidationIssue } from './workspace-schema';

export type EntityKind = 'projects' | 'actions' | 'members' | 'customers' | 'pulses';
export type EntityMethod = 'create' | 'update' | 'delete';

export interface EntityOp {
  kind: EntityKind;
  method: EntityMethod;
  /** شناسهٔ موجودیت (برای update/delete). */
  id?: string;
  /** برای اقدام‌ها: شناسهٔ پروژه. */
  projectId?: string;
  data?: unknown;
}

export class EntityError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues?: ValidationIssue[],
  ) {
    super(message);
  }
}

const canWrite = (user: AuthUser) => user.role === 'admin' || user.role === 'editor';
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const notFound = (what: string) => new EntityError(404, `${what} پیدا نشد.`);
const adminOnly = (what: string) => {
  throw new EntityError(403, `فقط مدیر سامانه می‌تواند ${what}.`);
};

/** هر بار یک‌فیلدی normalize: موجودیت را داخل سند موقت می‌گذارد و نسخهٔ تمیزشده را برمی‌گرداند. */
function cleanProject(raw: unknown): PortalProject | null {
  return normalizeWorkspacePayload({ projects: [raw] }).projects[0] ?? null;
}
function cleanMember(raw: unknown): WorkspaceMember | null {
  return normalizeWorkspacePayload({ members: [raw] }).members[0] ?? null;
}
function cleanCustomer(raw: unknown): CustomerRecord | null {
  return normalizeWorkspacePayload({ customers: [raw] }).customers[0] ?? null;
}
function cleanPulse(raw: unknown): WeeklyPulse | null {
  return normalizeWorkspacePayload({ pulses: [raw] }).pulses[0] ?? null;
}
function cleanAction(raw: Record<string, unknown>): ProjectAction {
  const parsed = ActionSchema.safeParse({
    id: str(raw.id) || createProjectId(),
    title: str(raw.title),
    origin: str(raw.origin),
    assigneeId: str(raw.assigneeId),
    createdAt: str(raw.createdAt) || getTodayIsoTehran(),
    deadline: str(raw.deadline),
    completedAt: str(raw.completedAt),
    status: str(raw.status) || 'open',
    description: str(raw.description),
  });
  if (!parsed.success) {
    throw new EntityError(422, 'داده‌های اقدام معتبر نیستند.', parsed.error.issues.slice(0, 20).map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return parsed.data as ProjectAction;
}

function invalid(what: string): never {
  throw new EntityError(422, `داده‌های ${what} معتبر نیستند (نام/عنوان و شناسه الزامی است).`);
}

export interface EntityResult {
  next: WorkspacePayload;
  /** موجودیت ذخیره‌شده (یا حذف‌شده). */
  entity: unknown;
}

export function applyEntityOp(current: WorkspacePayload, user: AuthUser, op: EntityOp, now = new Date().toISOString()): EntityResult {
  if (!canWrite(user)) throw new EntityError(403, 'حساب شما فقط اجازهٔ مشاهده دارد.');
  const admin = isAdmin(user);
  const scoped = scopeWorkspace(current, user);
  const view: WorkspacePayload = structuredClone(admin ? current : scoped.workspace);
  const partial = new Set(scoped.access.partialProjectIds);
  const data = obj(op.data);
  let entity: unknown = null;

  switch (op.kind) {
    case 'projects': {
      if (op.method === 'create') {
        const id = str(data.id) || createProjectId();
        if (current.projects.some((p) => p.id === id)) throw new EntityError(409, 'پروژه‌ای با این شناسه وجود دارد.');
        const code = str(data.code);
        if (code && current.projects.some((p) => p.code === code)) throw new EntityError(409, 'این کد پروژه قبلاً استفاده شده است.');
        const project = cleanProject({
          ...data,
          id,
          order: nextProjectOrder(current.projects),
          defaultOrder: nextProjectOrder(current.projects),
          createdAt: now,
          updatedAt: now,
          // تاریخچه از سامانه حذف شده؛ پروژهٔ تازه رویدادی نمی‌سازد (دادهٔ قدیمی دست‌نخورده می‌ماند).
          history: Array.isArray(data.history) ? data.history : [],
        });
        if (!project) invalid('پروژه');
        view.projects.push(project);
        entity = project;
      } else {
        const i = view.projects.findIndex((p) => p.id === op.id);
        if (i < 0) throw notFound('پروژه');
        if (op.method === 'delete') {
          if (!admin) adminOnly('پروژه را حذف کند (بایگانی کنید)');
          entity = view.projects[i];
          view.projects.splice(i, 1);
          view.pulses = view.pulses.filter((x) => x.projectId !== op.id);
        } else {
          if (!admin && partial.has(op.id as string)) throw new EntityError(403, 'در این پروژه فقط اقدام‌های خودتان را می‌توانید تغییر دهید.');
          const cur = view.projects[i] as PortalProject;
          const code = data.code === undefined ? cur.code : str(data.code);
          if (code !== cur.code && current.projects.some((p) => p.code === code && p.id !== cur.id)) throw new EntityError(409, 'این کد پروژه قبلاً استفاده شده است.');
          const merged = cleanProject({
            ...cur,
            ...data,
            id: cur.id,
            ratings: { ...cur.ratings, ...obj(data.ratings) },
            keyDocuments: { ...cur.keyDocuments, ...obj(data.keyDocuments) },
            createdAt: cur.createdAt,
            updatedAt: now,
          });
          if (!merged) invalid('پروژه');
          view.projects[i] = merged;
          entity = merged;
        }
      }
      break;
    }
    case 'actions': {
      const project = view.projects.find((p) => p.id === op.projectId);
      if (!project) throw notFound('پروژه');
      if (op.method === 'create') {
        const action = cleanAction(data);
        if (current.projects.find((p) => p.id === project.id)?.actions.some((a) => a.id === action.id)) throw new EntityError(409, 'اقدامی با این شناسه وجود دارد.');
        project.actions.push(action);
        entity = action;
      } else {
        const i = project.actions.findIndex((a) => a.id === op.id);
        if (i < 0) throw notFound('اقدام');
        if (op.method === 'delete') {
          entity = project.actions[i];
          project.actions.splice(i, 1);
        } else {
          const action = cleanAction({ ...(project.actions[i] as unknown as Record<string, unknown>), ...data, id: op.id });
          project.actions[i] = action;
          entity = action;
        }
      }
      project.updatedAt = now;
      break;
    }
    case 'members': {
      const cap = data.weeklyCapacityHours;
      if (op.method !== 'delete' && cap !== undefined && cap !== null && cap !== '' && !(typeof cap === 'number' && cap >= 0 && cap <= 168)) {
        throw new EntityError(422, 'ظرفیت هفتگی باید عددی بین ۰ تا ۱۶۸ ساعت باشد.');
      }
      const password = extractPasswordFromEntity(data);
      if (password && !admin) adminOnly('رمز ورود اعضا را تعیین کند');
      const withPassword = (member: WorkspaceMember, previous: WorkspaceMember[]): WorkspaceMember => {
        try {
          const passwords = new Map<string, string>();
          if (password) passwords.set(member.id, password);
          return applyMemberCredentials([member], previous, passwords)[0]!;
        } catch (error) {
          if (error instanceof MemberCredentialError) throw new EntityError(422, error.message);
          throw error;
        }
      };
      if (op.method === 'create') {
        if (!admin) adminOnly('عضو تازه اضافه کند');
        const id = str(data.id) || createProjectId();
        if (view.members.some((m) => m.id === id)) throw new EntityError(409, 'عضوی با این شناسه وجود دارد.');
        const member = cleanMember({ ...data, id });
        if (!member) invalid('عضو');
        const saved = withPassword(member, view.members);
        view.members.push(saved);
        entity = redactMemberSecrets(saved);
      } else {
        const i = view.members.findIndex((m) => m.id === op.id);
        if (i < 0) throw notFound('عضو');
        if (op.method === 'delete') {
          if (!admin) adminOnly('عضو را حذف کند');
          entity = redactMemberSecrets(view.members[i]!);
          view.members.splice(i, 1);
        } else {
          // کاربر غیرمدیر فقط ایمیل/تلفن/ظرفیت خودش را تغییر می‌دهد (نه نام، نقش یا سطح دسترسی).
          let patch: Record<string, unknown> = data;
          if (!admin) {
            const me = resolveMember(user, current.members);
            if (!me || me.id !== op.id) adminOnly('اطلاعات عضو دیگری را تغییر دهد');
            const allowed = new Set(['email', 'phone', 'weeklyCapacityHours', 'id']);
            const cur = view.members[i] as unknown as Record<string, unknown>;
            if (Object.entries(data).some(([k, v]) => !allowed.has(k) && JSON.stringify(v) !== JSON.stringify(cur[k]))) {
              adminOnly('نام، نقش یا سطح دسترسی عضو را تغییر دهد');
            }
            patch = Object.fromEntries(Object.entries(data).filter(([k]) => allowed.has(k)));
          }
          const member = cleanMember({ ...view.members[i], ...patch, id: op.id });
          if (!member) invalid('عضو');
          const saved = withPassword(member, view.members.filter((_, idx) => idx !== i));
          view.members[i] = saved;
          entity = redactMemberSecrets(saved);
        }
      }
      break;
    }
    case 'customers': {
      if (op.method === 'create') {
        const id = str(data.id) || createProjectId();
        if (view.customers.some((c) => c.id === id)) throw new EntityError(409, 'مشتری‌ای با این شناسه وجود دارد.');
        const customer = cleanCustomer({ ...data, id });
        if (!customer) invalid('مشتری');
        view.customers.push(customer);
        entity = customer;
      } else {
        const i = view.customers.findIndex((c) => c.id === op.id);
        if (i < 0) throw notFound('مشتری');
        if (op.method === 'delete') {
          if (!admin) adminOnly('مشتری را حذف کند');
          if (current.projects.some((p) => p.customerId === op.id)) throw new EntityError(409, 'این مشتری پروژه دارد؛ به‌جای حذف، وضعیتش را «بایگانی» کنید.');
          entity = view.customers[i];
          view.customers.splice(i, 1);
        } else {
          const customer = cleanCustomer({ ...view.customers[i], ...data, id: op.id });
          if (!customer) invalid('مشتری');
          view.customers[i] = customer;
          entity = customer;
          // نام مشتری روی پروژه‌ها هم‌خوان بماند
          for (const p of view.projects) if (p.customerId === customer.id) p.client = customer.name;
        }
      }
      break;
    }
    case 'pulses': {
      const me = resolveMember(user, current.members);
      const checkProject = (projectId: string) => {
        if (!view.projects.some((p) => p.id === projectId)) throw notFound('پروژه');
        if (!admin && partial.has(projectId)) throw new EntityError(403, 'پالس فقط برای پروژه‌ای ثبت می‌شود که مالک یا مدیر فنی آن هستید.');
      };
      if (op.method === 'create') {
        const projectId = str(data.projectId);
        checkProject(projectId);
        const id = str(data.id) || createProjectId();
        if (current.pulses.some((x) => x.id === id)) throw new EntityError(409, 'پالسی با این شناسه وجود دارد.');
        const pulse = cleanPulse({
          ...data,
          id,
          projectId,
          health: str(data.health) || undefined,
          weekStart: weekStartOf(str(data.weekStart) || getTodayIsoTehran()),
          author: admin && str(data.author) ? str(data.author) : me?.id ?? user.displayName,
          createdAt: now,
          updatedAt: now,
        });
        if (!pulse || !['green', 'yellow', 'red'].includes(str(data.health))) {
          throw new EntityError(422, 'پالس نیاز به پروژه و سلامت (green/yellow/red) دارد.');
        }
        view.pulses.push(pulse);
        entity = pulse;
      } else {
        const i = view.pulses.findIndex((x) => x.id === op.id);
        if (i < 0) throw notFound('پالس');
        const cur = view.pulses[i] as WeeklyPulse;
        if (op.method === 'delete') {
          entity = cur;
          view.pulses.splice(i, 1);
        } else {
          const projectId = data.projectId === undefined ? cur.projectId : str(data.projectId);
          checkProject(projectId);
          if (data.health !== undefined && !['green', 'yellow', 'red'].includes(str(data.health))) throw new EntityError(422, 'سلامت باید green، yellow یا red باشد.');
          const pulse = cleanPulse({
            ...cur,
            ...data,
            id: cur.id,
            projectId,
            weekStart: data.weekStart === undefined ? cur.weekStart : weekStartOf(str(data.weekStart)),
            author: admin && data.author !== undefined ? str(data.author) : cur.author,
            createdAt: cur.createdAt,
            updatedAt: now,
          });
          if (!pulse) invalid('پالس');
          view.pulses[i] = pulse;
          entity = pulse;
        }
      }
      break;
    }
    default:
      throw new EntityError(400, 'نوع موجودیت نامعتبر است.');
  }

  let next: WorkspacePayload;
  try {
    next = admin ? view : mergeScopedWrite(current, normalizeWorkspacePayload({ ...view, revision: current.revision }), user);
  } catch (error) {
    if (error instanceof AccessError) throw new EntityError(403, error.message);
    throw error;
  }
  const validation = validateWorkspace(next);
  if (!validation.ok) throw new EntityError(422, 'داده‌های ارسالی معتبر نیستند.', validation.issues);
  return { next, entity };
}

/** فهرست‌های قابل خواندن برای کاربر (همیشه از scope سرور). */
export function listEntities(workspace: WorkspacePayload, user: AuthUser, kind: EntityKind, projectId?: string): unknown[] {
  const ws = scopeWorkspace(workspace, user).workspace;
  switch (kind) {
    case 'projects':
      return ws.projects;
    case 'members':
      return ws.members;
    case 'customers':
      return ws.customers;
    case 'pulses':
      return projectId ? ws.pulses.filter((x) => x.projectId === projectId) : ws.pulses;
    case 'actions': {
      const p = ws.projects.find((x) => x.id === projectId);
      if (!p) throw notFound('پروژه');
      return p.actions;
    }
    default:
      return [];
  }
}
