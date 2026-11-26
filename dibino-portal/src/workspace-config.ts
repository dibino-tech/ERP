import type {
  CustomerRecord,
  PortalProject,
  WorkspacePayload,
  WorkspaceSettings,
} from './types';
import type { ProjectPriorityRatings, ProjectStage } from './project-domain';
import { sanitizeHttpUrl, sanitizeLabelColor, sanitizePlainText } from './sanitize';

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  workspaceName: 'اتاق کار تیم',
  workspaceSubtitle: 'فضای کاری پروژه‌ها',
  workspaceBadge: 'پ',
  codePrefix: 'PRJ',
  footerLabel: 'پورتال مدیریت پروژه‌ها',
  driveHint: 'فایل‌ها فقط با لینک امن ذخیره می‌شوند',
};

const VALID_STAGES = new Set<ProjectStage>([
  'prd',
  'pricing',
  'order',
  'in-progress',
  'handover',
  'support',
  'paused',
  'awaiting-payment',
  'completed',
]);

export function stageToStatus(stage: ProjectStage): PortalProject['status'] {
  if (stage === 'completed') return 'done';
  if (stage === 'paused') return 'attention';
  if (stage === 'prd' || stage === 'pricing' || stage === 'order') return 'planning';
  return 'progress';
}

export function createEmptyWorkspace(): WorkspacePayload {
  return {
    projects: [],
    customers: [],
    labels: [],
    tabColors: { actions: 'orange', meetings: 'copper' },
    settings: { ...DEFAULT_WORKSPACE_SETTINGS },
    updatedAt: new Date().toISOString(),
  };
}

function parseRating(value: unknown): number | null {
  const num = Number(value);
  return Number.isInteger(num) && num >= 1 && num <= 5 ? num : null;
}

function normalizeCustomer(raw: unknown): CustomerRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<CustomerRecord>;
  const id = sanitizePlainText(rec.id, 100);
  const name = sanitizePlainText(rec.name, 140);
  if (!id || !name) return null;
  return {
    id,
    name,
    phone: sanitizePlainText(rec.phone, 40),
    representative: sanitizePlainText(rec.representative, 100),
    notes: sanitizePlainText(rec.notes, 1000),
    status: rec.status === 'archived' ? 'archived' : 'active',
  };
}

