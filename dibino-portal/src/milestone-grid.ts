/**
 * ویرایش مایلستون‌های همهٔ پروژه‌ها از یک جدول Excel‌مانند (صفحهٔ «مایلستون‌ها»).
 * جدول فقط ردیف‌های نمایش‌داده‌شده (shownIds) را می‌بیند؛ مایلستون‌های بیرون از فیلتر دست نمی‌خورند.
 */
import type { MilestoneStatus, ProjectMilestone } from './project-domain';
import type { WorkspacePayload } from './types';

export interface MilestoneGridRow {
  id: string;
  projectId: string;
  title: string;
  output: string;
  customerDeadline: string;
  developerDeadline: string;
  actualDeliveryDate: string;
  status: MilestoneStatus;
}

export function toGridRow(projectId: string, m: ProjectMilestone): MilestoneGridRow {
  return {
    id: m.id,
    projectId,
    title: m.title,
    output: m.output,
    customerDeadline: m.customerDeadline,
    developerDeadline: m.developerDeadline,
    actualDeliveryDate: m.actualDeliveryDate,
    status: m.status,
  };
}

const STATUSES: MilestoneStatus[] = ['planned', 'in-progress', 'delivered'];

/**
 * تغییرات جدول را روی workspace (پیش‌نویس قابل تغییر) اعمال می‌کند و شناسهٔ پروژه‌های تغییرکرده را برمی‌گرداند.
 * - ردیفی که از جدول حذف شده (در shownIds بوده ولی در rows نیست) حذف می‌شود.
 * - تغییر پروژهٔ یک ردیف، مایلستون را به پروژهٔ تازه منتقل می‌کند.
 * - فقط پروژه‌های editableProjectIds تغییر می‌کنند.
 */
export function applyMilestoneGrid(
  ws: WorkspacePayload,
  shownIds: Set<string>,
  rows: MilestoneGridRow[],
  editableProjectIds: Set<string>,
  nowIso: string,
): Set<string> {
  const changed = new Set<string>();
  const previous = new Map<string, { projectId: string; m: ProjectMilestone }>();
  for (const p of ws.projects) for (const m of p.milestoneDetails) previous.set(m.id, { projectId: p.id, m });

  for (const p of ws.projects) {
    if (!editableProjectIds.has(p.id)) continue;
    const kept = p.milestoneDetails.filter((m) => !shownIds.has(m.id));
    const incoming = rows.filter((r) => r.projectId === p.id);
    let maxOrder = Math.max(-1, ...p.milestoneDetails.map((m) => m.order));
    const next: ProjectMilestone[] = [...kept];
    for (const r of incoming) {
      const prev = previous.get(r.id);
      const samePlace = prev?.projectId === p.id;
      const base = prev?.m;
      const merged: ProjectMilestone = {
        id: r.id,
        title: r.title.trim().slice(0, 300),
        output: (r.output ?? '').slice(0, 1000),
        customerDeadline: r.customerDeadline ?? '',
        developerDeadline: r.developerDeadline ?? '',
        actualDeliveryDate: r.actualDeliveryDate ?? '',
        status: STATUSES.includes(r.status) ? r.status : 'planned',
        note: base?.note ?? '',
        order: samePlace && base ? base.order : (maxOrder += 1),
        createdAt: base?.createdAt || nowIso,
        updatedAt: base?.updatedAt || nowIso,
      };
      if (
        !base ||
        !samePlace ||
        base.title !== merged.title ||
        base.output !== merged.output ||
        base.customerDeadline !== merged.customerDeadline ||
        base.developerDeadline !== merged.developerDeadline ||
        base.actualDeliveryDate !== merged.actualDeliveryDate ||
        base.status !== merged.status
      ) {
        merged.updatedAt = nowIso;
      }
      next.push(merged);
    }
    next.sort((a, b) => a.order - b.order);
    if (JSON.stringify(next) !== JSON.stringify([...p.milestoneDetails].sort((a, b) => a.order - b.order))) {
      p.milestoneDetails = next;
      changed.add(p.id);
    }
  }
  return changed;
}
