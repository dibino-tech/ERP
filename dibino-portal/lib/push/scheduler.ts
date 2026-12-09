import crypto from 'node:crypto';
import { collectDueReminders } from '../../src/notifications';
import { getWorkspaceRepository } from '../storage';
import { getVapidConfig } from './config';
import { deliverEvents, type DeliveryReport } from './service';
import { acquireLock, releaseLock } from './store';

const TICK_MS = 60_000;
const LOCK_NAME = 'push-reminders';
const owner = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;

/** یک دور محاسبه و ارسال یادآورها (برای تست هم استفاده می‌شود). */
export async function runReminderTick(now: Date = new Date()): Promise<DeliveryReport | null> {
  if (!(await acquireLock(LOCK_NAME, 55_000, owner))) return null;
  try {
    const ws = await getWorkspaceRepository().read();
    return await deliverEvents(collectDueReminders(ws, now));
  } finally {
    await releaseLock(LOCK_NAME, owner).catch(() => undefined);
  }
}

type SchedulerGlobal = typeof globalThis & { __loopPushScheduler?: ReturnType<typeof setInterval> };

/**
 * زمان‌بند داخل همان کانتینر (از instrumentation.ts). dedupe در Mongo است، پس ری‌استارت یا دیپلوی
 * باعث ارسال دوبارهٔ یک یادآور نمی‌شود.
 */
export function startPushScheduler(): void {
  const g = globalThis as SchedulerGlobal;
  if (g.__loopPushScheduler) return;
  if (process.env.PUSH_SCHEDULER === 'off') return;
  if (!getVapidConfig() || !process.env.MONGODB_URI?.trim()) {
    console.info('[push] VAPID/MONGODB_URI not configured; push reminders disabled.');
    return;
  }
  const tick = () => {
    runReminderTick().catch((error) => console.error('[push] reminder tick failed', error));
  };
  g.__loopPushScheduler = setInterval(tick, TICK_MS);
  g.__loopPushScheduler.unref?.();
  setTimeout(tick, 15_000).unref?.();
  console.info('[push] reminder scheduler started');
}
