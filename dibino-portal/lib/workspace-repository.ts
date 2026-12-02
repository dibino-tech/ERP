import type { WorkspacePayload } from '../src/types';

/** نسخهٔ سرور با نسخه‌ای که کاربر رویش کار می‌کرد یکی نیست. */
export class WorkspaceConflictError extends Error {
  constructor(readonly current: WorkspacePayload) {
    super('WORKSPACE_CONFLICT');
  }
}

export type StorageMode = 'file' | 'remote-api' | 'mongo';

export interface WorkspaceRepository {
  readonly mode: StorageMode;
  read(): Promise<WorkspacePayload>;
  /**
   * فقط وقتی می‌نویسد که revision فعلی برابر expectedRevision باشد؛
   * در غیر این صورت WorkspaceConflictError می‌دهد. revision ذخیره‌شده یکی بالا می‌رود.
   */
  write(payload: WorkspacePayload, expectedRevision: number): Promise<WorkspacePayload>;
  /**
   * تغییر اتمیک: آخرین نسخه را می‌خواند، mutator را رویش اجرا می‌کند و با revision همان نسخه می‌نویسد.
   */
  update<R>(mutator: (current: WorkspacePayload) => { next: WorkspacePayload; result: R }): Promise<{ saved: WorkspacePayload; result: R }>;
}

export function resolveStorageMode(): StorageMode {
  const mode = process.env.STORAGE_MODE?.trim();
  if (mode === 'remote-api' || mode === 'mongo' || mode === 'file') return mode;
  const driver = process.env.STORAGE_DRIVER?.trim();
  if (driver === 'mongo') return 'mongo';
  if (driver === 'file') return 'file';
  return 'file';
}