function normalizeProject(raw: unknown, index: number): PortalProject | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<PortalProject>;
  const id = sanitizePlainText(rec.id, 100);
  const name = sanitizePlainText(rec.name, 160);
  if (!id || !name) return null;

  const rawStage = String(rec.stage ?? 'in-progress') as ProjectStage;
  const stage: ProjectStage = VALID_STAGES.has(rawStage) ? rawStage : 'in-progress';
  const ratingsRaw = (rec.ratings ?? {}) as Partial<ProjectPriorityRatings>;
  const ratings: ProjectPriorityRatings = {
    urgency: parseRating(ratingsRaw.urgency),
    value: parseRating(ratingsRaw.value),
    risk: parseRating(ratingsRaw.risk),
    dependency: parseRating(ratingsRaw.dependency),
  };

  const docs = rec.keyDocuments ?? {
    prdUrl: '',
    prdStatus: 'undefined',
    agreementUrl: '',
    agreementStatus: 'none',
    driveFolderUrl: '',
  };

  const milestoneDetails = Array.isArray(rec.milestoneDetails) ? rec.milestoneDetails : [];
  const progress = milestoneDetails.length
    ? Math.round(
        (milestoneDetails.filter((m) => m.status === 'delivered').length / milestoneDetails.length) *
          100,
      )
    : Math.min(100, Math.max(0, Number(rec.progress || 0)));

  const nowIso = new Date().toISOString();
  const toneRaw = Number(rec.tone);
  const tone = Number.isInteger(toneRaw) && toneRaw >= 1 && toneRaw <= 14 ? toneRaw : (index % 14) + 1;

  return {
    id,
    code: sanitizePlainText(rec.code || id, 60),
    name,
    client: sanitizePlainText(rec.client, 140),
    customerId: sanitizePlainText(rec.customerId, 100),
    team: sanitizePlainText(rec.team || rec.department || 'داخلی', 80),
    department: sanitizePlainText(rec.department || rec.team || 'داخلی', 80),
    owner: sanitizePlainText(rec.owner, 100),
    technicalManager: sanitizePlainText(rec.technicalManager, 100),
    stage,
    status: stageToStatus(stage),
    progress,
    registeredAt: sanitizePlainText(rec.registeredAt, 30),
    finalDeadline: sanitizePlainText(rec.finalDeadline, 30),
    labels: Array.isArray(rec.labels)
      ? rec.labels.map((l) => sanitizePlainText(l, 50)).filter(Boolean)
      : [],
    initials: sanitizePlainText(rec.initials || name.slice(0, 1), 4),
    tone,
    desc: sanitizePlainText(rec.desc || rec.notes, 2000),
    notes: sanitizePlainText(rec.notes || rec.desc, 2000),
    logoUrl: sanitizeHttpUrl(rec.logoUrl),
    ratings,
    keyDocuments: {
      prdUrl: sanitizeHttpUrl(docs.prdUrl),
      prdStatus: docs.prdStatus ?? 'undefined',
      agreementUrl: sanitizeHttpUrl(docs.agreementUrl),
      agreementStatus: docs.agreementStatus ?? 'none',
      driveFolderUrl: sanitizeHttpUrl(docs.driveFolderUrl),
    },
    phases: Array.isArray(rec.phases) ? rec.phases : [],
    milestoneDetails,
    actions: Array.isArray(rec.actions) ? rec.actions : [],
    meetings: Array.isArray(rec.meetings) ? rec.meetings : [],
    assets: Array.isArray(rec.assets)
      ? rec.assets.map((a) => ({ ...a, url: sanitizeHttpUrl(a.url) })).filter((a) => Boolean(a.url))
      : [],
    addresses: Array.isArray(rec.addresses)
      ? rec.addresses.map((a) => ({ ...a, url: sanitizeHttpUrl(a.url) })).filter((a) => Boolean(a.url))
      : [],
    history: Array.isArray(rec.history) ? rec.history : [],
    order: typeof rec.order === 'number' ? rec.order : index,
    defaultOrder: typeof rec.defaultOrder === 'number' ? rec.defaultOrder : index,
    recordStatus: rec.recordStatus === 'archived' ? 'archived' : 'active',
    createdAt: sanitizePlainText(rec.createdAt, 40) || nowIso,
    updatedAt: sanitizePlainText(rec.updatedAt, 40) || nowIso,
  };
}

export function normalizeWorkspacePayload(input: unknown): WorkspacePayload {
  const base = createEmptyWorkspace();
  if (!input || typeof input !== 'object') return base;
  const raw = input as Partial<WorkspacePayload>;

  const settingsRaw = raw.settings ?? ({} as Partial<WorkspaceSettings>);
  const settings: WorkspaceSettings = {
    workspaceName: sanitizePlainText(settingsRaw.workspaceName, 80) || base.settings.workspaceName,
    workspaceSubtitle:
      sanitizePlainText(settingsRaw.workspaceSubtitle, 80) || base.settings.workspaceSubtitle,
    workspaceBadge: sanitizePlainText(settingsRaw.workspaceBadge, 4) || base.settings.workspaceBadge,
    codePrefix:
      sanitizePlainText(settingsRaw.codePrefix, 10)
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase() || base.settings.codePrefix,
    footerLabel: sanitizePlainText(settingsRaw.footerLabel, 100) || base.settings.footerLabel,
    driveHint: sanitizePlainText(settingsRaw.driveHint, 120) || base.settings.driveHint,
  };

  const labels = Array.isArray(raw.labels)
    ? raw.labels
        .filter(
          (item): item is { name: string; color: string } =>
            Boolean(item && typeof item.name === 'string'),
        )
        .map((item) => ({
          name: sanitizePlainText(item.name, 50),
          color: sanitizeLabelColor(item.color),
        }))
        .filter((item) => item.name.length > 0)
    : [];

  const customers = Array.isArray(raw.customers)
    ? raw.customers.map(normalizeCustomer).filter((c): c is CustomerRecord => c !== null)
    : [];

  const projects = Array.isArray(raw.projects)
    ? raw.projects
        .map((p, idx) => normalizeProject(p, idx))
        .filter((p): p is PortalProject => p !== null)
    : [];

  return {
    projects,
    customers,
    labels,
    tabColors: {
      actions: sanitizeLabelColor(raw.tabColors?.actions ?? 'orange'),
      meetings: sanitizeLabelColor(raw.tabColors?.meetings ?? 'copper'),
    },
    settings,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}
