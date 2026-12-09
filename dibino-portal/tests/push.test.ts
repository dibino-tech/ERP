/**
 * اعلان‌های Push: تشخیص رویداد از تغییرات، یادآورهای زمانی، dedupe در Mongo، حذف اشتراک‌های مرده
 * و APIهای اشتراک/تنظیمات (بدون ارسال واقعی؛ ارسال با sender جعلی شبیه‌سازی می‌شود).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { getMongoClient, getMongoDbName } from '../lib/mongo-client';
import { getWorkspaceRepository } from '../lib/storage';
import { runReminderTick } from '../lib/push/scheduler';
import { deliverEvents, recipientKeyFor, setPushSenderForTests, type PushSender } from '../lib/push/service';
import { PUSH_SUBSCRIPTIONS_COLLECTION, savePreferences, saveSubscription } from '../lib/push/store';
import {
  collectDueReminders,
  defaultNotificationPreferences,
  diffWorkspaceEvents,
  tehranToEpoch,
  type NotificationEvent,
} from '../src/notifications';
import type { AuthUser, WorkspacePayload } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

process.env.AUTH_SESSION_SECRET = 'push-test-secret-0123456789abcdef-0123456789';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'ad', password: 'ad-pass-1', role: 'admin' },
  { username: 'ali', password: 'ali-pass-1', role: 'editor', memberId: 'm1' },
  { username: 'sara', password: 'sara-pass-1', role: 'editor', memberId: 'm2' },
]);

/* eslint-disable @typescript-eslint/no-require-imports */
const loginRoute = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const wsRoute = require('../app/api/workspace/route') as typeof import('../app/api/workspace/route');
const pushConfig = require('../app/api/push/config/route') as typeof import('../app/api/push/config/route');
const pushSub = require('../app/api/push/subscription/route') as typeof import('../app/api/push/subscription/route');
const pushPrefs = require('../app/api/push/preferences/route') as typeof import('../app/api/push/preferences/route');
const pushTest = require('../app/api/push/test/route') as typeof import('../app/api/push/test/route');

