import { calculateProjectProgress } from '../project-domain';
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

/**
 * پس از هر تغییر: وضعیت، پیشرفت و زمان به‌روزرسانی را هم‌خوان می‌کند.
 * تاریخچه از سامانه حذف شده و دیگر رویدادی نوشته نمی‌شود (رویدادهای قدیمی در سند دست‌نخورده می‌مانند).
 */
export function touchProject(p: PortalProject): void {
  p.status = stageToStatus(p.stage);
  if (p.milestoneDetails.length) p.progress = calculateProjectProgress(p.milestoneDetails);
  p.updatedAt = new Date().toISOString();
}
