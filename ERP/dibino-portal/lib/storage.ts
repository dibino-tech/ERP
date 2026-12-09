import { MongoWorkspaceRepository } from './mongo-storage';
import { WorkspaceConflictError, type WorkspaceRepository } from './workspace-repository';

export { WorkspaceConflictError };
export type { WorkspaceRepository, StorageMode } from './workspace-repository';

let cached: WorkspaceRepository | undefined;

export function getWorkspaceRepository(): WorkspaceRepository {
  if (!cached) {
    if (!process.env.MONGODB_URI?.trim()) {
      throw new Error('MONGODB_URI is required.');
    }
    cached = new MongoWorkspaceRepository();
  }
  return cached;
}

/** برای تست: پاک‌سازی نمونهٔ singleton. */
export function resetWorkspaceRepositoryForTests(): void {
  cached = undefined;
}