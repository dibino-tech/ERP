import crypto from 'node:crypto';
import type { Collection, Db } from 'mongodb';
import { getMongoClient, getMongoDbName } from '../mongo-client';
import { normalizeNotificationPreferences, type NotificationPreferences } from '../../src/notifications';

export const PUSH_SUBSCRIPTIONS_COLLECTION = 'push_subscriptions';
export const NOTIFICATION_PREFS_COLLECTION = 'notification_prefs';
export const NOTIFICATION_LOG_COLLECTION = 'notification_log';
export const SCHEDULER_LOCKS_COLLECTION = 'scheduler_locks';

/** لاگ dedupe یادآورها بعد از این مدت خودکار پاک می‌شود. */
const LOG_TTL_SECONDS = 45 * 24 * 60 * 60;

export interface PushSubscriptionDoc {
  /** sha256(endpoint) */
  _id: string;
  recipientKey: string;
  username: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent: string;
  createdAt: Date;
  updatedAt: Date;
  lastSuccessAt?: Date;
  failures: number;
}

export interface NotificationPrefsDoc {
  _id: string;
  categories: NotificationPreferences;
  updatedAt: Date;
}

export interface NotificationLogDoc {
  _id: string;
  createdAt: Date;
}

export interface SchedulerLockDoc {
  _id: string;
  until: Date;
  owner: string;
}

const ensured = new Map<string, Promise<void>>();

async function ensureIndexes(db: Db): Promise<void> {
  await db.collection(PUSH_SUBSCRIPTIONS_COLLECTION).createIndex({ recipientKey: 1 });
  await db.collection(NOTIFICATION_LOG_COLLECTION).createIndex({ createdAt: 1 }, { expireAfterSeconds: LOG_TTL_SECONDS });
}

export async function pushDb(): Promise<Db> {
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());
  let pending = ensured.get(db.databaseName);
  if (!pending) {
    pending = ensureIndexes(db).catch((error) => {
      ensured.delete(db.databaseName);
      throw error;
    });
    ensured.set(db.databaseName, pending);
  }
  await pending;
  return db;
}

export async function subscriptions(): Promise<Collection<PushSubscriptionDoc>> {
  return (await pushDb()).collection<PushSubscriptionDoc>(PUSH_SUBSCRIPTIONS_COLLECTION);
}

export const subscriptionId = (endpoint: string): string => crypto.createHash('sha256').update(endpoint).digest('hex');

export async function saveSubscription(input: {
  recipientKey: string;
  username: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent: string;
}): Promise<void> {
  const col = await subscriptions();
  const now = new Date();
  await col.updateOne(
    { _id: subscriptionId(input.endpoint) },
    {
      $set: { recipientKey: input.recipientKey, username: input.username, endpoint: input.endpoint, keys: input.keys, userAgent: input.userAgent, updatedAt: now, failures: 0 },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
}

export async function removeSubscription(endpoint: string, recipientKey?: string): Promise<boolean> {
  const col = await subscriptions();
  const filter: Partial<PushSubscriptionDoc> = { _id: subscriptionId(endpoint) };
  if (recipientKey) filter.recipientKey = recipientKey;
  const res = await col.deleteOne(filter);
  return res.deletedCount > 0;
}

export async function listSubscriptions(recipientKeys: string[]): Promise<PushSubscriptionDoc[]> {
  if (recipientKeys.length === 0) return [];
  const col = await subscriptions();
  return col.find({ recipientKey: { $in: recipientKeys } }).toArray();
}

export async function countSubscriptions(recipientKey: string): Promise<number> {
  return (await subscriptions()).countDocuments({ recipientKey });
}

export async function hasSubscription(endpoint: string, recipientKey: string): Promise<boolean> {
  return (await (await subscriptions()).countDocuments({ _id: subscriptionId(endpoint), recipientKey })) > 0;
}

export async function getPreferences(recipientKey: string): Promise<NotificationPreferences> {
  const doc = await (await pushDb()).collection<NotificationPrefsDoc>(NOTIFICATION_PREFS_COLLECTION).findOne({ _id: recipientKey });
  return normalizeNotificationPreferences(doc?.categories);
}

export async function getPreferencesMap(recipientKeys: string[]): Promise<Map<string, NotificationPreferences>> {
  const out = new Map<string, NotificationPreferences>();
  if (recipientKeys.length === 0) return out;
  const docs = await (await pushDb())
    .collection<NotificationPrefsDoc>(NOTIFICATION_PREFS_COLLECTION)
    .find({ _id: { $in: recipientKeys } })
    .toArray();
  for (const key of recipientKeys) out.set(key, normalizeNotificationPreferences(docs.find((d) => d._id === key)?.categories));
  return out;
}

export async function savePreferences(recipientKey: string, prefs: NotificationPreferences): Promise<NotificationPreferences> {
  const categories = normalizeNotificationPreferences(prefs);
  await (await pushDb())
    .collection<NotificationPrefsDoc>(NOTIFICATION_PREFS_COLLECTION)
    .updateOne({ _id: recipientKey }, { $set: { categories, updatedAt: new Date() } }, { upsert: true });
  return categories;
}

/**
 * ثبت اتمیک کلید dedupe. true یعنی «اولین بار است، ارسال کن»؛ false یعنی قبلاً ارسال شده.
 * چون _id یکتاست، حتی دو نمونهٔ هم‌زمان هم فقط یک‌بار true می‌گیرند.
 */
export async function claimDedupeKey(key: string): Promise<boolean> {
  try {
    await (await pushDb()).collection<NotificationLogDoc>(NOTIFICATION_LOG_COLLECTION).insertOne({ _id: key, createdAt: new Date() });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return false;
    throw error;
  }
}

/** قفل کوتاه‌مدت برای اینکه دو تیک (یا دو کانتینر) هم‌زمان یادآور حساب نکنند. */
export async function acquireLock(name: string, ttlMs: number, owner: string): Promise<boolean> {
  const col = (await pushDb()).collection<SchedulerLockDoc>(SCHEDULER_LOCKS_COLLECTION);
  const now = new Date();
  try {
    const res = await col.findOneAndUpdate(
      { _id: name, $or: [{ until: { $lt: now } }, { owner }] },
      { $set: { until: new Date(now.getTime() + ttlMs), owner } },
      { upsert: true, returnDocument: 'after' },
    );
    return Boolean(res);
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return false;
    throw error;
  }
}

export async function releaseLock(name: string, owner: string): Promise<void> {
  await (await pushDb()).collection<SchedulerLockDoc>(SCHEDULER_LOCKS_COLLECTION).deleteOne({ _id: name, owner });
}
