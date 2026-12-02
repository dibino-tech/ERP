import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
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