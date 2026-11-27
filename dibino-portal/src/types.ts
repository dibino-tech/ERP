import type {
  ProjectAction,
  ProjectAddress,
  ProjectHistoryEvent,
  ProjectKeyDocument,
  ProjectLink,
  ProjectMeeting,
  ProjectMilestone,
  ProjectPhase,
  ProjectPriorityRatings,
  ProjectStage,
} from './project-domain';

export type ProjectStatus = 'progress' | 'attention' | 'planning' | 'done' | 'paused';

export type UserRole = 'admin' | 'editor' | 'viewer';

export interface AuthUser {
  username: string;
  displayName: string;
  /** سطح دسترسی که سمت سرور اعمال می‌شود. */
  role: UserRole;
  /** عنوان نمایشی نقش (مثلاً «مدیر سامانه»). */
  roleLabel: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone?: string;
  representative?: string;
  notes?: string;
  status: 'active' | 'archived';
}

export interface WorkspaceLabel {
  name: string;
  color: string;
}

export interface TabColors {
  actions: string;
  meetings: string;
}

export interface WorkspaceSettings {
  workspaceName: string;
  workspaceSubtitle: string;
  workspaceBadge: string;
  codePrefix: string;
  footerLabel: string;
  driveHint: string;
}

export interface PortalProject {
  id: string;
  code: string;
  name: string;
  client: string;
  customerId: string;
  team: string;
  department: string;
  owner: string;
  technicalManager: string;
  stage: ProjectStage;
  status: ProjectStatus;
  progress: number;
  registeredAt: string;
  finalDeadline: string;
  labels: string[];
  initials: string;
  tone: number;
  desc: string;
  notes: string;
  logoUrl: string;
  ratings: ProjectPriorityRatings;
  keyDocuments: ProjectKeyDocument;
  phases: ProjectPhase[];
  milestoneDetails: ProjectMilestone[];
  actions: ProjectAction[];
  meetings: ProjectMeeting[];
  assets: ProjectLink[];
  addresses: ProjectAddress[];
  history: ProjectHistoryEvent[];
  order: number;
  defaultOrder: number;
  recordStatus: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface WorkspacePayload {
  projects: PortalProject[];
  customers: CustomerRecord[];
  labels: WorkspaceLabel[];
  tabColors: TabColors;
  settings: WorkspaceSettings;
  updatedAt: string;
  /** شمارندهٔ نسخه برای جلوگیری از بازنویسی همزمان (optimistic concurrency). */
  revision: number;
}
