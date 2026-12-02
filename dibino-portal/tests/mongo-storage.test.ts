import test from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { PortalProject } from '../src/types';
import { createEmptyWorkspace, normalizeWorkspacePayload } from '../src/workspace-config';
import { resetMongoClientForTests, setMongoClientForTests } from '../lib/mongo-client';
import {
  MongoWorkspaceRepository,
  WORKSPACES_COLLECTION,
  ensureMongoIndexes,
} from '../lib/mongo-storage';
import { getWorkspaceRepository, resolveStorageMode, WorkspaceConflictError } from '../lib/storage';

let replSet: MongoMemoryReplSet;

function project(id: string, name: string): PortalProject {
  return normalizeWorkspacePayload({ projects: [{ id, name, stage: 'in-progress' }] }).projects[0] as PortalProject;
}

test.before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
});

test.after(async () => {
  resetMongoClientForTests();
  await replSet.stop();
});

async function withMongo(fn: () => Promise<void>): Promise<void> {
  const uri = replSet.getUri();
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DB = `test_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  delete process.env.STORAGE_MODE;
  delete process.env.STORAGE_DRIVER;
  resetMongoClientForTests();
  const { MongoClient } = await import('mongodb');
  setMongoClientForTests(new MongoClient(uri));
  try {
    await fn();
  } finally {
    resetMongoClientForTests();
    delete process.env.MONGODB_URI;
    delete process.env.MONGODB_DB;
  }
}

test('mongo storage: read empty workspace when collection is empty', async () => {
  await withMongo(async () => {
    const repo = new MongoWorkspaceRepository('ws-empty');
    const ws = await repo.read();
    assert.equal(ws.revision, 0);
    assert.deepEqual(ws.projects, []);
  });
});

test('mongo storage: write/read round-trip normalizes payload', async () => {
  await withMongo(async () => {
    const repo = new MongoWorkspaceRepository('ws-roundtrip');
    const start = await repo.read();
    const next = structuredClone(start);
    next.projects.push(project('p1', 'تست'));
    const saved = await repo.write(next, start.revision);
    assert.equal(saved.revision, 1);
    const again = await repo.read();
    assert.equal(again.projects.length, 1);
    assert.equal(again.projects[0]?.id, 'p1');
  });
});

test('mongo storage: conflict on wrong expected revision', async () => {
  await withMongo(async () => {
    const repo = new MongoWorkspaceRepository('ws-conflict');
    const start = await repo.read();
    const saved = await repo.write({ ...start, projects: [project('a', 'A')] }, 0);
    assert.equal(saved.revision, 1);
    await assert.rejects(
      repo.write({ ...saved, projects: [project('b', 'B')] }, 0),
      (e: unknown) => e instanceof WorkspaceConflictError && e.current.revision === 1,
    );
  });
});

test('mongo storage: concurrent update() applies both mutations', async () => {
  await withMongo(async () => {
    const repo = new MongoWorkspaceRepository('ws-update');
    await repo.read();
    const [a, b] = await Promise.all([
      repo.update((current) => {
        const next = structuredClone(current);
        next.projects.push(project('ua', 'A'));
        return { next, result: 'a' };
      }),
      repo.update((current) => {
        const next = structuredClone(current);
        next.projects.push(project('ub', 'B'));
        return { next, result: 'b' };
      }),
    ]);
    assert.equal(a.result, 'a');
    assert.equal(b.result, 'b');
    const final = await repo.read();
    assert.equal(final.revision, 2);
    assert.equal(final.projects.length, 2);
    assert.deepEqual(new Set(final.projects.map((p) => p.id)), new Set(['ua', 'ub']));
  });
});

test('mongo storage: insert race yields conflict for loser', async () => {
  await withMongo(async () => {
    const repo = new MongoWorkspaceRepository('ws-race');
    const base = createEmptyWorkspace();
    const results = await Promise.allSettled([
      repo.write({ ...base, projects: [project('r1', 'R1')] }, 0),
      repo.write({ ...base, projects: [project('r2', 'R2')] }, 0),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
    const stored = await repo.read();
    assert.equal(stored.revision, 1);
    assert.equal(stored.projects.length, 1);
  });
});

test('mongo storage: ensureMongoIndexes is idempotent', async () => {
  await withMongo(async () => {
    const { getMongoClient, getMongoDbName } = await import('../lib/mongo-client');
    const db = (await getMongoClient()).db(getMongoDbName());
    await ensureMongoIndexes(db);
    await ensureMongoIndexes(db);
    const indexes = await db.collection(WORKSPACES_COLLECTION).indexes();
    assert.ok(indexes.some((idx) => idx.key && 'updatedAt' in idx.key));
  });
});

test('storage switch: STORAGE_MODE and STORAGE_DRIVER aliases', async () => {
  const savedMode = process.env.STORAGE_MODE;
  const savedDriver = process.env.STORAGE_DRIVER;
  try {
    delete process.env.STORAGE_MODE;
    delete process.env.STORAGE_DRIVER;
    assert.equal(resolveStorageMode(), 'file');
    assert.equal(getWorkspaceRepository().mode, 'file');

    process.env.STORAGE_DRIVER = 'mongo';
    assert.equal(resolveStorageMode(), 'mongo');

    process.env.STORAGE_MODE = 'file';
    assert.equal(resolveStorageMode(), 'file');

    process.env.STORAGE_MODE = 'mongo';
    process.env.STORAGE_DRIVER = 'file';
    assert.equal(resolveStorageMode(), 'mongo');

    delete process.env.MONGODB_URI;
    assert.throws(() => getWorkspaceRepository(), /MONGODB_URI/);
  } finally {
    if (savedMode === undefined) delete process.env.STORAGE_MODE;
    else process.env.STORAGE_MODE = savedMode;
    if (savedDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = savedDriver;
  }
});