import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import { resetMongoClientForTests, setMongoClientForTests } from '../lib/mongo-client';
import { resetWorkspaceRepositoryForTests } from '../lib/storage';
import { resetSessionStoreCacheForTests } from '../lib/session-store';

let replSet: MongoMemoryReplSet | undefined;
let client: MongoClient | undefined;

export async function setupMongoTestEnv(dbPrefix: string): Promise<void> {
  if (!replSet) {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  }
  const uri = replSet.getUri();
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DB = `${dbPrefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  resetWorkspaceRepositoryForTests();
  resetMongoClientForTests();
  resetSessionStoreCacheForTests();
  client = new MongoClient(uri);
  setMongoClientForTests(client);
}

export async function teardownMongoTestEnv(): Promise<void> {
  resetSessionStoreCacheForTests();
  resetWorkspaceRepositoryForTests();
  resetMongoClientForTests();
  delete process.env.MONGODB_URI;
  delete process.env.MONGODB_DB;
  client = undefined;
}

export async function stopMongoTestReplSet(): Promise<void> {
  await teardownMongoTestEnv();
  if (replSet) {
    await replSet.stop();
    replSet = undefined;
  }
}

export function getMongoTestUri(): string {
  if (!replSet) throw new Error('Mongo test replset not started');
  return replSet.getUri();
}