import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';
import { decryptSecret, encryptSecret, isEncryptedSecret } from '../lib/vault-crypto';
import { AccessError, mergeScopedWrite, scopeWorkspace } from '../src/access';
import { applyEntityOp, EntityError } from '../src/entity-ops';
import {
  appendPreviousCodeNote,
  buildUnifiedCalendarEvents,
  computeMeetingStatus,
  generateRecurringDates,
} from '../src/erp-domain';
import type { AuthUser } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { validateWorkspace } from '../src/workspace-schema';

process.env.AUTH_SESSION_SECRET = 'erp-test-secret-0123456789abcdef-0123456789';
process.env.VAULT_ENCRYPTION_KEY = 'erp-test-vault-key-0123456789abcdef-0123456789';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'ad', password: 'ad-pass-1', role: 'admin' },
  { username: 'ali', password: 'ali-pass-1', role: 'editor', memberId: 'm1' },
  { username: 'sara', password: 'sara-pass-1', role: 'editor', memberId: 'm2' },
]);

/* eslint-disable @typescript-eslint/no-require-imports */
const loginRoute = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const wsRoute = require('../app/api/workspace/route') as typeof import('../app/api/workspace/route');
const vaultRoute = require('../app/api/vault/route') as typeof import('../app/api/vault/route');
const vaultReveal = require('../app/api/vault/[id]/reveal/route') as typeof import('../app/api/vault/[id]/reveal/route');
const vaultGrants = require('../app/api/vault/grants/route') as typeof import('../app/api/vault/grants/route');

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
const ctx = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });

const admin: AuthUser = { username: 'ad', displayName: 'مدیر', role: 'admin', roleLabel: 'مدیر سامانه' };
const ali: AuthUser = { username: 'ali', displayName: 'علی', role: 'editor', roleLabel: 'ویرایشگر', memberId: 'm1' };
const sara: AuthUser = { username: 'sara', displayName: 'سارا', role: 'editor', roleLabel: 'ویرایشگر', memberId: 'm2' };

async function signIn(username: string, password: string, ip: string): Promise<string> {
  const res = await loginRoute.POST(
    req('/api/auth/login', { method: 'POST', body: { username, password }, headers: { 'x-forwarded-for': ip } }),
  );
  assert.equal(res.status, 200);
  return (res.headers.get('set-cookie') || '').split(';')[0] as string;
}

test.before(async () => {
  await setupMongoTestEnv('portal_erp');
});

