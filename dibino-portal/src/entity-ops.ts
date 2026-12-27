/**
 * عملیات تک‌موجودیتی (ساخت/ویرایش/حذف) روی سند workspace.
 *
 * - تابع خالص است: آخرین نسخهٔ سند را می‌گیرد و نسخهٔ بعدی را برمی‌گرداند؛
 *   مسیرهای API آن را داخل `repo.update` (قفل فایل) اجرا می‌کنند تا اتمیک باشد.
 * - کاربر غیرمدیر روی «نمای scope‌شدهٔ خودش» تغییر می‌دهد و نتیجه با `mergeScopedWrite`
 *   ادغام می‌شود؛ یعنی دقیقاً همان قواعد دسترسی PUT /api/workspace اعمال می‌شود.
 */
import { AccessError, canUserWrite, hasPermission, isAdmin, mergeScopedWrite, preserveVaultSecrets, resolveMember, sanitizeVaultCredentialForClient, scopeWorkspace } from './access';
import {
  applyMemberCredentials,
  extractPasswordFromEntity,
  MemberCredentialError,
  redactMemberSecrets,
} from '../lib/member-credentials';
import { appendPreviousCodeNote } from './erp-domain';
import type { ErpMeeting, VaultAccessGrant, VaultCredential } from './erp-domain';
import { weekStartOf } from './dashboard';
import { applyApprovedCancellationToWorkDay, applyApprovedCorrectionToWorkDay, correctionKindOf, timeToMinutes } from './hr-domain';
import type { AttendanceCorrectionRequest, LeaveRequest, WorkDay } from './hr-domain';
import { getTodayIsoTehran } from './jalali';
import { createProjectId } from './project-domain';
import { nextProjectOrder, sortProjectsByOrder } from './project-order';
import type { ProjectAction } from './project-domain';
import type { AuthUser, CustomerRecord, PortalProject, WeeklyPulse, WorkspaceMember, WorkspacePayload } from './types';
import { normalizeWorkspacePayload } from './workspace-config';
import { ActionSchema, validateWorkspace } from './workspace-schema';
import type { ValidationIssue } from './workspace-schema';

export type EntityKind =
  | 'projects'
  | 'actions'
  | 'members'
  | 'customers'
  | 'pulses'
  | 'workDays'
  | 'attendanceCorrections'
  | 'leaveRequests'
  | 'erpMeetings'
  | 'vaultCredentials'
  | 'vaultGrants';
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

const canWrite = (user: AuthUser) => canUserWrite(user);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const notFound = (what: string) => new EntityError(404, `${what} پیدا نشد.`);
const adminOnly = (what: string) => {
  throw new EntityError(403, `نقش شما مجوز این کار را ندارد (${what}).`);
};

