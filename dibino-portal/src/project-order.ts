import type { PortalProject } from './types';

/** همان منطق @dnd-kit/arrayMove؛ بدون وابستگی به React (برای API و Docker build). */
function moveArrayItem<T>(array: readonly T[], from: number, to: number): T[] {
  const next = [...array];
  const [item] = next.splice(from, 1);
  if (item === undefined) return next;
  next.splice(to, 0, item);
  return next;
}

/** مرتب‌سازی پایدار پروژه‌ها بر اساس فیلد `order` (و شناسه برای تساوی). */
export function compareProjectOrder(a: { order: number; id: string }, b: { order: number; id: string }): number {
  const d = a.order - b.order;
  return d !== 0 ? d : a.id.localeCompare(b.id);
}

export function sortProjectsByOrder<T extends { order: number; id: string }>(projects: T[]): T[] {
  return [...projects].sort(compareProjectOrder);
}

export function maxProjectOrder(projects: Array<{ order: number }>): number {
  return projects.reduce((max, p) => (Number.isInteger(p.order) && p.order > max ? p.order : max), -1);
}

/** ترتیب پیشنهادی برای پروژهٔ تازه (انتهای فهرست دستی). */
export function nextProjectOrder(projects: Array<{ order: number }>): number {
  return maxProjectOrder(projects) + 1;
}

/**
 * بعد از نرمال‌سازی: اگر `order` تکراری یا برای همهٔ پروژه‌ها یکسان است (دادهٔ قدیمی)،
 * ترتیب فعلی آرایهٔ ذخیره‌شده را به‌عنوان ترتیب پایدار حفظ می‌کند.
 */
export function ensureProjectOrders(projects: PortalProject[]): PortalProject[] {
  if (projects.length <= 1) {
    return projects.map((p, i) => ({
      ...p,
      order: Number.isInteger(p.order) && p.order >= 0 ? p.order : i,
      defaultOrder: Number.isInteger(p.defaultOrder) && p.defaultOrder >= 0 ? p.defaultOrder : i,
    }));
  }

  const orders = projects.map((p) => p.order);
  const uniqueOrders = new Set(orders);
  const allSame = uniqueOrders.size === 1;
  const hasDuplicate = uniqueOrders.size !== projects.length;

  if (!allSame && !hasDuplicate && orders.every((o) => Number.isInteger(o) && o >= 0)) {
    return projects.map((p, i) => ({
      ...p,
      defaultOrder: Number.isInteger(p.defaultOrder) && p.defaultOrder >= 0 ? p.defaultOrder : p.order ?? i,
    }));
  }

  const withIndex = projects.map((p, index) => ({ p, index }));
  withIndex.sort((a, b) => {
    const ao = Number.isInteger(a.p.order) && a.p.order >= 0 ? a.p.order : a.index;
    const bo = Number.isInteger(b.p.order) && b.p.order >= 0 ? b.p.order : b.index;
    return ao - bo || a.index - b.index;
  });

  return withIndex.map(({ p, index }, i) => ({
    ...p,
    order: i,
    defaultOrder: Number.isInteger(p.defaultOrder) && p.defaultOrder >= 0 ? p.defaultOrder : index,
  }));
}

/** جابه‌جایی یک پروژه در فهرست کامل workspace و بازشماره‌گذاری `order`. */
export function sortableMoveIds(ids: string[], fromId: string, toId: string): string[] {
  const oldIndex = ids.indexOf(fromId);
  const newIndex = ids.indexOf(toId);
  if (oldIndex < 0 || newIndex < 0) return ids;
  return moveArrayItem(ids, oldIndex, newIndex);
}

function applyOrderFromIds(projects: PortalProject[], orderedIds: string[]): PortalProject[] {
  const orderById = new Map(orderedIds.map((id, i) => [id, i]));
  return projects.map((p) => {
    const next = orderById.get(p.id);
    return next === undefined ? p : { ...p, order: next };
  });
}

