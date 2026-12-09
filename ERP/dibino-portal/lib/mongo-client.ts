import { MongoClient, type MongoClientOptions } from 'mongodb';

const GLOBAL_KEY = Symbol.for('dibino.portal.mongo');

type MongoGlobal = {
  client?: MongoClient;
  connectPromise?: Promise<MongoClient>;
};

function mongoGlobal(): MongoGlobal {
  const root = globalThis as Record<symbol, MongoGlobal>;
  if (!root[GLOBAL_KEY]) root[GLOBAL_KEY] = {};
  return root[GLOBAL_KEY];
}

export const DEFAULT_MONGODB_DB = 'dibino_portal';

export function getMongoDbName(): string {
  return process.env.MONGODB_DB?.trim() || DEFAULT_MONGODB_DB;
}

/** برای تست: اتصال از قبل ساخته‌شده یا قطع و پاک‌سازی حالت global. */
export function setMongoClientForTests(client: MongoClient | null): void {
  const state = mongoGlobal();
  if (state.client && state.client !== client) {
    void state.client.close().catch(() => undefined);
  }
  delete state.client;
  delete state.connectPromise;
  if (client) state.client = client;
}

export function resetMongoClientForTests(): void {
  setMongoClientForTests(null);
}

/** بستن کلاینت کش‌شده و پاک‌سازی حالت global (مثلاً پایان CLI). */
export async function closeMongoClient(): Promise<void> {
  const state = mongoGlobal();
  const client = state.client;
  const connectPromise = state.connectPromise;
  delete state.client;
  delete state.connectPromise;
  if (client) {
    await client.close().catch(() => undefined);
    return;
  }
  if (connectPromise) {
    try {
      const connected = await connectPromise;
      await connected.close().catch(() => undefined);
    } catch {
      // اتصال ناموفق؛ چیزی برای بستن نیست
    }
  }
}

const DEFAULT_CONNECT_OPTIONS: MongoClientOptions = {
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000,
};

export async function getMongoClient(options?: MongoClientOptions): Promise<MongoClient> {
  const state = mongoGlobal();
  if (state.client) return state.client;
  if (!state.connectPromise) {
    const uri = process.env.MONGODB_URI?.trim();
    if (!uri) {
      throw new Error('MONGODB_URI is required.');
    }
    const clientOptions: MongoClientOptions = { ...DEFAULT_CONNECT_OPTIONS, ...options };
    const client = new MongoClient(uri, clientOptions);
    state.connectPromise = client
      .connect()
      .then(() => {
        state.client = client;
        return client;
      })
      .catch((err: unknown) => {
        delete state.connectPromise;
        delete state.client;
        void client.close().catch(() => undefined);
        throw err;
      });
  }
  return state.connectPromise;
}