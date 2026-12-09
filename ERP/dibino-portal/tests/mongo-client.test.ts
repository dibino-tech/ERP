import test from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { closeMongoClient, getMongoClient, resetMongoClientForTests } from '../lib/mongo-client';

const UNREACHABLE_URI = 'mongodb://127.0.0.1:1';

let replSet: MongoMemoryReplSet;

test.before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
});

test.afterEach(async () => {
  await closeMongoClient().catch(() => undefined);
  resetMongoClientForTests();
  delete process.env.MONGODB_URI;
});

test.after(async () => {
  await replSet.stop();
});

test('getMongoClient: retries connect after a failed attempt (no stuck rejected promise)', async () => {
  resetMongoClientForTests();
  process.env.MONGODB_URI = UNREACHABLE_URI;

  await assert.rejects(getMongoClient(), /MongoServerSelectionError|connect ECONNREFUSED|Server selection timed out/i);

  process.env.MONGODB_URI = replSet.getUri();
  const client = await getMongoClient();
  await client.db('retry_probe').command({ ping: 1 });
});

test('getMongoClient: overlapping failed connects clear cache for a later retry', async () => {
  resetMongoClientForTests();
  process.env.MONGODB_URI = UNREACHABLE_URI;

  const [r1, r2] = await Promise.allSettled([getMongoClient(), getMongoClient()]);
  assert.equal(r1.status, 'rejected');
  assert.equal(r2.status, 'rejected');

  process.env.MONGODB_URI = replSet.getUri();
  const client = await getMongoClient();
  const clientAgain = await getMongoClient();
  assert.strictEqual(clientAgain, client);
  await client.db('overlap_probe').command({ ping: 1 });
});