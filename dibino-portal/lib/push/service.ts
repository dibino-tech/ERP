import webpush from 'web-push';
import { parseConfiguredUsers } from '../auth';
import { resolveMember, normalizeIdentity } from '../../src/access';
import { diffWorkspaceEvents, type NotificationEvent, type NotificationPayload } from '../../src/notifications';
import { createDefaultRoles, findRoleById, findRoleByName } from '../../src/roles';
import type { RoleDefinition } from '../../src/roles';
import type { AuthUser, WorkspaceMember, WorkspacePayload } from '../../src/types';
import { getVapidConfig } from './config';
import {
  claimDedupeKey,
  getPreferencesMap,
  listSubscriptions,
  subscriptions,
  type PushSubscriptionDoc,
} from './store';

/** کلید گیرندهٔ یک کاربر: شناسهٔ عضو تیم، یا برای حساب env بدون عضو `user:<username>`. */
export function recipientKeyFor(user: AuthUser, members: WorkspaceMember[]): string {
  return resolveMember(user, members)?.id ?? `user:${normalizeIdentity(user.username)}`;
}

/** دریافت‌کنندگان اعلان‌های مدیریتی: کاربران admin در PORTAL_USERS_JSON و اعضایی که نقششان مجوز notifications.admin دارد. */
export function adminRecipientKeys(members: WorkspaceMember[], roles?: RoleDefinition[]): string[] {
  const keys = new Set<string>();
  const effectiveRoles = roles && roles.length > 0 ? roles : createDefaultRoles();
  try {
    for (const u of parseConfiguredUsers(process.env.PORTAL_USERS_JSON)) {
      if (u.role === 'admin') keys.add(recipientKeyFor(u, members));
    }
  } catch {
    // env نامعتبر: فقط اعضای دارای مجوز اعلان مدیریتی
  }
  for (const m of members) {
    if (m.active === false) continue;
    const roleDef = findRoleById(effectiveRoles, m.roleId) ?? findRoleByName(effectiveRoles, m.title);
    if (roleDef && (roleDef.isSystemAdmin || roleDef.permissions.includes('notifications.admin'))) {
      keys.add(m.id);
    }
  }
  return [...keys];
}

export interface SendOptions {
  TTL: number;
  urgency: 'very-low' | 'low' | 'normal' | 'high';
  topic?: string;
}
export type PushSender = (
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  body: string,
  options: SendOptions,
) => Promise<{ statusCode: number }>;

let testSender: PushSender | null = null;
let vapidFingerprint = '';

/** فقط برای تست: جایگزینی ارسال واقعی. */
export function setPushSenderForTests(fn: PushSender | null): void {
  testSender = fn;
}

function getSender(): PushSender | null {
  if (testSender) return testSender;
  const cfg = getVapidConfig();
  if (!cfg) return null;
  const fp = `${cfg.subject}|${cfg.publicKey}|${cfg.privateKey}`;
  if (fp !== vapidFingerprint) {
    webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
    vapidFingerprint = fp;
  }
  return (sub, body, options) => webpush.sendNotification(sub, body, options);
}

export interface DeliveryReport {
  sent: number;
  removed: number;
  failed: number;
  skippedDuplicate: number;
}

async function sendToSubscriptions(
  subs: PushSubscriptionDoc[],
  payload: NotificationPayload & { category: string },
  urgent: boolean,
  report: DeliveryReport,
  sender: PushSender,
): Promise<void> {
  const col = await subscriptions();
  const body = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sender({ endpoint: sub.endpoint, keys: sub.keys }, body, {
          TTL: urgent ? 30 * 60 : 24 * 60 * 60,
          urgency: urgent ? 'high' : 'normal',
        });
        report.sent += 1;
        await col.updateOne({ _id: sub._id }, { $set: { lastSuccessAt: new Date(), failures: 0 } });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // اشتراک منقضی/لغوشده (مثلاً اپ حذف شده) → پاک می‌شود.
          await col.deleteOne({ _id: sub._id });
          report.removed += 1;
          console.info(`[push] removed expired subscription (${status})`);
          return;
        }
        report.failed += 1;
        const res = await col.findOneAndUpdate({ _id: sub._id }, { $inc: { failures: 1 } }, { returnDocument: 'after' });
        if (res && res.failures >= 20) await col.deleteOne({ _id: sub._id });
        console.warn('[push] send failed', status ?? (error as Error).message);
      }
    }),
  );
}

/** ارسال رویدادها با رعایت تنظیمات هر نفر و dedupe یادآورها. */
export async function deliverEvents(events: NotificationEvent[]): Promise<DeliveryReport> {
  const report: DeliveryReport = { sent: 0, removed: 0, failed: 0, skippedDuplicate: 0 };
  const sender = getSender();
  if (!sender || events.length === 0) return report;
  const allRecipients = [...new Set(events.flatMap((e) => e.recipients))];
  const prefs = await getPreferencesMap(allRecipients);
  for (const event of events) {
    const recipients = event.recipients.filter((r) => prefs.get(r)?.[event.category] !== false);
    if (recipients.length === 0) continue;
    if (event.dedupeKey && !(await claimDedupeKey(event.dedupeKey))) {
      report.skippedDuplicate += 1;
      continue;
    }
    const subs = await listSubscriptions(recipients);
    if (subs.length === 0) continue;
    await sendToSubscriptions(subs, { ...event.payload, category: event.category }, Boolean(event.urgent), report, sender);
  }
  return report;
}

/** اعلان آزمایشی فقط برای دستگاه‌های خود کاربر. */
export async function sendTestNotification(recipientKey: string): Promise<DeliveryReport> {
  const report: DeliveryReport = { sent: 0, removed: 0, failed: 0, skippedDuplicate: 0 };
  const sender = getSender();
  if (!sender) return report;
  const subs = await listSubscriptions([recipientKey]);
  await sendToSubscriptions(
    subs,
    { title: 'Loop', body: 'اعلان‌ها روی این دستگاه فعال است.', url: '/settings?tab=notifications', tag: 'test', category: 'test' },
    true,
    report,
    sender,
  );
  return report;
}

/** محاسبه و ارسال اعلان‌های یک ذخیره. */
export async function notifyWorkspaceChangeNow(prev: WorkspacePayload, next: WorkspacePayload, user: AuthUser): Promise<DeliveryReport> {
  const members = next.members ?? [];
  const events = diffWorkspaceEvents(
    prev,
    next,
    { recipientKey: recipientKeyFor(user, members), name: resolveMember(user, members)?.name || user.displayName },
    adminRecipientKeys(members, next.roles),
  );
  return deliverEvents(events);
}

/**
 * بعد از هر ذخیرهٔ موفق صدا زده می‌شود؛ پاسخ API منتظر ارسال نمی‌ماند و خطای Push هرگز ذخیره را خراب نمی‌کند.
 */
export function notifyWorkspaceChange(prev: WorkspacePayload, next: WorkspacePayload, user: AuthUser): void {
  if (!testSender && !getVapidConfig()) return;
  void notifyWorkspaceChangeNow(prev, next, user).catch((error) => console.error('[push] notify failed', error));
}
