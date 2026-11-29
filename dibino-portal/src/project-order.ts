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

export function reorderWorkspaceProjects(projects: PortalProject[], fromId: string, toId: string): PortalProject[] {
  if (fromId === toId) return projects;
  const ordered = sortProjectsByOrder(projects);
  const fromIndex = ordered.findIndex((p) => p.id === fromId);
  const toIndex = ordered.findIndex((p) => p.id === toId);
  if (fromIndex < 0 || toIndex < 0) return projects;
  const [moved] = ordered.splice(fromIndex, 1);
  if (!moved) return projects;
  ordered.splice(toIndex, 0, moved);
  const orderById = new Map(ordered.map((p, i) => [p.id, i]));
  return projects.map((p) => {
    const next = orderById.get(p.id);
    return next === undefined ? p : { ...p, order: next };
  });
}