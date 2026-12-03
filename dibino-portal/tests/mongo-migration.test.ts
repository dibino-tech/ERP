import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { resetMongoClientForTests, setMongoClientForTests } from '../lib/mongo-client';
import {
  FILE_TO_MONGO_MIGRATION_NAME,
  migrateFileToMongo,
  workspacePayloadHash,
} from '../lib/mongo-migration';
import {
  MIGRATIONS_COLLECTION,
  REVOKED_SESSIONS_COLLECTION,
  WORKSPACES_COLLECTION,
  type WorkspaceDocument,
} from '../lib/mongo-storage';
import type { MigrationRecord } from '../lib/mongo-migration';

let replSet: MongoMemoryReplSet;

test.before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
});

test.after(async () => {
  resetMongoClientForTests();
  await replSet.stop();
});

function payloadBody(ws: ReturnType<typeof normalizeWorkspacePayload>): WorkspaceDocument['payload'] {
  const { revision, updatedAt, ...rest } = ws;
  void revision;
  void updatedAt;
  return rest;
}

function makeDataDir(workspace: ReturnType<typeof normalizeWorkspacePayload>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mongo-migrate-'));
  fs.writeFileSync(path.join(dir, 'workspace.json'), JSON.stringify(workspace, null, 2), 'utf8');
  return dir;
}

