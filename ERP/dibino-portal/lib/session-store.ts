import { getMongoClient, getMongoDbName } from './mongo-client';
import { REVOKED_SESSIONS_COLLECTION, ensureMongoIndexes } from './mongo-storage';

export class SessionStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionStoreError';
  }
}

type RevokedSessionDocument = {
  _id: string;
  exp: number;
  expiresAt: Date;
};

/** کش کوتاه‌عمر فقط برای sidهای باطل‌شدهٔ اخیر (منبع حقیقت Mongo است). */
const revokedPositive = new Map<string, number>();

function prunePositive(now: number): void {
  for (const [sid, exp] of revokedPositive) {
    if (exp <= now) revokedPositive.delete(sid);
  }
}

async function revokedCollection() {
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());
  await ensureMongoIndexes(db);
  return db.collection<RevokedSessionDocument>(REVOKED_SESSIONS_COLLECTION);
}

/**
 * نشست‌های باطل‌شده (بعد از خروج). sid تا انقضای طبیعی توکن در Mongo می‌ماند.
 * خطای Mongo → پرتاب (fail closed برای مسیرهای احراز هویت).
 */
export async function isSessionRevoked(sid: string): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const cached = revokedPositive.get(sid);
  if (cached !== undefined) {
    if (cached <= now) {
      revokedPositive.delete(sid);
      return false;
    }
    return true;
  }
  try {
    const col = await revokedCollection();
    const doc = await col.findOne({ _id: sid });
    if (!doc) return false;
    if (doc.exp <= now) return false;
    revokedPositive.set(sid, doc.exp);
    return true;
  } catch (error) {
    throw new SessionStoreError(error instanceof Error ? error.message : 'session store lookup failed');
  }
}

export async function revokeSession(sid: string, exp: number): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  if (exp <= now) return;
  revokedPositive.set(sid, exp);
  prunePositive(now);
  try {
    const col = await revokedCollection();
    await col.updateOne(
      { _id: sid },
      { $set: { _id: sid, exp, expiresAt: new Date(exp * 1000) } },
      { upsert: true },
    );
  } catch (error) {
    throw new SessionStoreError(error instanceof Error ? error.message : 'session revoke failed');
  }
}

/** برای تست: پاک‌سازی کش درون‌فرایندی. */
export function resetSessionStoreCacheForTests(): void {
  revokedPositive.clear();
}