const BASE = 'http://portal.test';
const req = (url: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(new URL(url, BASE), {
    method: init.method ?? 'GET',
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers: {
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(init.cookie ? { cookie: init.cookie } : {}),
      ...(init.headers ?? {}),
    },
  });

const ali: AuthUser = { username: 'ali', displayName: 'علی', role: 'editor', roleLabel: 'ویرایشگر', memberId: 'm1' };
const sara: AuthUser = { username: 'sara', displayName: 'سارا', role: 'editor', roleLabel: 'ویرایشگر', memberId: 'm2' };

const ACTOR_ALI = { recipientKey: 'm1', name: 'علی' };
const ACTOR_ADMIN = { recipientKey: 'user:ad', name: 'مدیر' };

function baseWorkspace(extra: Record<string, unknown> = {}): WorkspacePayload {
  return normalizeWorkspacePayload({
    members: [
      { id: 'm1', name: 'علی', username: 'ali', active: true, weeklySchedule: [] },
      { id: 'm2', name: 'سارا', username: 'sara', active: true },
      { id: 'm3', name: 'رضا', username: 'reza', active: true },
    ],
    projects: [
      {
        id: 'p1',
        code: 'PRJ-1',
        name: 'سایت آلفا',
        owner: 'm1',
        technicalManager: 'm3',
        status: 'progress',
        recordStatus: 'active',
        actions: [{ id: 'a1', title: 'طراحی صفحه', assigneeId: 'm2', status: 'open', deadline: '2030-01-10' }],
      },
    ],
    ...extra,
  });
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const titles = (events: NotificationEvent[]) => events.map((e) => `${e.category}|${e.payload.title}|${e.recipients.join(',')}`);

test.before(async () => {
  await setupMongoTestEnv('portal_push');
});

test.after(async () => {
  setPushSenderForTests(null);
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

test('diff: no change → no notifications', () => {
  const ws = baseWorkspace();
  assert.deepEqual(diffWorkspaceEvents(ws, clone(ws), ACTOR_ALI, ['user:ad']), []);
});

test('diff: new action assigned notifies the assignee but never the actor', () => {
  const prev = baseWorkspace();
  const next = clone(prev);
  next.projects[0]!.actions.push({ ...next.projects[0]!.actions[0]!, id: 'a2', title: 'تست', assigneeId: 'سارا' });
  const events = diffWorkspaceEvents(prev, next, ACTOR_ALI, []);
  assert.deepEqual(titles(events), ['actions|اقدام جدید برای شما|m2']);
  assert.equal(events[0]!.payload.url, '/projects/p1?tab=actions');
  assert.match(events[0]!.payload.body, /توسط علی/);

  // سارا به خودش اقدام می‌دهد → بی‌اعلان
  assert.deepEqual(diffWorkspaceEvents(prev, next, { recipientKey: 'm2', name: 'سارا' }, []), []);
});

test('diff: action status/deadline changes and completion reach the right people', () => {
  const prev = baseWorkspace();
  const done = clone(prev);
  done.projects[0]!.actions[0]!.status = 'done';
  // سارا (مسئول) انجامش داد → مالک (علی) و مدیر فنی (رضا) خبردار می‌شوند، خودش نه
  assert.deepEqual(titles(diffWorkspaceEvents(prev, done, { recipientKey: 'm2', name: 'سارا' }, [])), ['actions|اقدام انجام شد|m1,m3']);

  const moved = clone(prev);
  moved.projects[0]!.actions[0]!.deadline = '2030-02-01';
  assert.deepEqual(titles(diffWorkspaceEvents(prev, moved, ACTOR_ALI, [])), ['actions|مهلت اقدام تغییر کرد|m2']);
});

test('diff: active project changes notify the project team', () => {
  const prev = baseWorkspace();
  const next = clone(prev);
  next.projects[0]!.status = 'attention';
  next.projects[0]!.technicalManager = 'm2';
  const t = titles(diffWorkspaceEvents(prev, next, ACTOR_ADMIN, []));
  assert.ok(t.includes('projects|شما مدیر فنی پروژه شدید|m2'));
  assert.ok(t.includes('projects|تغییر در پروژهٔ سایت آلفا|m1,m2'));

  const archived = clone(prev);
  archived.projects[0]!.recordStatus = 'archived';
  archived.projects[0]!.status = 'done';
  assert.deepEqual(diffWorkspaceEvents(prev, archived, ACTOR_ADMIN, []), []);
});

test('diff: meetings — one invite per recurring series, changes and cancellation', () => {
  const prev = baseWorkspace();
  const mk = (id: string, date: string) => ({
    id,
    title: 'استندآپ',
    kind: 'team',
    scheduleMode: 'recurring',
    recurrencePattern: 'هفتگی',
    seriesId: 's1',
    date,
    startTime: '10:00',
    attendees: [{ id: `x-${id}`, kind: 'member', memberId: 'm2' }, { id: `y-${id}`, kind: 'member', memberId: 'm1' }],
  });
  const next = normalizeWorkspacePayload({ ...clone(prev), erpMeetings: [mk('e1', '2030-01-05'), mk('e2', '2030-01-12'), mk('e3', '2030-01-19')] });
  assert.deepEqual(titles(diffWorkspaceEvents(prev, next, ACTOR_ALI, [])), ['meetings|دعوت به جلسه|m2']);

  const moved = clone(next);
  moved.erpMeetings[0]!.startTime = '11:00';
  assert.deepEqual(titles(diffWorkspaceEvents(next, moved, ACTOR_ALI, [])), ['meetings|زمان جلسه تغییر کرد|m2']);

  const removed = clone(next);
  removed.erpMeetings = [];
  assert.deepEqual(titles(diffWorkspaceEvents(next, removed, ACTOR_ALI, [])), ['meetings|جلسه لغو شد|m2']);
});

test('diff: HR requests go to admins, decisions go back to the member', () => {
  const prev = baseWorkspace();
  const submitted = normalizeWorkspacePayload({
    ...clone(prev),
    leaveRequests: [{ id: 'l1', memberId: 'm2', leaveType: 'استحقاقی', fromDate: '2030-01-05', toDate: '2030-01-06', status: 'pending', fullDay: true }],
    attendanceCorrections: [{ id: 'c1', memberId: 'm2', date: '2030-01-04', workDayId: 'wd1', entryId: 'e1', kind: 'cancellation', status: 'pending', description: 'اشتباه' }],
  });
  const sub = titles(diffWorkspaceEvents(prev, submitted, { recipientKey: 'm2', name: 'سارا' }, ['user:ad', 'm1']));
  assert.deepEqual(sub, ['hr|درخواست مرخصی جدید|user:ad,m1', 'hr|درخواست ابطال تردد جدید|user:ad,m1']);

  const decided = clone(submitted);
  decided.leaveRequests[0]!.status = 'rejected';
  decided.attendanceCorrections[0]!.status = 'approved';
  const dec = titles(diffWorkspaceEvents(submitted, decided, ACTOR_ADMIN, ['user:ad']));
  assert.deepEqual(dec, ['hr|مرخصی شما رد شد|m2', 'hr|ابطال تردد شما تأیید شد|m2']);
});

test('diff: vault grant notifies the grantee', () => {
  const prev = baseWorkspace();
  const next = normalizeWorkspacePayload({
    ...clone(prev),
    vaultCredentials: [{ id: 'v1', title: 'هاست', kind: 'hosting', status: 'active' }],
    vaultGrants: [{ id: 'g1', credentialId: 'v1', memberId: 'm2', grantedAt: '2030-01-01', grantedBy: 'ad' }],
  });
  assert.deepEqual(titles(diffWorkspaceEvents(prev, next, ACTOR_ADMIN, [])), ['vault|دسترسی جدید در گاوصندوق|m2']);
});

test('reminders: deadlines fire once a day at 09:00 Tehran, not before', () => {
  const ws = baseWorkspace();
  ws.projects[0]!.actions[0]!.deadline = '2030-01-10';
  const at = (date: string, time: string) => new Date(tehranToEpoch(date, time)!);
  assert.deepEqual(collectDueReminders(ws, at('2030-01-09', '08:55')), []);
  const tomorrow = collectDueReminders(ws, at('2030-01-09', '09:01'));
  assert.deepEqual(titles(tomorrow), ['deadlines|مهلت اقدام فردا است|m2']);
  assert.equal(tomorrow[0]!.dedupeKey, 'due-tomorrow:p1:a1:2030-01-10');
  assert.deepEqual(titles(collectDueReminders(ws, at('2030-01-10', '10:00'))), ['deadlines|مهلت اقدام امروز است|m2']);
  assert.deepEqual(titles(collectDueReminders(ws, at('2030-01-11', '09:30'))), ['deadlines|اقدام عقب افتاد|m2']);
  // بعد از پنجره (مثلاً سرور خاموش بوده) یادآور کهنه ارسال نمی‌شود
  assert.deepEqual(collectDueReminders(ws, at('2030-01-11', '20:00')), []);
  ws.projects[0]!.actions[0]!.status = 'done';
  assert.deepEqual(collectDueReminders(ws, at('2030-01-10', '10:00')), []);
});

test('reminders: meeting 15 minutes before start and end-of-day report', () => {
  const ws = normalizeWorkspacePayload({
    ...clone(baseWorkspace()),
    members: [
      { id: 'm1', name: 'علی', username: 'ali', active: true },
      {
        id: 'm2',
        name: 'سارا',
        username: 'sara',
        active: true,
        // ۲۰۳۰-۰۱-۰۸ سه‌شنبه است (اندیس ۳)
        weeklySchedule: [{ dayOfWeek: 3, working: true, startTime: '09:00', endTime: '17:00' }],
      },
    ],
    erpMeetings: [
      { id: 'e1', title: 'بازبینی', kind: 'team', scheduleMode: 'one-off', date: '2030-01-08', startTime: '14:00', attendees: [{ id: 'x', kind: 'member', memberId: 'm2' }], createdBy: 'm1' },
    ],
    workDays: [{ id: 'wd1', memberId: 'm2', date: '2030-01-08', status: 'in-progress', entries: [{ id: 'en1', type: 'check-in', at: '2030-01-08T09:02:00', source: 'self', note: '' }] }],
  });
  const at = (time: string) => new Date(tehranToEpoch('2030-01-08', time)!);
  assert.deepEqual(collectDueReminders(ws, at('13:40')), []);
  assert.deepEqual(titles(collectDueReminders(ws, at('13:50'))), ['meetings|جلسه ساعت ۱۴:۰۰|m2,m1']);
  assert.deepEqual(collectDueReminders(ws, at('14:01')), []);
  assert.deepEqual(collectDueReminders(ws, at('16:59')), []);
  assert.deepEqual(titles(collectDueReminders(ws, at('17:05'))), ['hr|گزارش پایان روز|m2']);
  ws.workDays[0]!.eodSubmittedAt = '2030-01-08T17:01:00';
  ws.workDays[0]!.eodReport = 'انجام شد';
  assert.deepEqual(collectDueReminders(ws, at('17:05')), []);
});

test('delivery: preferences, dedupe across ticks/restarts and dead subscription cleanup (Mongo)', async () => {
  const sent: Array<{ endpoint: string; body: string }> = [];
  const sender: PushSender = async (sub, body) => {
    if (sub.endpoint.includes('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    sent.push({ endpoint: sub.endpoint, body });
    return { statusCode: 201 };
  };
  setPushSenderForTests(sender);
  const keys = { p256dh: 'BPk3', auth: 'auth1' };
  await saveSubscription({ recipientKey: 'm2', username: 'sara', endpoint: 'https://push.example/sara-phone', keys, userAgent: 't' });
  await saveSubscription({ recipientKey: 'm2', username: 'sara', endpoint: 'https://push.example/gone-laptop', keys, userAgent: 't' });
  await saveSubscription({ recipientKey: 'm1', username: 'ali', endpoint: 'https://push.example/ali-phone', keys, userAgent: 't' });

  const ev: NotificationEvent = { category: 'deadlines', recipients: ['m1', 'm2'], dedupeKey: 'k-1', payload: { title: 't', body: 'b', url: '/dashboard', tag: 't' } };
  await savePreferences('m1', { ...defaultNotificationPreferences(), deadlines: false });
  const r1 = await deliverEvents([ev]);
  assert.equal(r1.sent, 1, 'only sara (ali muted deadlines)');
  assert.equal(r1.removed, 1, '410 subscription removed');
  assert.deepEqual(sent.map((s) => s.endpoint), ['https://push.example/sara-phone']);
  assert.equal(JSON.parse(sent[0]!.body).url, '/dashboard');
  const r2 = await deliverEvents([ev]);
  assert.equal(r2.sent, 0);
  assert.equal(r2.skippedDuplicate, 1);
  const col = (await getMongoClient()).db(getMongoDbName()).collection(PUSH_SUBSCRIPTIONS_COLLECTION);
  assert.equal(await col.countDocuments({ recipientKey: 'm2' }), 1);

  // زمان‌بند: دو تیک پشت‌سرهم (یا بعد از ری‌استارت) فقط یک‌بار یادآور می‌فرستد
  const repo = getWorkspaceRepository();
  const ws = baseWorkspace();
  ws.projects[0]!.actions[0]!.deadline = '2030-01-10';
  await repo.write(ws, (await repo.read()).revision);
  sent.length = 0;
  const now = new Date(tehranToEpoch('2030-01-09', '09:10')!);
  const t1 = await runReminderTick(now);
  const t2 = await runReminderTick(new Date(now.getTime() + 60_000));
  assert.equal(t1?.sent, 1);
  assert.equal(t2?.sent ?? 0, 0);
  assert.equal(sent.length, 1);
  assert.match(JSON.parse(sent[0]!.body).title, /مهلت اقدام فردا/);
});

test('API: config/subscription/preferences/test and push after a real workspace save', async () => {
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  const off = (await (await pushConfig.GET()).json()) as { enabled: boolean };
  assert.equal(off.enabled, false);

  const login = async (username: string, password: string, ip: string) => {
    const res = await loginRoute.POST(req('/api/auth/login', { method: 'POST', body: { username, password }, headers: { 'x-forwarded-for': ip } }));
    assert.equal(res.status, 200);
    return (res.headers.get('set-cookie') || '').split(';')[0] as string;
  };
  const adCookie = await login('ad', 'ad-pass-1', '10.9.0.1');
  const saraCookie = await login('sara', 'sara-pass-1', '10.9.0.2');
  const subscription = { endpoint: 'https://push.example/sara-api', keys: { p256dh: 'BKey_123-abc', auth: 'Auth_1' } };

  // بدون VAPID اشتراک پذیرفته نمی‌شود ولی اپ کار می‌کند
  assert.equal((await pushSub.POST(req('/api/push/subscription', { method: 'POST', cookie: saraCookie, body: { subscription } }))).status, 503);

  process.env.VAPID_PUBLIC_KEY = 'BPublicKeyForTestsOnly';
  process.env.VAPID_PRIVATE_KEY = 'private-key-for-tests-only';
  process.env.VAPID_SUBJECT = 'mailto:admin@dibino.tech';
  const on = (await (await pushConfig.GET()).json()) as { enabled: boolean; publicKey: string };
  assert.deepEqual(on, { enabled: true, publicKey: 'BPublicKeyForTestsOnly' });

  assert.equal((await pushSub.POST(req('/api/push/subscription', { method: 'POST', body: { subscription } }))).status, 401);
  assert.equal((await pushSub.POST(req('/api/push/subscription', { method: 'POST', cookie: saraCookie, body: { subscription: { endpoint: 'http://insecure', keys: subscription.keys } } }))).status, 422);
  assert.equal((await pushSub.POST(req('/api/push/subscription', { method: 'POST', cookie: saraCookie, body: { subscription } }))).status, 200);
  const status = (await (await pushSub.GET(req(`/api/push/subscription?endpoint=${encodeURIComponent(subscription.endpoint)}`, { cookie: saraCookie }))).json()) as { subscribed: boolean };
  assert.equal(status.subscribed, true);

  const prefsRes = await pushPrefs.PUT(req('/api/push/preferences', { method: 'PUT', cookie: saraCookie, body: { preferences: { vault: false, bogus: true } } }));
  const prefs = ((await prefsRes.json()) as { preferences: Record<string, boolean> }).preferences;
  assert.equal(prefs.vault, false);
  assert.equal(prefs.actions, true);
  assert.equal('bogus' in prefs, false);

  const sent: string[] = [];
  setPushSenderForTests(async (sub, body) => {
    sent.push(`${sub.endpoint} ${JSON.parse(body).title}`);
    return { statusCode: 201 };
  });
  assert.equal((await pushTest.POST(req('/api/push/test', { method: 'POST', cookie: saraCookie }))).status, 200);
  assert.ok(sent.some((s) => s.startsWith('https://push.example/sara-api Loop')));

  // مدیر یک اقدام جدید به سارا می‌دهد → اعلان به دستگاه سارا
  sent.length = 0;
  const cur = (await (await wsRoute.GET(req('/api/workspace', { cookie: adCookie }))).json()) as { workspace: WorkspacePayload };
  const next = clone(cur.workspace);
  next.projects[0]!.actions.push({ ...next.projects[0]!.actions[0]!, id: 'a-new', title: 'اقدام از API', assigneeId: 'm2', status: 'open' });
  const put = await wsRoute.PUT(req('/api/workspace', { method: 'PUT', cookie: adCookie, body: { workspace: next, baseRevision: cur.workspace.revision } }));
  assert.equal(put.status, 200);
  for (let i = 0; i < 40 && !sent.some((s) => s.includes('اقدام جدید')); i += 1) await new Promise((r) => setTimeout(r, 50));
  assert.ok(sent.some((s) => s.startsWith('https://push.example/sara-api اقدام جدید برای شما')), sent.join('\n'));

  // DELETE فقط اشتراک خود کاربر را پاک می‌کند
  assert.equal((await pushSub.DELETE(req('/api/push/subscription', { method: 'DELETE', cookie: saraCookie, body: { endpoint: subscription.endpoint } }))).status, 200);
  assert.equal(recipientKeyFor(sara, baseWorkspace().members), 'm2');
  assert.equal(recipientKeyFor({ ...ali, memberId: undefined, username: 'ad', displayName: 'مدیر' }, baseWorkspace().members), 'user:ad');
});