async function withMongo<T>(fn: (ctx: { dataDir: string; workspaceId: string }) => Promise<T>): Promise<T> {
  const uri = replSet.getUri();
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DB = `migrate_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const workspaceId = `ws_${Math.random().toString(36).slice(2)}`;
  resetMongoClientForTests();
  const { MongoClient } = await import('mongodb');
  setMongoClientForTests(new MongoClient(uri));
  const payload = normalizeWorkspacePayload({
    projects: [{ id: 'm1', name: 'مهاجرت', stage: 'in-progress' }],
    revision: 3,
    updatedAt: '2020-01-01T00:00:00.000Z',
  });
  const dataDir = makeDataDir(payload);
  try {
    return await fn({ dataDir, workspaceId });
  } finally {
    resetMongoClientForTests();
    delete process.env.MONGODB_URI;
    delete process.env.MONGODB_DB;
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

test('migration: copies file workspace to Mongo', async () => {
  await withMongo(async ({ dataDir, workspaceId }) => {
    const result = await migrateFileToMongo({ dataDir, workspaceId });
    assert.equal(result.status, 'migrated');
    if (result.status === 'migrated') assert.equal(result.usedTransaction, true);
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    const doc = await db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION).findOne({ _id: workspaceId });
    assert.ok(doc);
    assert.equal(doc?.revision, 3);
    assert.equal(doc?.payload.projects[0]?.id, 'm1');
    const migration = await db.collection<MigrationRecord>(MIGRATIONS_COLLECTION).findOne({ name: FILE_TO_MONGO_MIGRATION_NAME });
    assert.equal(migration?.sourceRevision, 3);
  });
});

test('migration: rerun with same source is noop', async () => {
  await withMongo(async ({ dataDir, workspaceId }) => {
    const first = await migrateFileToMongo({ dataDir, workspaceId });
    assert.equal(first.status, 'migrated');
    const second = await migrateFileToMongo({ dataDir, workspaceId });
    assert.equal(second.status, 'noop');
  });
});

test('migration: refuses newer Mongo revision without --force', async () => {
  await withMongo(async ({ dataDir, workspaceId }) => {
    const source = normalizeWorkspacePayload({
      projects: [{ id: 'old', name: 'قدیمی', stage: 'in-progress' }],
      revision: 1,
    });
    fs.writeFileSync(path.join(dataDir, 'workspace.json'), JSON.stringify(source, null, 2), 'utf8');
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    const newer = normalizeWorkspacePayload({
      projects: [{ id: 'new', name: 'جدید', stage: 'in-progress' }],
      revision: 5,
    });
    await db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION).insertOne({
      _id: workspaceId,
      revision: newer.revision,
      updatedAt: newer.updatedAt,
      payload: payloadBody(newer),
    });
    const result = await migrateFileToMongo({ dataDir, workspaceId });
    assert.equal(result.status, 'refused');
  });
});

test('migration: dry-run writes nothing', async () => {
  await withMongo(async ({ dataDir, workspaceId }) => {
    const payload = JSON.parse(fs.readFileSync(path.join(dataDir, 'workspace.json'), 'utf8'));
    const result = await migrateFileToMongo({ dataDir, workspaceId, dryRun: true });
    assert.equal(result.status, 'dry-run');
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    assert.equal(await db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION).countDocuments({ _id: workspaceId }), 0);
    assert.equal(workspacePayloadHash(normalizeWorkspacePayload(payload)), workspacePayloadHash(result.source));
  });
});

test('migration: --force overwrites conflicting workspace', async () => {
  await withMongo(async ({ dataDir, workspaceId }) => {
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    const filePayload = normalizeWorkspacePayload(JSON.parse(fs.readFileSync(path.join(dataDir, 'workspace.json'), 'utf8')));
    const conflicting = normalizeWorkspacePayload({
      projects: [{ id: 'other', name: 'دیگر', stage: 'in-progress' }],
      revision: filePayload.revision,
      updatedAt: '1999-01-01T00:00:00.000Z',
    });
    await db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION).insertOne({
      _id: workspaceId,
      revision: conflicting.revision,
      updatedAt: conflicting.updatedAt,
      payload: payloadBody(conflicting),
    });
    const refused = await migrateFileToMongo({ dataDir, workspaceId });
    assert.equal(refused.status, 'refused');
    const forced = await migrateFileToMongo({ dataDir, workspaceId, force: true });
    assert.equal(forced.status, 'migrated');
    const doc = await db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION).findOne({ _id: workspaceId });
    assert.equal(doc?.payload.projects[0]?.id, 'm1');
  });
});

test('migration: imports unexpired revoked-sessions.json idempotently', async () => {
  await withMongo(async ({ dataDir, workspaceId }) => {
    const now = Math.floor(Date.now() / 1000);
    const revoked = {
      'sid-live': now + 3600,
      'sid-dead': now - 10,
    };
    fs.writeFileSync(path.join(dataDir, 'revoked-sessions.json'), JSON.stringify(revoked), 'utf8');
    const first = await migrateFileToMongo({ dataDir, workspaceId });
    assert.equal(first.status, 'migrated');
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    const revokedCol = db.collection<{ _id: string }>(REVOKED_SESSIONS_COLLECTION);
    assert.equal(await revokedCol.countDocuments({ _id: 'sid-live' }), 1);
    assert.equal(await revokedCol.countDocuments({ _id: 'sid-dead' }), 0);
    const second = await migrateFileToMongo({ dataDir, workspaceId });
    assert.equal(second.status, 'noop');
    assert.equal(await revokedCol.countDocuments({ _id: 'sid-live' }), 1);
  });
});

async function withStandaloneMongo<T>(
  fn: (ctx: { dataDir: string; workspaceId: string }) => Promise<T>,
  envPatch?: Record<string, string | undefined>,
): Promise<T> {
  const mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri();
  const prevUri = process.env.MONGODB_URI;
  const prevDb = process.env.MONGODB_DB;
  const prevTx = process.env.MONGO_TRANSACTIONS;
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DB = `migrate_standalone_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  if (envPatch) {
    for (const [key, value] of Object.entries(envPatch)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  resetMongoClientForTests();
  const { MongoClient } = await import('mongodb');
  setMongoClientForTests(new MongoClient(uri));
  const payload = normalizeWorkspacePayload({
    projects: [{ id: 's1', name: 'standalone', stage: 'in-progress' }],
    revision: 7,
    updatedAt: '2021-06-01T00:00:00.000Z',
  });
  const dataDir = makeDataDir(payload);
  const workspaceId = `ws_standalone_${Math.random().toString(36).slice(2)}`;
  try {
    return await fn({ dataDir, workspaceId });
  } finally {
    resetMongoClientForTests();
    if (prevUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevUri;
    if (prevDb === undefined) delete process.env.MONGODB_DB;
    else process.env.MONGODB_DB = prevDb;
    if (prevTx === undefined) delete process.env.MONGO_TRANSACTIONS;
    else process.env.MONGO_TRANSACTIONS = prevTx;
    fs.rmSync(dataDir, { recursive: true, force: true });
    await mongo.stop();
  }
}

test('migration standalone: MONGO_TRANSACTIONS=false migrates with ordered writes', async () => {
  await withStandaloneMongo(
    async ({ dataDir, workspaceId }) => {
      const now = Math.floor(Date.now() / 1000);
      fs.writeFileSync(
        path.join(dataDir, 'revoked-sessions.json'),
        JSON.stringify({ 'sid-s': now + 7200 }),
        'utf8',
      );
      const result = await migrateFileToMongo({ dataDir, workspaceId });
      assert.equal(result.status, 'migrated');
      assert.equal(result.usedTransaction, false);
      const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
      const db = (await getMongoClient()).db(getMongoDbName());
      const migration = await db
        .collection<MigrationRecord>(MIGRATIONS_COLLECTION)
        .findOne({ name: FILE_TO_MONGO_MIGRATION_NAME });
      assert.ok(migration);
      assert.equal(
        await db.collection<{ _id: string }>(REVOKED_SESSIONS_COLLECTION).countDocuments({ _id: 'sid-s' }),
        1,
      );
    },
    { MONGO_TRANSACTIONS: 'false' },
  );
});

test('migration standalone: noTransaction option migrates without transaction', async () => {
  await withStandaloneMongo(async ({ dataDir, workspaceId }) => {
    const result = await migrateFileToMongo({ dataDir, workspaceId, noTransaction: true });
    assert.equal(result.status, 'migrated');
    assert.equal(result.usedTransaction, false);
  });
});

test('migration standalone: auto-fallback when transactions unavailable', async () => {
  await withStandaloneMongo(async ({ dataDir, workspaceId }) => {
    delete process.env.MONGO_TRANSACTIONS;
    const result = await migrateFileToMongo({ dataDir, workspaceId });
    assert.equal(result.status, 'migrated');
    assert.equal(result.usedTransaction, false);
  });
});

test('migration standalone: partial workspace without migration record completes on retry', async () => {
  await withStandaloneMongo(async ({ dataDir, workspaceId }) => {
    const filePayload = normalizeWorkspacePayload(
      JSON.parse(fs.readFileSync(path.join(dataDir, 'workspace.json'), 'utf8')),
    );
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    await db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION).insertOne({
      _id: workspaceId,
      revision: filePayload.revision,
      updatedAt: filePayload.updatedAt,
      payload: payloadBody(filePayload),
    });
    const result = await migrateFileToMongo({ dataDir, workspaceId, noTransaction: true });
    assert.equal(result.status, 'noop');
    assert.match(result.reason, /migration record updated/);
    const migration = await db
      .collection<MigrationRecord>(MIGRATIONS_COLLECTION)
      .findOne({ name: FILE_TO_MONGO_MIGRATION_NAME });
    assert.ok(migration);
    assert.equal(migration?.sourceRevision, filePayload.revision);
  });
});

test('migration standalone: dry-run writes nothing', async () => {
  await withStandaloneMongo(async ({ dataDir, workspaceId }) => {
    const result = await migrateFileToMongo({ dataDir, workspaceId, dryRun: true, noTransaction: true });
    assert.equal(result.status, 'dry-run');
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    assert.equal(
      await db.collection<WorkspaceDocument>(WORKSPACES_COLLECTION).countDocuments({ _id: workspaceId }),
      0,
    );
  });
});

test('migration standalone: refuse newer revision and idempotent noop', async () => {
  await withStandaloneMongo(async ({ dataDir, workspaceId }) => {
    const first = await migrateFileToMongo({ dataDir, workspaceId, noTransaction: true });
    assert.equal(first.status, 'migrated');
    const second = await migrateFileToMongo({ dataDir, workspaceId, noTransaction: true });
    assert.equal(second.status, 'noop');

    const source = normalizeWorkspacePayload({
      projects: [{ id: 'old', name: 'قدیم', stage: 'in-progress' }],
      revision: 1,
    });
    fs.writeFileSync(path.join(dataDir, 'workspace.json'), JSON.stringify(source, null, 2), 'utf8');
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    const refused = await migrateFileToMongo({ dataDir, workspaceId, noTransaction: true });
    assert.equal(refused.status, 'refused');
    void db;
  });
});

test('migration standalone: expired-only revoked-sessions is session no-op', async () => {
  await withStandaloneMongo(async ({ dataDir, workspaceId }) => {
    const now = Math.floor(Date.now() / 1000);
    fs.writeFileSync(
      path.join(dataDir, 'revoked-sessions.json'),
      JSON.stringify({ 'sid-gone': now - 60 }),
      'utf8',
    );
    const result = await migrateFileToMongo({ dataDir, workspaceId, noTransaction: true });
    assert.equal(result.status, 'migrated');
    assert.equal(result.revokedSessions, 0);
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    assert.equal(await db.collection(REVOKED_SESSIONS_COLLECTION).countDocuments(), 0);
  });
});

test('migration standalone: ensureMongoIndexes creates migrations unique index', async () => {
  await withStandaloneMongo(async ({ dataDir, workspaceId }) => {
    await migrateFileToMongo({ dataDir, workspaceId, noTransaction: true });
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    const indexes = await db.collection(MIGRATIONS_COLLECTION).indexes();
    assert.ok(indexes.some((idx) => idx.key && 'name' in idx.key && idx.unique));
    const revokedIdx = await db.collection(REVOKED_SESSIONS_COLLECTION).indexes();
    assert.ok(revokedIdx.some((idx) => idx.key && 'expiresAt' in idx.key && idx.expireAfterSeconds === 0));
  });
});