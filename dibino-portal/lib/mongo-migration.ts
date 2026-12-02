import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { WorkspacePayload } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { getMongoClient, getMongoDbName } from './mongo-client';
import {
  MIGRATIONS_COLLECTION,
  REVOKED_SESSIONS_COLLECTION,
  WORKSPACES_COLLECTION,
  type WorkspaceDocument,
  ensureMongoIndexes,
  workspaceDocumentToPayload,
} from './mongo-storage';

export const FILE_TO_MONGO_MIGRATION_NAME = 'file-to-mongo:workspace';

export type MigrationRecord = {
  name: string;
  sourceRevision: number;
  sourceHash: string;
  migratedAt: string;
};

export function resolveMigrateDataDir(dataDir?: string): string {
  const configured = dataDir?.trim() || process.env.MIGRATE_DATA_DIR?.trim() || './data';
  return path.resolve(configured);
}

export function workspacePayloadHash(payload: WorkspacePayload): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export async function readWorkspaceFile(dataDir?: string): Promise<WorkspacePayload> {
  const file = path.join(resolveMigrateDataDir(dataDir), 'workspace.json');
  const content = await fs.readFile(file, 'utf8');
  return normalizeWorkspacePayload(JSON.parse(content));
}

type RevokedSessionsFile = Record<string, number>;

export async function readRevokedSessionsFile(dataDir?: string): Promise<RevokedSessionsFile> {
  const file = path.join(resolveMigrateDataDir(dataDir), 'revoked-sessions.json');
  try {
    const content = await fs.readFile(file, 'utf8');
    const parsed = JSON.parse(content) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: RevokedSessionsFile = {};
    const now = Math.floor(Date.now() / 1000);
    for (const [sid, exp] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof sid === 'string' && typeof exp === 'number' && exp > now) out[sid] = exp;
    }
    return out;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}

export type MigrateFileToMongoResult =
  | { status: 'dry-run'; source: WorkspacePayload; revokedSessions: number }
  | { status: 'noop'; reason: string }
  | { status: 'migrated'; sourceRevision: number; sourceHash: string; revokedSessions: number }
  | { status: 'refused'; reason: string };

async function upsertRevokedSessions(
  dataDir: string | undefined,
  session: import('mongodb').ClientSession,
): Promise<number> {
  const entries = await readRevokedSessionsFile(dataDir);
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());
  const col = db.collection<{ _id: string; exp: number; expiresAt: Date }>(REVOKED_SESSIONS_COLLECTION);
  const sids = Object.keys(entries);
  if (!sids.length) return 0;
  for (const sid of sids) {
    const exp = entries[sid] as number;
    await col.updateOne(
      { _id: sid },
      { $set: { _id: sid, exp, expiresAt: new Date(exp * 1000) } },
      { upsert: true, session },
    );
  }
  return sids.length;
}

/**
 * انتقال idempotent از workspace.json (و اختیاری revoked-sessions.json) به MongoDB.
 * بخش ثبت migration، upsert workspace و نشست‌های باطل‌شده داخل transaction است؛ transaction در MongoDB
 * به replica set نیاز دارد (حتی تک‌گره با replSet).
 */
export async function migrateFileToMongo(options: {
  dryRun?: boolean;
  force?: boolean;
  dataDir?: string;
  workspaceId?: string;
} = {}): Promise<MigrateFileToMongoResult> {
  const workspaceId = options.workspaceId?.trim() || process.env.WORKSPACE_ID?.trim() || 'default';
  const source = await readWorkspaceFile(options.dataDir);
  const sourceHash = workspacePayloadHash(source);
  const revokedEntries = await readRevokedSessionsFile(options.dataDir);
  const revokedCount = Object.keys(revokedEntries).length;

  if (options.dryRun) {
    return { status: 'dry-run', source, revokedSessions: revokedCount };
  }

  const client = await getMongoClient();
  const db = client.db(getMongoDbName());
  await ensureMongoIndexes(db);

  const migrations = db.collection<MigrationRecord>(MIGRATIONS_COLLECTION);
  const existingMigration = await migrations.findOne({ name: FILE_TO_MONGO_MIGRATION_NAME });
  if (
    existingMigration
    && existingMigration.sourceHash === sourceHash
    && existingMigration.sourceRevision === source.revision
  ) {
    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        await upsertRevokedSessions(options.dataDir, session);
      });
    } finally {
      await session.endSession();
    }
    return { status: 'noop', reason: 'migration already recorded for this source revision and hash' };
  }

  const workspaces = db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION);
  const existingDoc = await workspaces.findOne({ _id: workspaceId });

  if (existingDoc && !options.force) {
    const existing = workspaceDocumentToPayload(existingDoc);
    const existingHash = workspacePayloadHash(existing);
    if (existing.revision > source.revision) {
      return {
        status: 'refused',
        reason: `Mongo workspace revision ${existing.revision} is newer than file revision ${source.revision}`,
      };
    }
    if (existing.revision === source.revision && existingHash !== sourceHash && !existingMigration) {
      return {
        status: 'refused',
        reason: 'Mongo workspace has different content at the same revision; use --force to overwrite',
      };
    }
    if (existingHash === sourceHash && existing.revision === source.revision) {
      const session = client.startSession();
      try {
        await session.withTransaction(async () => {
          await migrations.updateOne(
            { name: FILE_TO_MONGO_MIGRATION_NAME },
            {
              $set: {
                name: FILE_TO_MONGO_MIGRATION_NAME,
                sourceRevision: source.revision,
                sourceHash,
                migratedAt: new Date().toISOString(),
              },
            },
            { upsert: true, session },
          );
          await upsertRevokedSessions(options.dataDir, session);
        });
      } finally {
        await session.endSession();
      }
      return { status: 'noop', reason: 'workspace already matches file; migration record updated' };
    }
  }

  const { revision, updatedAt, ...payloadRest } = source;
  const nextDoc: WorkspaceDocument = {
    _id: workspaceId,
    revision,
    updatedAt,
    payload: payloadRest,
  };

  const session = client.startSession();
  let importedRevoked = 0;
  try {
    await session.withTransaction(async () => {
      await workspaces.replaceOne({ _id: workspaceId }, nextDoc, { upsert: true, session });
      await migrations.updateOne(
        { name: FILE_TO_MONGO_MIGRATION_NAME },
        {
          $set: {
            name: FILE_TO_MONGO_MIGRATION_NAME,
            sourceRevision: source.revision,
            sourceHash,
            migratedAt: new Date().toISOString(),
          },
        },
        { upsert: true, session },
      );
      importedRevoked = await upsertRevokedSessions(options.dataDir, session);
    });
  } finally {
    await session.endSession();
  }

  return { status: 'migrated', sourceRevision: source.revision, sourceHash, revokedSessions: importedRevoked };
}