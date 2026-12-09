import { formatJalaliHuman, getCurrentPersianYear, getTodayIsoTehran } from './jalali';

export type ProjectStage =
  | 'prd'
  | 'pricing'
  | 'order'
  | 'in-progress'
  | 'handover'
  | 'support'
  | 'paused'
  | 'awaiting-payment'
  | 'completed';

export type MilestoneStatus = 'planned' | 'in-progress' | 'delivered' | 'delayed';
export type ProjectDocumentStatus = 'undefined' | 'drafting' | 'awaiting-approval' | 'approved';
export type AgreementStatus = 'none' | 'sent' | 'signed';
export type AssetKind = 'document' | 'drive-file' | 'website' | 'design' | 'other';
export type ActionStatus = 'open' | 'in-progress' | 'done' | 'cancelled';
export type MeetingStatus = 'scheduled' | 'held' | 'not-held' | 'cancelled';

export interface ProjectMilestone {
  id: string;
  title: string;
  output: string;
  customerDeadline: string;
  developerDeadline: string;
  actualDeliveryDate: string;
  status: MilestoneStatus;
  note: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectPhase {
  id: string;
  title: string;
  description: string;
  status: 'planned' | 'active' | 'completed';
  order: number;
}

export interface ProjectAction {
  id: string;
  title: string;
  origin: string;
  assigneeId: string;
  createdAt: string;
  deadline: string;
  completedAt: string;
  status: ActionStatus;
  description: string;
}

export interface ProjectMeeting {
  id: string;
  title: string;
  startsAt: string;
  onlineUrl: string;
  attendees: string[];
  status: MeetingStatus;
  outcome: string;
  minutesUrl: string;
  notHeldReason: string;
}

export interface ProjectKeyDocument {
  prdUrl: string;
  prdStatus: ProjectDocumentStatus;
  /** لینک قرارداد یا متن آزاد (مثلاً نام فایل contract.pdf)؛ فقط اگر http(s) باشد لینک می‌شود. */
  agreementUrl: string;
  agreementStatus: AgreementStatus;
  driveFolderUrl: string;
}

export interface ProjectLink {
  id: string;
  title: string;
  url: string;
  kind: AssetKind;
  createdAt: string;
  description: string;
}

export interface ProjectAddress {
  id: string;
  title: string;
  url: string;
  credentialId: string;
  note: string;
}

export interface ProjectHistoryEvent {
  id: string;
  at: string;
  title: string;
  actor: string;
  description: string;
  source: 'system' | 'manual';
}

export interface ProjectPriorityRatings {
  urgency: number | null;
  value: number | null;
  risk: number | null;
  dependency: number | null;
}

const ratingValues = ['urgency', 'value', 'risk', 'dependency'] as const;

export function calculateProjectPriority(ratings: ProjectPriorityRatings): number | null {
  for (const key of ratingValues) {
    const val = ratings[key];
    if (val === null || !Number.isInteger(val) || val < 1 || val > 5) {
      return null;
    }
  }
  return (
    3 * (ratings.urgency as number) +
    2 * (ratings.value as number) +
    2 * (ratings.risk as number) +
    (ratings.dependency as number)
  );
}

export function calculateProjectProgress(milestones: ProjectMilestone[]): number {
  if (!milestones.length) return 0;
  const delivered = milestones.filter((milestone) => milestone.status === 'delivered').length;
  return Math.round((delivered / milestones.length) * 100);
}

export function getCurrentMilestone(milestones: ProjectMilestone[]): ProjectMilestone | undefined {
  return [...milestones]
    .sort((a, b) => a.order - b.order)
    .find((milestone) => milestone.status !== 'delivered');
}

export function getNextDeadline(milestone?: ProjectMilestone): string {
  return milestone?.customerDeadline || milestone?.developerDeadline || '';
}

export function getMilestoneWarnings(milestone: ProjectMilestone, today = new Date()): string[] {
  const warnings: string[] = [];
  const currentDate = getTodayIsoTehran(today);
  const customerDate = milestone.customerDeadline.slice(0, 10);
  const developerDate = milestone.developerDeadline.slice(0, 10);
  const delivered = milestone.status === 'delivered';

  if (
    !delivered &&
    ((customerDate && customerDate < currentDate) || (developerDate && developerDate < currentDate))
  ) {
    warnings.push('معوق');
  }
  if (customerDate && developerDate && developerDate > customerDate) {
    warnings.push('ددلاین برنامه‌نویس بعد از ددلاین مشتری است');
  }
  return warnings;
}

export function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatProjectDate(value: string): string {
  return formatJalaliHuman(value);
}

export function getNextProjectCode(
  existingCodes: string[],
  codePrefix = 'PRJ',
  year = getCurrentPersianYear(),
): string {
  const cleanPrefix = codePrefix.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'PRJ';
  const prefix = `${cleanPrefix}-${year}-`;
  const maxSequence = existingCodes.reduce((max, code) => {
    if (!code.startsWith(prefix)) return max;
    const match = code.slice(prefix.length).match(/^(\d{4})/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  let candidate = maxSequence + 1;
  let result = `${prefix}${String(candidate).padStart(4, '0')}`;
  while (existingCodes.includes(result)) {
    candidate += 1;
    result = `${prefix}${String(candidate).padStart(4, '0')}`;
  }
  return result;
}

export function createProjectId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ||
    `project-${Date.now()}-${Math.random().toString(16).slice(2)}`
  );
}