test.after(async () => {
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

test('Vault AES-256-GCM encryption roundtrip and closed workday server lock', () => {
  const cipher = encryptSecret('Super$ecret!1405');
  assert.equal(isEncryptedSecret(cipher), true);
  assert.notEqual(cipher.includes('Super$ecret'), true);
  assert.equal(decryptSecret(cipher), 'Super$ecret!1405');

  const ws = normalizeWorkspacePayload({
    members: [{ id: 'm1', name: 'علی', username: 'ali', active: true }],
    workDays: [
      {
        id: 'wd-closed',
        memberId: 'm1',
        date: '2026-11-30',
        status: 'closed',
        entries: [{ id: 'e1', type: 'check-in', at: '2026-11-30T09:00:00', source: 'self', note: '' }],
        eodReport: 'گزارش ثبت‌شده',
      },
    ],
  });
  const scoped = scopeWorkspace(ws, ali).workspace;
  const tampered = structuredClone(scoped);
  tampered.workDays[0]!.eodReport = 'تغییر غیرمجاز';
  assert.throws(() => mergeScopedWrite(ws, tampered, ali), AccessError);
});

test('Meetings: recurring generation, validation, scoping, and project code history note', () => {
  // شنبه (0) و سه‌شنبه (3) از شنبه 2026-11-28 برای ۲ هفته = ۴ نوبت
  const dates = generateRecurringDates('2026-11-28', 'هفتگی', [0, 3], '2026-12-10', 12);
  assert.deepEqual(dates, ['2026-11-28', '2026-12-01', '2026-12-05', '2026-12-08']);
  assert.equal(computeMeetingStatus({ date: '2026-11-20', startTime: '10:00', manualStatus: '' }, '2026-12-01'), 'pending-status');
  assert.equal(computeMeetingStatus({ date: '2026-12-05', startTime: '10:00', manualStatus: '' }, '2026-12-01'), 'awaiting');
  assert.equal(appendPreviousCodeNote('DB-1405-0001', 'DB-1405-0002', 'یادداشت'), 'یادداشت\nکد قبلی: DB-1405-0001');

  let ws = normalizeWorkspacePayload({
    members: [
      { id: 'm1', name: 'علی', username: 'ali', active: true },
      { id: 'm2', name: 'سارا', username: 'sara', active: true },
    ],
    projects: [
      {
        id: 'p1',
        code: 'DB-1405-0001',
        name: 'پروژه ۱',
        owner: 'm1',
        finalDeadline: '2026-12-20',
        milestoneDetails: [{ id: 'ms1', title: 'فاز ۱', status: 'delayed', customerDeadline: '2026-12-10', order: 0 }],
      },
    ],
  });
  assert.equal(validateWorkspace(ws).ok, true);

  // همکار نمی‌تواند جلسهٔ تیمی بسازد
  assert.throws(
    () =>
      applyEntityOp(ws, ali, {
        kind: 'erpMeetings',
        method: 'create',
        data: { title: 'جلسهٔ تیم', kind: 'team', date: '2026-12-02', startTime: '10:00', deliveryMode: 'in-person' },
      }),
    (e: unknown) => e instanceof EntityError && e.status === 403,
  );

  // مهمان تایپی بدون توضیح هویت باید با ۴۲۲ رد شود
  assert.throws(
    () =>
      applyEntityOp(ws, admin, {
        kind: 'erpMeetings',
        method: 'create',
        data: {
          title: 'جلسهٔ مهمان',
          kind: 'team',
          date: '2026-12-02',
          startTime: '10:00',
          deliveryMode: 'in-person',
          attendees: [{ id: 'a1', kind: 'guest', guestName: 'رضا', guestDescription: '' }],
        },
      }),
    (e: unknown) => e instanceof EntityError && e.status === 422,
  );

  // جلسهٔ تیمی با حضور سارا توسط مدیر ساخته می‌شود
  ws = applyEntityOp(ws, admin, {
    kind: 'erpMeetings',
    method: 'create',
    data: {
      id: 'meet-1',
      title: 'هماهنگی تیم',
      kind: 'team',
      date: '2026-12-02',
      startTime: '11:00',
      deliveryMode: 'online',
      onlineUrl: 'https://meet.example/team',
      attendees: [
        { id: 'a1', kind: 'member', memberId: 'm2' },
        { id: 'a2', kind: 'guest', guestName: 'رضا', guestDescription: 'مشاور محصول' },
      ],
    },
  }).next;

  // سارا جلسه را می‌بیند، علی (که نه حاضر است و نه پروژهٔ اوست) نمی‌بیند
  assert.equal(scopeWorkspace(ws, sara).workspace.erpMeetings.length, 1);
  assert.equal(scopeWorkspace(ws, ali).workspace.erpMeetings.length, 0);

  // تقویم یکپارچه برای علی شامل ددلاین مایلستون و پروژهٔ خودش است، اما جلسهٔ سارا نه
  const aliCal = buildUnifiedCalendarEvents(scopeWorkspace(ws, ali).workspace, ali, { mode: 'mine' }, '2026-12-01');
  assert.ok(aliCal.some((e) => e.kind === 'milestone-deadline'));
  assert.ok(aliCal.some((e) => e.kind === 'project-deadline'));
  assert.equal(aliCal.some((e) => e.id === 'erp-meet:meet-1'), false);

  // تقویم یکپارچه تیمی برای مدیر همه را می‌بیند
  const teamCal = buildUnifiedCalendarEvents(ws, admin, { mode: 'team' }, '2026-12-01');
  assert.ok(teamCal.some((e) => e.id === 'erp-meet:meet-1'));
});

test('Vault API: secrets are never leaked in workspace and reveal enforces per-person grants', async () => {
  const adCookie = await signIn('ad', 'ad-pass-1', '3.3.3.1');
  const aliCookie = await signIn('ali', 'ali-pass-1', '3.3.3.2');
  const saraCookie = await signIn('sara', 'sara-pass-1', '3.3.3.3');

  // Seed members + project owned by Ali
  const cur = (await (await wsRoute.GET(req('/api/workspace', { cookie: adCookie }))).json()) as {
    workspace: { revision: number; [k: string]: unknown };
  };
  await wsRoute.PUT(
    req('/api/workspace', {
      method: 'PUT',
      cookie: adCookie,
      body: {
        baseRevision: cur.workspace.revision,
        workspace: {
          ...cur.workspace,
          members: [
            { id: 'm1', name: 'علی', username: 'ali', active: true },
            { id: 'm2', name: 'سارا', username: 'sara', active: true },
          ],
          projects: [{ id: 'p1', code: 'DB-1405-0010', name: 'پروژه ۱', owner: 'm1', recordStatus: 'active', order: 0, defaultOrder: 0, tone: 1, initials: 'پ', desc: '', notes: '', client: '', customerId: '', team: '', department: '', technicalManager: '', registeredAt: '', finalDeadline: '', labels: [], logoUrl: '', ratings: { urgency: null, value: null, risk: null, dependency: null }, keyDocuments: { prdUrl: '', prdStatus: 'undefined', agreementUrl: '', agreementStatus: 'none', driveFolderUrl: '' }, phases: [], milestoneDetails: [], actions: [], meetings: [], assets: [], addresses: [], history: [], createdAt: '2026-12-01', updatedAt: '2026-12-01' }],
        },
      },
    }),
  );

  // Admin creates a credential linked to p1
  const createdRes = await vaultRoute.POST(
    req('/api/vault', {
      method: 'POST',
      cookie: adCookie,
      body: { title: 'پنل ادمین', kind: 'پنل ادمین', projectId: 'p1', username: 'root', secret: 'TopSecret#99', status: 'active' },
    }),
  );
  assert.equal(createdRes.status, 201);
  const created = (await createdRes.json()) as { item: { id: string; secretCiphertext: string; hasSecret: boolean } };
  assert.equal(created.item.secretCiphertext, '', 'مقدار رمز نباید در پاسخ POST برگردد');
  assert.equal(created.item.hasSecret, true);

  // علی با اینکه مالک پروژهٔ p1 است، بدون grant نباید اعتبارنامه را ببیند یا reveal کند!
  const aliWs = (await (await wsRoute.GET(req('/api/workspace', { cookie: aliCookie }))).json()) as {
    workspace: { vaultCredentials: unknown[] };
  };
  assert.equal(aliWs.workspace.vaultCredentials.length, 0);
  const aliDenied = await vaultReveal.POST(req(`/api/vault/${created.item.id}/reveal`, { method: 'POST', cookie: aliCookie }), ctx({ id: created.item.id }));
  assert.equal(aliDenied.status, 403);

  // مدیر فقط به علی دسترسی نفر‌به‌نفر می‌دهد
  const grantRes = await vaultGrants.POST(
    req('/api/vault/grants', { method: 'POST', cookie: adCookie, body: { credentialId: created.item.id, memberId: 'm1' } }),
  );
  assert.equal(grantRes.status, 201);

  // حالا علی می‌تواند reveal کند، ولی سارا همچنان 403 می‌گیرد
  const aliOk = await vaultReveal.POST(req(`/api/vault/${created.item.id}/reveal`, { method: 'POST', cookie: aliCookie }), ctx({ id: created.item.id }));
  assert.equal(aliOk.status, 200);
  assert.equal(((await aliOk.json()) as { secret: string }).secret, 'TopSecret#99');

  const saraDenied = await vaultReveal.POST(req(`/api/vault/${created.item.id}/reveal`, { method: 'POST', cookie: saraCookie }), ctx({ id: created.item.id }));
  assert.equal(saraDenied.status, 403);
});