/** جابه‌جایی در کل workspace (همهٔ پروژه‌ها). */
export function reorderWorkspaceProjects(projects: PortalProject[], fromId: string, toId: string): PortalProject[] {
  if (fromId === toId) return projects;
  const ids = sortProjectsByOrder(projects).map((p) => p.id);
  const oldIndex = ids.indexOf(fromId);
  const newIndex = ids.indexOf(toId);
  if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return projects;
  return applyOrderFromIds(projects, moveArrayItem(ids, oldIndex, newIndex));
}

/**
 * جابه‌جایی فقط در فهرست فعلی (مثلاً بعد از فیلتر)، بدون به‌هم‌زدن ترتیب نسبی پروژه‌های بیرون از نما.
 * `viewIds` همان ترتیب نمایشی فعلی است.
 */
export function reorderProjectsInView(
  projects: PortalProject[],
  viewIds: string[],
  fromId: string,
  toId: string,
): PortalProject[] {
  if (fromId === toId || !viewIds.length) return projects;
  const vi = viewIds.indexOf(fromId);
  const ti = viewIds.indexOf(toId);
  if (vi < 0 || ti < 0 || vi === ti) return projects;

  const newViewIds = moveArrayItem(viewIds, vi, ti);
  const allIds = sortProjectsByOrder(projects).map((p) => p.id);
  const viewSet = new Set(viewIds);
  const merged: string[] = [];
  let inserted = false;
  for (const id of allIds) {
    if (!viewSet.has(id)) merged.push(id);
    else if (!inserted) {
      merged.push(...newViewIds);
      inserted = true;
    }
  }
  if (!inserted) merged.push(...newViewIds);
  return applyOrderFromIds(projects, merged);
}

/** خطای اعتبارسنجی فهرست ترتیب (وضعیت HTTP پیشنهادی را همراه دارد). */
export class ProjectReorderError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ProjectReorderResult {
  projects: PortalProject[];
  /** شناسهٔ پروژه‌هایی که مقدار `order` آن‌ها تغییر کرد. */
  changedIds: string[];
}

/**
 * اعمال ترتیب دستی از روی فهرست شناسه یا کد پروژه.
 * - اگر همهٔ پروژه‌ها آمده باشند، دقیقاً به همان ترتیب شماره‌گذاری می‌شوند (۰..n-1).
 * - اگر فقط بخشی آمده باشد (مثلاً بدون بایگانی‌ها)، همان پروژه‌ها در جایگاه‌هایی که الان در ترتیب دستی دارند
 *   به ترتیب جدید چیده می‌شوند و بقیه سر جای خود می‌مانند (مثل reorderProjectsInView).
 */
export function applyProjectOrderList(projects: PortalProject[], refs: readonly string[]): ProjectReorderResult {
  if (!refs.length) throw new ProjectReorderError(400, 'فهرست پروژه‌ها خالی است.');
  const wanted: string[] = [];
  const seen = new Set<string>();
  for (const raw of refs) {
    const ref = typeof raw === 'string' ? raw.trim() : '';
    if (!ref) throw new ProjectReorderError(400, 'شناسهٔ پروژه نامعتبر است.');
    const p = projects.find((x) => x.id === ref) ?? projects.find((x) => x.code === ref);
    if (!p) throw new ProjectReorderError(404, `پروژه پیدا نشد: ${ref}`);
    if (seen.has(p.id)) throw new ProjectReorderError(400, `پروژه تکراری در فهرست: ${ref}`);
    seen.add(p.id);
    wanted.push(p.id);
  }

  const allIds = sortProjectsByOrder(projects).map((p) => p.id);
  let merged: string[];
  if (wanted.length === allIds.length) {
    merged = wanted;
  } else {
    let k = 0;
    merged = allIds.map((id) => (seen.has(id) ? (wanted[k++] as string) : id));
  }
  const orderById = new Map(merged.map((id, i) => [id, i]));
  const changedIds: string[] = [];
  const next = projects.map((p) => {
    const o = orderById.get(p.id);
    if (o === undefined || o === p.order) return p;
    changedIds.push(p.id);
    return { ...p, order: o };
  });
  return { projects: next, changedIds };
}
