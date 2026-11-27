import { calculateProjectProgress, createProjectId } from '../project-domain';
import type { PortalProject } from '../types';
import { needsAttention, stageToStatus } from '../workspace-config';
import type { Tone } from './primitives';

export const stageTone = (p: PortalProject): Tone =>
  p.stage === 'completed'
    ? 'ok'
    : p.stage === 'paused'
      ? 'neutral'
      : needsAttention(p)
        ? 'danger'
        : p.stage === ''
          ? 'neutral'
          : p.stage === 'prd' || p.stage === 'pricing' || p.stage === 'order'
          ? 'info'
          : 'accent';

/** پس از هر تغییر: وضعیت، پیشرفت و زمان به‌روزرسانی را هم‌خوان می‌کند. */
export function touchProject(p: PortalProject, historyTitle?: string, actor = ''): void {
  p.status = stageToStatus(p.stage);
  if (p.milestoneDetails.length) p.progress = calculateProjectProgress(p.milestoneDetails);
  const now = new Date().toISOString();
  p.updatedAt = now;
  if (historyTitle) {
    p.history = [{ id: createProjectId(), at: now, title: historyTitle, actor, description: '', source: 'system' as const }, ...p.history].slice(0, 200);
  }
}
