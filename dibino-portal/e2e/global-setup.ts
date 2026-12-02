import { MongoClient } from 'mongodb';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { buildFixture } from './fixture';

/**
 * E2E needs a reachable MongoDB (MONGODB_URI / optional MONGODB_DB in the environment).
 * Seeds the default workspace document via the same shape the runtime repo uses.
 */
export default async function globalSetup(): Promise<void> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('E2E requires MONGODB_URI (local MongoDB with replica set recommended).');
  }
  const dbName = process.env.MONGODB_DB?.trim() || 'dibino_portal_e2e';
  const workspaceId = process.env.WORKSPACE_ID?.trim() || 'default';
  const payload = normalizeWorkspacePayload(buildFixture());
  const { revision, updatedAt, ...rest } = payload;
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const col = client.db(dbName).collection('workspaces');
    await col.replaceOne(
      { _id: workspaceId },
      { _id: workspaceId, revision, updatedAt, payload: rest },
      { upsert: true },
    );
  } finally {
    await client.close();
  }
}