import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ClientSession, Db } from 'mongodb';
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
  | { status: 'noop'; reason: string; usedTransaction?: boolean }
  | {
      status: 'migrated';
      sourceRevision: number;
      sourceHash: string;
      revokedSessions: number;
      usedTransaction: boolean;
    }
  | { status: 'refused'; reason: string };

export function isMongoTransactionsEnvDisabled(): boolean {
  const raw = process.env.MONGO_TRANSACTIONS?.trim().toLowerCase();
  if (!raw) return false;
  return raw === '0' || raw === 'false' || raw === 'no';
}

export function shouldAttemptMongoTransactions(options: { noTransaction?: boolean }): boolean {
  if (options.noTransaction) return false;
  return !isMongoTransactionsEnvDisabled();
}

export function isStandaloneMongoTransactionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: number; message?: string; errorResponse?: { code?: number } };
  const code = err.code ?? err.errorResponse?.code;
  if (code === 20) return true;
  const message = typeof err.message === 'string' ? err.message : '';
  return message.includes('Transaction numbers are only allowed on a replica set member or mongos');
}


async function upsertRevokedSessions(
  dataDir: string | undefined,
  session?: ClientSession,
): Promise<number> {
  const entries = await readRevokedSessionsFile(dataDir);
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());
  const col = db.collection<{ _id: string; exp: number; expiresAt: Date }>(REVOKED_SESSIONS_COLLECTION);
  const sids = Object.keys(entries);
  if (!sids.length) return 0;
  const writeOpts = session ? { upsert: true, session } : { upsert: true };
  for (const sid of sids) {
    const exp = entries[sid] as number;
    await col.updateOne(
      { _id: sid },
      { $set: { _id: sid, exp, expiresAt: new Date(exp * 1000) } },
      writeOpts,
    );
  }
  return sids.length;
}

async function upsertWorkspaceDocument(
  db: Db,
  workspaceId: string,
  doc: WorkspaceDocument,
  session?: ClientSession,
): Promise<void> {
  const workspaces = db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION);
  const writeOpts = session ? { upsert: true, session } : { upsert: true };
  await workspaces.replaceOne({ _id: workspaceId }, doc, writeOpts);
}

async function upsertMigrationRecord(
  db: Db,
  sourceRevision: number,
  sourceHash: string,
  session?: ClientSession,
): Promise<void> {
  const migrations = db.collection<MigrationRecord>(MIGRATIONS_COLLECTION);
  const writeOpts = session ? { upsert: true, session } : { upsert: true };
  await migrations.updateOne(
    { name: FILE_TO_MONGO_MIGRATION_NAME },
    {
      $set: {
        name: FILE_TO_MONGO_MIGRATION_NAME,
        sourceRevision,
        sourceHash,
        migratedAt: new Date().toISOString(),
      },
    },
    writeOpts,
  );
}

/** workspace → revoked sessions → migration record (safe partial-retry order without transactions). */
async function runOrderedMigrationWrites(
  db: Db,
  params: {
    dataDir?: string;
    workspaceId: string;
    workspaceDoc?: WorkspaceDocument;
    sourceRevision: number;
    sourceHash: string;
    includeWorkspace: boolean;
    includeSessions: boolean;
    includeMigrationRecord: boolean;
  },
  session?: ClientSession,
): Promise<number> {
  if (params.includeWorkspace && params.workspaceDoc) {
    await upsertWorkspaceDocument(db, params.workspaceId, params.workspaceDoc, session);
  }
  let importedRevoked = 0;
  if (params.includeSessions) {
    importedRevoked = await upsertRevokedSessions(params.dataDir, session);
  }
  if (params.includeMigrationRecord) {
    await upsertMigrationRecord(db, params.sourceRevision, params.sourceHash, session);
  }
  return importedRevoked;
}

async function runMigrationWithOptionalTransaction(
  tryTransaction: boolean,
  run: (session?: ClientSession) => Promise<number>,
): Promise<{ importedRevoked: number; usedTransaction: boolean }> {
  if (!tryTransaction) {
    const importedRevoked = await run(undefined);
    return { importedRevoked, usedTransaction: false };
  }

  const client = await getMongoClient();
  const session = client.startSession();
  try {
    try {
      let importedRevoked = 0;
      await session.withTransaction(async () => {
        importedRevoked = await run(session);
      });
      return { importedRevoked, usedTransaction: true };
    } catch (error) {
      if (isStandaloneMongoTransactionError(error)) {
        const importedRevoked = await run(undefined);
        return { importedRevoked, usedTransaction: false };
      }
      throw error;
    }
  } finally {
    await session.endSession();
  }
}

/**
 * انتقال idempotent از workspace.json (و اختیاری revoked-sessions.json) به MongoDB.
 * با transaction (replica set) یا به‌صورت sequential روی mongod تک‌گره standalone.
 */
export async function migrateFileToMongo(options: {
  dryRun?: boolean;
  force?: boolean;
  dataDir?: string;
  workspaceId?: string;
  noTransaction?: boolean;
} = {}): Promise<MigrateFileToMongoResult> {
  const workspaceId = options.workspaceId?.trim() || process.env.WORKSPACE_ID?.trim() || 'default';
  const source = await readWorkspaceFile(options.dataDir);
  const sourceHash = workspacePayloadHash(source);
  const revokedEntries = await readRevokedSessionsFile(options.dataDir);
  const revokedCount = Object.keys(revokedEntries).length;
  const tryTransaction = shouldAttemptMongoTransactions(options);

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
    const { usedTransaction } = await runMigrationWithOptionalTransaction(tryTransaction, (session) =>
      runOrderedMigrationWrites(
        db,
        {
          dataDir: options.dataDir,
          workspaceId,
          sourceRevision: source.revision,
          sourceHash,
          includeWorkspace: false,
          includeSessions: true,
          includeMigrationRecord: false,
        },
        session,
      ),
    );
    return {
      status: 'noop',
      reason: 'migration already recorded for this source revision and hash',
      usedTransaction,
    };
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
      const { usedTransaction } = await runMigrationWithOptionalTransaction(tryTransaction, (session) =>
        runOrderedMigrationWrites(
          db,
          {
            dataDir: options.dataDir,
            workspaceId,
            sourceRevision: source.revision,
            sourceHash,
            includeWorkspace: false,
            includeSessions: true,
            includeMigrationRecord: true,
          },
          session,
        ),
      );
      return {
        status: 'noop',
        reason: 'workspace already matches file; migration record updated',
        usedTransaction,
      };
    }
  }

  const { revision, updatedAt, ...payloadRest } = source;
  const nextDoc: WorkspaceDocument = {
    _id: workspaceId,
    revision,
    updatedAt,
    payload: payloadRest,
  };

  const { importedRevoked, usedTransaction } = await runMigrationWithOptionalTransaction(
    tryTransaction,
    (session) =>
      runOrderedMigrationWrites(
        db,
        {
          dataDir: options.dataDir,
          workspaceId,
          workspaceDoc: nextDoc,
          sourceRevision: source.revision,
          sourceHash,
          includeWorkspace: true,
          includeSessions: true,
          includeMigrationRecord: true,
        },
        session,
      ),
  );

  return {
    status: 'migrated',
    sourceRevision: source.revision,
    sourceHash,
    revokedSessions: importedRevoked,
    usedTransaction,
  };
}