function cleanProject(raw: unknown): PortalProject | null {
  return normalizeWorkspacePayload({ projects: [raw] }).projects[0] ?? null;
}
function cleanMember(raw: unknown, roles: WorkspacePayload['roles']): WorkspaceMember | null {
  return normalizeWorkspacePayload({ roles, members: [raw] }).members[0] ?? null;
}
function cleanCustomer(raw: unknown): CustomerRecord | null {
  return normalizeWorkspacePayload({ customers: [raw] }).customers[0] ?? null;
}
function cleanPulse(raw: unknown): WeeklyPulse | null {
  return normalizeWorkspacePayload({ pulses: [raw] }).pulses[0] ?? null;
}
function cleanWorkDay(raw: unknown): WorkDay | null {
  return normalizeWorkspacePayload({ workDays: [raw] }).workDays[0] ?? null;
}
function cleanCorrection(raw: unknown): AttendanceCorrectionRequest | null {
  return normalizeWorkspacePayload({ attendanceCorrections: [raw] }).attendanceCorrections[0] ?? null;
}
function cleanLeave(raw: unknown): LeaveRequest | null {
  return normalizeWorkspacePayload({ leaveRequests: [raw] }).leaveRequests[0] ?? null;
}
function cleanErpMeeting(raw: unknown): ErpMeeting | null {
  return normalizeWorkspacePayload({ erpMeetings: [raw] }).erpMeetings[0] ?? null;
}
function cleanVaultCredential(raw: unknown): VaultCredential | null {
  return normalizeWorkspacePayload({ vaultCredentials: [raw] }).vaultCredentials[0] ?? null;
}
function cleanVaultGrant(raw: unknown): VaultAccessGrant | null {
  return normalizeWorkspacePayload({ vaultGrants: [raw] }).vaultGrants[0] ?? null;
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
    throw new EntityError(
      422,
      'داده‌های اقدام معتبر نیستند.',
      parsed.error.issues.slice(0, 20).map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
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

export function applyEntityOp(
  current: WorkspacePayload,
  user: AuthUser,
  op: EntityOp,
  now = new Date().toISOString(),
): EntityResult {
  if (!canWrite(user)) throw new EntityError(403, 'حساب شما فقط اجازهٔ مشاهده دارد.');
  const admin = isAdmin(user);
  const canEditAllProjects = hasPermission(user, 'projects.edit_all');
  const canEditOwnProjects = hasPermission(user, 'projects.edit_own');
  const canDeleteProjects = hasPermission(user, 'projects.delete');
  const canEditCustomers = hasPermission(user, 'customers.edit');
  const canDeleteCustomers = hasPermission(user, 'customers.delete');
  const canManageMembers = hasPermission(user, 'members.manage');
  const canManageHr = hasPermission(user, 'hr.manage');
  const canSelfHr = hasPermission(user, 'hr.self');
  const canManageTeamMeetings = hasPermission(user, 'meetings.manage_team');
  const canManageVault = hasPermission(user, 'vault.manage');
  const scoped = scopeWorkspace(current, user);
  const view: WorkspacePayload = structuredClone(admin ? current : scoped.workspace);
  const partial = new Set(scoped.access.partialProjectIds);
  const data = obj(op.data);
  const me = resolveMember(user, current.members);
  let entity: unknown = null;

  switch (op.kind) {
    case 'projects': {
      if (op.method === 'create') {
        if (!canEditAllProjects && !canEditOwnProjects) adminOnly('پروژهٔ جدید بسازد');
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
          history: Array.isArray(data.history) ? data.history : [],
        });
        if (!project) invalid('پروژه');
        view.projects.push(project);
        entity = project;
      } else {
        const i = view.projects.findIndex((p) => p.id === op.id);
        if (i < 0) throw notFound('پروژه');
        if (op.method === 'delete') {
          if (!canDeleteProjects) adminOnly('پروژه را حذف کند (بایگانی کنید)');
          entity = view.projects[i];
          view.projects.splice(i, 1);
          view.pulses = view.pulses.filter((x) => x.projectId !== op.id);
        } else {
          if (!canEditAllProjects && !canEditOwnProjects) adminOnly('پروژه را ویرایش کند');
          if (!canEditAllProjects && partial.has(op.id as string)) throw new EntityError(403, 'در این پروژه فقط اقدام‌های خودتان را می‌توانید تغییر دهید.');
          const cur = view.projects[i] as PortalProject;
          const code = data.code === undefined ? cur.code : str(data.code);
          if (code !== cur.code && current.projects.some((p) => p.code === code && p.id !== cur.id)) throw new EntityError(409, 'این کد پروژه قبلاً استفاده شده است.');
          const nextNotes = appendPreviousCodeNote(
            cur.code,
            code,
            data.notes === undefined ? cur.notes : str(data.notes),
          );
          const merged = cleanProject({
            ...cur,
            ...data,
            id: cur.id,
            notes: nextNotes,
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
      if (!canEditAllProjects && !canEditOwnProjects) adminOnly('اقدام‌های پروژه را تغییر دهد');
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
          const prevAction = project.actions[i]!;
          const mergedRaw: Record<string, unknown> = { ...(prevAction as unknown as Record<string, unknown>), ...data, id: op.id };
          const nextStatus = str(mergedRaw.status) || prevAction.status;
          if (nextStatus === 'done' && !str(mergedRaw.completedAt)) {
            mergedRaw.completedAt = getTodayIsoTehran();
          } else if (nextStatus !== 'done' && prevAction.status === 'done' && data.completedAt === undefined) {
            mergedRaw.completedAt = '';
          }
          const action = cleanAction(mergedRaw);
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
      if (password && !canManageMembers) adminOnly('رمز ورود اعضا را تعیین کند');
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
        if (!canManageMembers) adminOnly('عضو تازه اضافه کند');
        const id = str(data.id) || createProjectId();
        if (view.members.some((m) => m.id === id)) throw new EntityError(409, 'عضوی با این شناسه وجود دارد.');
        const member = cleanMember({ ...data, id }, current.roles);
        if (!member) invalid('عضو');
        const saved = withPassword(member, view.members);
        view.members.push(saved);
        entity = redactMemberSecrets(saved);
      } else {
        const i = view.members.findIndex((m) => m.id === op.id);
        if (i < 0) throw notFound('عضو');
        if (op.method === 'delete') {
          if (!canManageMembers) adminOnly('عضو را حذف کند');
          entity = redactMemberSecrets(view.members[i]!);
          view.members.splice(i, 1);
        } else {
          let patch: Record<string, unknown> = data;
          if (!canManageMembers) {
            if (!canSelfHr) adminOnly('اطلاعات عضو را تغییر دهد');
            if (!me || me.id !== op.id) adminOnly('اطلاعات عضو دیگری را تغییر دهد');
            const allowed = new Set(['email', 'phone', 'weeklyCapacityHours', 'id', 'password']);
            const cur = view.members[i] as unknown as Record<string, unknown>;
            if (Object.entries(data).some(([k, v]) => !allowed.has(k) && JSON.stringify(v) !== JSON.stringify(cur[k]))) {
              adminOnly('نام، نقش یا برنامهٔ کاری عضو را تغییر دهد');
            }
            patch = Object.fromEntries(Object.entries(data).filter(([k]) => allowed.has(k)));
          }
          const mergedMemberInput = patch.title !== undefined && patch.roleId === undefined ? { ...view.members[i], ...patch, roleId: '', id: op.id } : { ...view.members[i], ...patch, id: op.id };
          const member = cleanMember(mergedMemberInput, current.roles);
          if (!member) invalid('عضو');
          const saved = withPassword(member, view.members);
          view.members[i] = saved;
          entity = redactMemberSecrets(saved);
        }
      }
      break;
    }
    case 'customers': {
      if (op.method === 'create') {
        if (!canEditCustomers) adminOnly('مشتری جدید اضافه کند');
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
          if (!canDeleteCustomers) adminOnly('مشتری را حذف کند');
          if (current.projects.some((p) => p.customerId === op.id)) throw new EntityError(409, 'این مشتری پروژه دارد؛ به‌جای حذف، وضعیتش را «بایگانی» کنید.');
          entity = view.customers[i];
          view.customers.splice(i, 1);
        } else {
          if (!canEditCustomers) adminOnly('اطلاعات مشتری را ویرایش کند');
          const customer = cleanCustomer({ ...view.customers[i], ...data, id: op.id });
          if (!customer) invalid('مشتری');
          view.customers[i] = customer;
          entity = customer;
          for (const p of view.projects) if (p.customerId === customer.id) p.client = customer.name;
        }
      }
      break;
    }
    case 'pulses': {
      const checkProject = (projectId: string) => {
        if (!canEditAllProjects && !canEditOwnProjects) adminOnly('پالس هفتگی ثبت یا ویرایش کند');
        if (!view.projects.some((p) => p.id === projectId)) throw notFound('پروژه');
        if (!canEditAllProjects && partial.has(projectId)) throw new EntityError(403, 'پالس فقط برای پروژه‌ای ثبت می‌شود که مالک یا مدیر فنی آن هستید.');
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
          author: canEditAllProjects && str(data.author) ? str(data.author) : me?.id ?? user.displayName,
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
            author: canEditAllProjects && data.author !== undefined ? str(data.author) : cur.author,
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
    case 'workDays': {
      view.workDays ??= [];
      if (op.method === 'create') {
        if (!canManageHr && !canSelfHr) adminOnly('روز کاری ثبت کند');
        const memberId = canManageHr && str(data.memberId) ? str(data.memberId) : me?.id ?? '';
        if (!memberId) throw new EntityError(422, 'عضو متناظر برای ثبت روز کاری مشخص نیست.');
        const date = str(data.date).slice(0, 10) || getTodayIsoTehran();
        if (current.workDays.some((w) => w.memberId === memberId && w.date === date)) {
          throw new EntityError(409, 'برای این تاریخ روز کاری از قبل ثبت شده است.');
        }
        const id = str(data.id) || createProjectId();
        const wd = cleanWorkDay({ ...data, id, memberId, date, updatedAt: now });
        if (!wd) invalid('روز کاری');
        if (wd.status === 'closed' && !wd.eodReport.trim()) {
          throw new EntityError(422, 'برای بستن روز کاری، ثبت گزارش پایان روز الزامی است.');
        }
        view.workDays.push(wd);
        entity = wd;
      } else {
        const i = view.workDays.findIndex((w) => w.id === op.id);
        if (i < 0) throw notFound('روز کاری');
        const cur = view.workDays[i]!;
        if (op.method === 'delete') {
          if (!canManageHr) adminOnly('روز کاری را حذف کند');
          entity = cur;
          view.workDays.splice(i, 1);
        } else {
          if (!canManageHr && !canSelfHr) adminOnly('روز کاری را ویرایش کند');
          const wd = cleanWorkDay({ ...cur, ...data, id: cur.id, memberId: cur.memberId, date: cur.date, updatedAt: now });
          if (!wd) invalid('روز کاری');
          if (wd.status === 'closed' && !wd.eodReport.trim()) {
            throw new EntityError(422, 'برای بستن روز کاری، ثبت گزارش پایان روز الزامی است.');
          }
          view.workDays[i] = wd;
          entity = wd;
        }
      }
      break;
    }
    case 'attendanceCorrections': {
      view.attendanceCorrections ??= [];
      if (op.method === 'create') {
        if (!canManageHr && !canSelfHr) adminOnly('درخواست اصلاح تردد ثبت کند');
        const memberId = canManageHr && str(data.memberId) ? str(data.memberId) : me?.id ?? '';
        if (!memberId) throw new EntityError(422, 'عضو متناظر برای ثبت درخواست اصلاح تردد مشخص نیست.');
        const id = str(data.id) || createProjectId();
        const corr = cleanCorrection({
          ...data,
          id,
          memberId,
          status: 'pending',
          reviewerId: '',
          reviewedAt: '',
          managerNote: '',
          createdAt: now,
          updatedAt: now,
        });
        if (!corr) throw new EntityError(422, 'تاریخ و شرح اصلاح تردد الزامی است.');
        if (correctionKindOf(corr) === 'cancellation') {
          // ابطال: رکورد هدف باید از ترددهای فعالِ همان همکار و همان روز باشد؛ ساعت پیشنهادی بی‌معناست.
          const day = (view.workDays ?? []).find((w) => w.memberId === corr.memberId && w.date === corr.date);
          const target = day?.entries.find((e) => e.id === corr.entryId);
          if (!corr.entryId || !day || !target) {
            throw new EntityError(422, 'برای ابطال تردد، انتخاب یک رکورد تردد موجود در همان روز الزامی است.');
          }
          corr.workDayId = day.id;
          corr.proposedCheckIn = '';
          corr.proposedCheckOut = '';
          corr.targetEntryType = target.type;
          corr.targetEntryAt = target.at;
        } else {
          corr.kind = 'correction';
        }
        view.attendanceCorrections.push(corr);
        entity = corr;
      } else {
        const i = view.attendanceCorrections.findIndex((c) => c.id === op.id);
        if (i < 0) throw notFound('درخواست اصلاح تردد');
        const cur = view.attendanceCorrections[i]!;
        if (op.method === 'delete') {
          if (!canManageHr) adminOnly('درخواست اصلاح تردد را حذف کند');
          entity = cur;
          view.attendanceCorrections.splice(i, 1);
        } else {
          if (!canManageHr) adminOnly('درخواست اصلاح تردد را بررسی و تأیید/رد کند');
          const nextStatus = str(data.status) || cur.status;
          const managerNote = data.managerNote === undefined ? cur.managerNote : str(data.managerNote);
          if (nextStatus === 'rejected' && !managerNote) {
            throw new EntityError(422, 'هنگام رد درخواست اصلاح تردد، نوشتن توضیح مدیریت الزامی است.');
          }
          const corr = cleanCorrection({
            ...cur,
            ...data,
            id: cur.id,
            memberId: cur.memberId,
            status: nextStatus,
            managerNote,
            reviewerId: nextStatus !== 'pending' ? me?.id ?? user.username : cur.reviewerId,
            reviewedAt: nextStatus !== 'pending' ? now : cur.reviewedAt,
            createdAt: cur.createdAt,
            updatedAt: now,
          });
          if (!corr) invalid('درخواست اصلاح تردد');
          // نوع درخواست و رکورد هدف پس از ثبت قابل تغییر نیستند؛ مدیر فقط وضعیت/توضیح را تعیین می‌کند.
          corr.kind = cur.kind;
          corr.entryId = cur.entryId;
          corr.targetEntryType = cur.targetEntryType;
          corr.targetEntryAt = cur.targetEntryAt;
          view.attendanceCorrections[i] = corr;
          // با تأیید مدیریت، تردد طبق درخواست روی روز کاری اعمال می‌شود (بخش ۵.۵ PRD).
          if (cur.status !== 'approved' && corr.status === 'approved') {
            view.workDays ??= [];
            const wdIdx = view.workDays.findIndex(
              (w) => (corr.workDayId && w.id === corr.workDayId) || (w.memberId === corr.memberId && w.date === corr.date),
            );
            if (correctionKindOf(corr) === 'cancellation') {
              const existingWd = wdIdx >= 0 ? view.workDays[wdIdx] : undefined;
              if (!existingWd?.entries.some((e) => e.id === corr.entryId)) {
                throw new EntityError(422, 'رکورد تردد مورد نظر برای ابطال دیگر وجود ندارد.');
              }
              const updatedWd = applyApprovedCancellationToWorkDay(existingWd, corr, now);
              if (updatedWd) view.workDays[wdIdx] = updatedWd;
              else view.workDays.splice(wdIdx, 1);
            } else {
              const updatedWd = applyApprovedCorrectionToWorkDay(
                wdIdx >= 0 ? view.workDays[wdIdx] : undefined,
                corr,
                now,
                createProjectId,
              );
              if (wdIdx >= 0) view.workDays[wdIdx] = updatedWd;
              else view.workDays.push(updatedWd);
            }
          }
          entity = corr;
        }
      }
      break;
    }
    case 'leaveRequests': {
      view.leaveRequests ??= [];
      if (op.method === 'create') {
        if (!canManageHr && !canSelfHr) adminOnly('درخواست مرخصی ثبت کند');
        const memberId = canManageHr && str(data.memberId) ? str(data.memberId) : me?.id ?? '';
        if (!memberId) throw new EntityError(422, 'عضو متناظر برای ثبت مرخصی مشخص نیست.');
        const id = str(data.id) || createProjectId();
        const leave = cleanLeave({
          ...data,
          id,
          memberId,
          status: str(data.status) === 'draft' ? 'draft' : 'pending',
          reviewerId: '',
          reviewedAt: '',
          managerNote: '',
          createdAt: now,
          updatedAt: now,
        });
        if (!leave) throw new EntityError(422, 'نوع مرخصی، تاریخ شروع و تاریخ پایان الزامی است.');
        if (leave.toDate < leave.fromDate) throw new EntityError(422, 'تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.');
        if (!leave.fullDay) {
          const s = timeToMinutes(leave.fromTime);
          const e = timeToMinutes(leave.toTime);
          if (s === null || e === null || e <= s) {
            throw new EntityError(422, 'در مرخصی ساعتی، ساعت شروع و پایان معتبر الزامی است.');
          }
        }
        view.leaveRequests.push(leave);
        entity = leave;
      } else {
        const i = view.leaveRequests.findIndex((l) => l.id === op.id);
        if (i < 0) throw notFound('درخواست مرخصی');
        const cur = view.leaveRequests[i]!;
        if (op.method === 'delete') {
          if (!canManageHr) adminOnly('درخواست مرخصی را حذف کند');
          entity = cur;
          view.leaveRequests.splice(i, 1);
        } else {
          if (!canManageHr && !canSelfHr) adminOnly('درخواست مرخصی را تغییر دهد');
          const nextStatus = str(data.status) || cur.status;
          if (!canManageHr) {
            if (cur.status !== 'pending' && cur.status !== 'draft') {
              throw new EntityError(403, 'مرخصی تأیید یا ردشده فقط با مجوز مدیریت منابع انسانی قابل تغییر است.');
            }
            if (nextStatus !== 'cancelled' && nextStatus !== 'pending' && nextStatus !== 'draft') {
              adminOnly('مرخصی را تأیید یا رد کند');
            }
          }
          const managerNote = canManageHr && data.managerNote !== undefined ? str(data.managerNote) : cur.managerNote;
          if (nextStatus === 'rejected' && !managerNote) {
            throw new EntityError(422, 'هنگام رد مرخصی، نوشتن توضیح مدیریت الزامی است.');
          }
          const reviewed = canManageHr && (nextStatus === 'approved' || nextStatus === 'rejected');
          const leave = cleanLeave({
            ...cur,
            ...(canManageHr
              ? data
              : cur.status === 'draft'
                ? {
                    leaveType: data.leaveType ?? cur.leaveType,
                    fromDate: data.fromDate ?? cur.fromDate,
                    toDate: data.toDate ?? cur.toDate,
                    fullDay: data.fullDay ?? cur.fullDay,
                    fromTime: data.fromTime ?? cur.fromTime,
                    toTime: data.toTime ?? cur.toTime,
                    memberNote: data.memberNote ?? cur.memberNote,
                    status: nextStatus,
                  }
                : { status: nextStatus, memberNote: data.memberNote ?? cur.memberNote }),
            id: cur.id,
            memberId: cur.memberId,
            status: nextStatus,
            managerNote,
            reviewerId: reviewed ? me?.id ?? user.username : cur.reviewerId,
            reviewedAt: reviewed ? now : cur.reviewedAt,
            createdAt: cur.createdAt,
            updatedAt: now,
          });
          if (!leave) invalid('درخواست مرخصی');
          if (leave.toDate < leave.fromDate) throw new EntityError(422, 'تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.');
          view.leaveRequests[i] = leave;
          entity = leave;
        }
      }
      break;
    }
    case 'erpMeetings': {
      view.erpMeetings ??= [];
      const validateMeeting = (m: ErpMeeting) => {
        if (m.kind === 'project' && !m.projectId) {
          throw new EntityError(422, 'برای جلسهٔ پروژه انتخاب پروژهٔ مرتبط الزامی است.');
        }
        if (m.deliveryMode === 'online' && !m.onlineUrl) {
          throw new EntityError(422, 'برای جلسهٔ آنلاین ثبت لینک جلسه الزامی است.');
        }
        for (const a of m.attendees) {
          if (a.kind === 'guest' && (!a.guestName.trim() || !a.guestDescription.trim())) {
            throw new EntityError(422, 'برای مهمان تایپی ثبت نام و توضیح هویت هر دو الزامی است.');
          }
        }
        if (m.manualStatus === 'held' && !m.outcome.trim() && !m.minutesUrl.trim()) {
          throw new EntityError(422, 'وقتی جلسه «برگزار شد» ثبت می‌شود، نتیجه یا لینک صورت‌جلسه الزامی است.');
        }
        if (m.manualStatus === 'not-held' && !m.notHeldReason.trim()) {
          throw new EntityError(422, 'وقتی جلسه «برگزار نشد» ثبت می‌شود، نوشتن علت الزامی است.');
        }
      };

      if (op.method === 'create') {
        const kind = str(data.kind) === 'team' ? 'team' : 'project';
        if (kind === 'team' && !canManageTeamMeetings) adminOnly('جلسهٔ تیمی بسازد');
        if (kind === 'project' && !canManageTeamMeetings && !canEditAllProjects && !canEditOwnProjects) adminOnly('جلسهٔ پروژه بسازد');
        const id = str(data.id) || createProjectId();
        if (current.erpMeetings.some((x) => x.id === id)) throw new EntityError(409, 'جلسه‌ای با این شناسه وجود دارد.');
        const meeting = cleanErpMeeting({
          ...data,
          id,
          kind,
          createdBy: me?.id ?? user.username,
          createdAt: now,
          updatedAt: now,
        });
        if (!meeting) throw new EntityError(422, 'عنوان، تاریخ و ساعت شروع جلسه الزامی است.');
        validateMeeting(meeting);
        view.erpMeetings.push(meeting);
        entity = meeting;
      } else {
        const i = view.erpMeetings.findIndex((x) => x.id === op.id);
        if (i < 0) throw notFound('جلسه');
        const cur = view.erpMeetings[i]!;
        if (op.method === 'delete') {
          if (!canManageTeamMeetings && cur.kind === 'team') adminOnly('جلسهٔ تیمی را حذف کند');
          entity = cur;
          view.erpMeetings.splice(i, 1);
        } else {
          if (!canManageTeamMeetings && cur.kind === 'team') adminOnly('جلسهٔ تیمی را ویرایش کند');
          const meeting = cleanErpMeeting({
            ...cur,
            ...data,
            id: cur.id,
            createdBy: cur.createdBy,
            createdAt: cur.createdAt,
            updatedAt: now,
          });
          if (!meeting) invalid('جلسه');
          validateMeeting(meeting);
          view.erpMeetings[i] = meeting;
          entity = meeting;
        }
      }
      break;
    }
    case 'vaultCredentials': {
      if (!canManageVault) adminOnly('گاوصندوق اعتبارنامه‌ها را مدیریت کند');
      view.vaultCredentials ??= [];
      if (op.method === 'create') {
        const id = str(data.id) || createProjectId();
        if (current.vaultCredentials.some((x) => x.id === id)) throw new EntityError(409, 'اعتبارنامه‌ای با این شناسه وجود دارد.');
        const cred = cleanVaultCredential({
          ...data,
          id,
          createdBy: me?.id ?? user.username,
          createdAt: now,
          updatedAt: now,
        });
        if (!cred) throw new EntityError(422, 'عنوان و نوع اعتبارنامه الزامی است.');
        view.vaultCredentials.push(cred);
        entity = sanitizeVaultCredentialForClient(cred);
      } else {
        const i = view.vaultCredentials.findIndex((x) => x.id === op.id);
        if (i < 0) throw notFound('اعتبارنامه');
        const cur = view.vaultCredentials[i]!;
        if (op.method === 'delete') {
          entity = sanitizeVaultCredentialForClient(cur);
          view.vaultCredentials.splice(i, 1);
          view.vaultGrants = (view.vaultGrants ?? []).filter((g) => g.credentialId !== op.id);
        } else {
          const nextCipher =
            data.secretCiphertext === undefined
              ? cur.secretCiphertext
              : typeof data.secretCiphertext === 'string'
                ? data.secretCiphertext
                : cur.secretCiphertext;
          const cred = cleanVaultCredential({
            ...cur,
            ...data,
            id: cur.id,
            secretCiphertext: nextCipher,
            hasSecret: Boolean(nextCipher),
            createdBy: cur.createdBy,
            createdAt: cur.createdAt,
            updatedAt: now,
          });
          if (!cred) invalid('اعتبارنامه');
          view.vaultCredentials[i] = cred;
          entity = sanitizeVaultCredentialForClient(cred);
        }
      }
      break;
    }
    case 'vaultGrants': {
      if (!canManageVault) adminOnly('دسترسی افراد به گاوصندوق را تغییر دهد');
      view.vaultGrants ??= [];
      if (op.method === 'create') {
        const credentialId = str(data.credentialId);
        const memberId = str(data.memberId);
        if (!(current.vaultCredentials ?? []).some((c) => c.id === credentialId)) throw notFound('اعتبارنامه');
        if (!current.members.some((m) => m.id === memberId)) throw notFound('همکار');
        const existing = view.vaultGrants.find((g) => g.credentialId === credentialId && g.memberId === memberId);
        if (existing) {
          entity = existing;
          break;
        }
        const id = str(data.id) || createProjectId();
        const grant = cleanVaultGrant({
          id,
          credentialId,
          memberId,
          grantedAt: now,
          grantedBy: me?.id ?? user.username,
        });
        if (!grant) invalid('تخصیص دسترسی');
        view.vaultGrants.push(grant);
        entity = grant;
      } else if (op.method === 'delete') {
        const i = view.vaultGrants.findIndex((g) => g.id === op.id);
        if (i < 0) throw notFound('تخصیص دسترسی');
        entity = view.vaultGrants[i];
        view.vaultGrants.splice(i, 1);
      } else {
        throw new EntityError(400, 'ویرایش تخصیص دسترسی پشتیبانی نمی‌شود؛ حذف و دوباره ثبت کنید.');
      }
      break;
    }
    default:
      throw new EntityError(400, 'نوع موجودیت نامعتبر است.');
  }

  let next: WorkspacePayload;
  try {
    next = admin || (op.kind === 'vaultCredentials' && canManageVault) ? (op.kind === 'vaultCredentials' ? view : preserveVaultSecrets(current, view)) : mergeScopedWrite(current, normalizeWorkspacePayload({ ...view, revision: current.revision }), user);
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
      // ترتیب دستی (همان ترتیبی که صفحهٔ پروژه‌ها در حالت «دستی» نشان می‌دهد).
      return sortProjectsByOrder(ws.projects);
    case 'members':
      return ws.members;
    case 'customers':
      return ws.customers;
    case 'pulses':
      return projectId ? ws.pulses.filter((x) => x.projectId === projectId) : ws.pulses;
    case 'workDays':
      return ws.workDays ?? [];
    case 'attendanceCorrections':
      return ws.attendanceCorrections ?? [];
    case 'leaveRequests':
      return ws.leaveRequests ?? [];
    case 'erpMeetings':
      return projectId ? (ws.erpMeetings ?? []).filter((m) => m.projectId === projectId) : (ws.erpMeetings ?? []);
    case 'vaultCredentials':
      return projectId ? (ws.vaultCredentials ?? []).filter((c) => c.projectId === projectId) : (ws.vaultCredentials ?? []);
    case 'vaultGrants':
      return ws.vaultGrants ?? [];
    case 'actions': {
      const p = ws.projects.find((x) => x.id === projectId);
      if (!p) throw notFound('پروژه');
      return p.actions;
    }
    default:
      return [];
  }
}
