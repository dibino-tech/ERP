import type { Db } from 'mongodb';
import type { WorkspacePayload } from '../src/types';
import { createEmptyWorkspace, normalizeWorkspacePayload } from '../src/workspace-config';
import { WorkspaceConflictError, type WorkspaceRepository } from './workspace-repository';
import { getMongoClient, getMongoDbName } from './mongo-client';

export const WORKSPACES_COLLECTION = 'workspaces';
export const MIGRATIONS_COLLECTION = 'migrations';
export const REVOKED_SESSIONS_COLLECTION = 'revoked_sessions';

export type WorkspaceDocument = {
  _id: string;
  revision: number;
  updatedAt: string;
  payload: Omit<WorkspacePayload, 'revision' | 'updatedAt'>;
};

const indexesEnsured = new Map<string, Promise<void>>();

export async function ensureMongoIndexes(db: Db): Promise<void> {
  await db.collection(WORKSPACES_COLLECTION).createIndex({ updatedAt: 1 });
  await db.collection(MIGRATIONS_COLLECTION).createIndex({ name: 1 }, { unique: true });
  await db
    .collection(REVOKED_SESSIONS_COLLECTION)
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

async function ensureIndexesOnce(db: Db): Promise<void> {
  const dbName = db.databaseName;
  let pending = indexesEnsured.get(dbName);
  if (!pending) {
    pending = ensureMongoIndexes(db).catch((error) => {
      indexesEnsured.delete(dbName);
      throw error;
    });
    indexesEnsured.set(dbName, pending);
  }
  await pending;
}

function workspaceIdFromEnv(): string {
  return process.env.WORKSPACE_ID?.trim() || 'default';
}

function toStoredPayload(payload: WorkspacePayload): WorkspaceDocument['payload'] {
  const { revision, updatedAt, ...rest } = normalizeWorkspacePayload(payload);
  void revision;
  void updatedAt;
  return rest;
}

function documentToPayload(doc: WorkspaceDocument): WorkspacePayload {
  return normalizeWorkspacePayload({
    ...doc.payload,
    revision: doc.revision,
    updatedAt: doc.updatedAt,
  });
}

export class MongoWorkspaceRepository implements WorkspaceRepository {
  readonly mode = 'mongo' as const;
  private readonly workspaceId: string;

  constructor(workspaceId = workspaceIdFromEnv()) {
    this.workspaceId = workspaceId;
  }

  private async collection() {
    const client = await getMongoClient();
    const db = client.db(getMongoDbName());
    await ensureIndexesOnce(db);
    return db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION);
  }

  async read(): Promise<WorkspacePayload> {
    const col = await this.collection();
    const doc = await col.findOne({ _id: this.workspaceId });
    if (!doc) return createEmptyWorkspace();
    return documentToPayload(doc);
  }

  /**
   * CAS روی یک سند: filter شامل revision مورد انتظار است؛ نیازی به transaction سراسری نیست
   * چون compare-and-swap اتمیک است.
   */
  async write(payload: WorkspacePayload, expectedRevision: number): Promise<WorkspacePayload> {
    const col = await this.collection();
    const normalized = normalizeWorkspacePayload({
      ...payload,
      revision: expectedRevision + 1,
      updatedAt: new Date().toISOString(),
    });
    const nextDoc: WorkspaceDocument = {
      _id: this.workspaceId,
      revision: normalized.revision,
      updatedAt: normalized.updatedAt,
      payload: toStoredPayload(normalized),
    };

    const updateResult = await col.updateOne(
      { _id: this.workspaceId, revision: expectedRevision },
      { $set: nextDoc },
    );

    if (updateResult.matchedCount === 1) return normalized;

    const existing = await col.findOne({ _id: this.workspaceId });
    if (!existing) {
      const emptyRev = createEmptyWorkspace().revision;
      if (expectedRevision !== emptyRev) {
        throw new WorkspaceConflictError(createEmptyWorkspace());
      }
      try {
        await col.insertOne(nextDoc);
        return normalized;
      } catch (error) {
        const code = (error as { code?: number }).code;
        if (code === 11000) {
          const current = await this.read();
          throw new WorkspaceConflictError(current);
        }
        throw error;
      }
    }

    throw new WorkspaceConflictError(documentToPayload(existing));
  }

  async update<R>(
    mutator: (current: WorkspacePayload) => { next: WorkspacePayload; result: R },
  ): Promise<{ saved: WorkspacePayload; result: R }> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const current = await this.read();
      const { next, result } = mutator(current);
      try {
        return { saved: await this.write(next, current.revision), result };
      } catch (error) {
        if (!(error instanceof WorkspaceConflictError) || attempt >= 4) throw error;
      }
    }
    throw new Error('Mongo workspace update exceeded retry limit');
  }
}

export async function readWorkspaceDocument(db: Db, workspaceId: string): Promise<WorkspaceDocument | null> {
  return db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION).findOne({ _id: workspaceId });
}

export function workspaceDocumentToPayload(doc: WorkspaceDocument): WorkspacePayload {
  return documentToPayload(doc);
}