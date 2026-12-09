/**
 * آزمون‌های یکپارچه‌سازی دو نسخهٔ اپ: سازگاری دادهٔ پروداکشن قبلی، امنیت گاوصندوق،
 * ذخیرهٔ ماژول‌های تازه در MongoDB و حفظ رمز ورود اعضا.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { getWorkspaceRepository } from '../lib/storage';
import { getMongoClient, getMongoDbName } from '../lib/mongo-client';
import { WORKSPACES_COLLECTION } from '../lib/mongo-storage';
import { hashPassword } from '../lib/passwords';
import { decryptSecret, encryptSecret, isVaultConfigured, VaultKeyError } from '../lib/vault-crypto';
import { preserveVaultSecrets, scopeWorkspace } from '../src/access';
import { applyEntityOp } from '../src/entity-ops';
import type { AuthUser } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { validateWorkspace } from '../src/workspace-schema';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

process.env.AUTH_SESSION_SECRET = 'unify-test-secret-0123456789abcdef-0123456789';

/* eslint-disable @typescript-eslint/no-require-imports */
const vaultRoute = require('../app/api/vault/route') as typeof import('../app/api/vault/route');
const vaultGrants = require('../app/api/vault/grants/route') as typeof import('../app/api/vault/grants/route');

const admin: AuthUser = { username: 'ad', displayName: 'مدیر', role: 'admin', roleLabel: 'مدیر سامانه' };
const VAULT_KEY = 'unify-test-vault-key-0123456789abcdef-0123456789';

test.before(async () => {
  await setupMongoTestEnv('portal_unify');
});

test.after(async () => {
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

/** شکل دادهٔ منابع انسانی که نسخهٔ قبلی پروداکشن (dibino-portal پیش از یکپارچه‌سازی) ذخیره می‌کرد. */
function legacyProductionDocument() {
  return {
    members: [
      {
        id: 'm1',
        name: 'علی',
        username: 'ali',
        active: true,
        passwordHash: hashPassword('ali-pass-123', { N: 1024, r: 8, p: 1 }),
        employmentStatus: 'فعال',
        department: 'سایت',
        weeklySchedule: [
          { dayOfWeek: 0, enabled: true, startTime: '09:00', endTime: '17:00' },
          { dayOfWeek: 5, enabled: false, startTime: '', endTime: '' },
        ],
      },
    ],
    workDays: [
      {
        id: 'wd1',
        memberId: 'm1',
        date: '2026-12-08',
        status: 'open',
        entries: [{ id: 'e1', type: 'check-in', at: '2026-12-08T09:00:00+03:30' }],
        eodReport: '',
      },
    ],
    leaveRequests: [
      {
        id: 'lv1',
        memberId: 'm1',
        leaveType: 'استحقاقی',
        fromDate: '2026-12-10',
        toDate: '2026-12-10',
        fromTime: '10:00',
        toTime: '12:00',
        status: 'pending',
        memberNote: '',
        managerNote: '',
      },
    ],
    hrSettings: {
      positions: ['برنامه‌نویس', 'سمت سفارشی'],
      departments: ['سایت', 'بخش سفارشی'],
      cooperationTypes: ['فول‌تایم'],
      employmentStatuses: ['فعال', 'معلق', 'خاتمه‌یافته'],
      leaveTypes: ['استحقاقی', 'استعلاجی'],
    },
  };
}

test('legacy production HR data is normalized without losing information', () => {
  const ws = normalizeWorkspacePayload(legacyProductionDocument());
  assert.equal(validateWorkspace(ws).ok, true);

  const member = ws.members[0]!;
  assert.ok(member.passwordHash?.startsWith('scrypt'), 'هش رمز ورود باید حفظ شود');
  const saturday = member.weeklySchedule.find((d) => d.dayOfWeek === 0)!;
  assert.equal(saturday.working, true, 'enabled قدیمی باید به working تبدیل شود');
  assert.equal(saturday.startTime, '09:00');
  assert.equal(member.weeklySchedule.find((d) => d.dayOfWeek === 5)!.working, false);

  assert.equal(ws.workDays[0]!.status, 'in-progress', 'وضعیت open قدیمی یعنی روز کاری در جریان');
  assert.equal(ws.workDays[0]!.entries.length, 1);

  const leave = ws.leaveRequests[0]!;
  assert.equal(leave.fullDay, false, 'مرخصی قدیمی با ساعت شروع و پایان، ساعتی است');
  assert.equal(leave.fromTime, '10:00');
  assert.equal(leave.toTime, '12:00');

  assert.deepEqual(
    ws.hrSettings.positions.map((p) => p.label),
    ['برنامه‌نویس', 'سمت سفارشی'],
    'فهرست‌های رشته‌ای قدیمی باید با همان برچسب‌ها حفظ شوند',
  );
  assert.ok(ws.hrSettings.departments.some((d) => d.label === 'بخش سفارشی'));
  assert.deepEqual(ws.erpMeetings, []);
  assert.deepEqual(ws.vaultCredentials, []);
  assert.deepEqual(ws.vaultGrants, []);

  // نرمال‌سازی دوباره پایدار است (ذخیره و خواندن مجدد چیزی را عوض نمی‌کند).
  assert.deepEqual(normalizeWorkspacePayload(ws), ws);
});

test('vault crypto has no hard-coded key: refuses without VAULT_ENCRYPTION_KEY', () => {
  const saved = process.env.VAULT_ENCRYPTION_KEY;
  try {
    delete process.env.VAULT_ENCRYPTION_KEY;
    process.env.AUTH_SESSION_SECRET = 'unify-test-secret-0123456789abcdef-0123456789';
    assert.equal(isVaultConfigured(), false);
    assert.throws(() => encryptSecret('x'), VaultKeyError, 'AUTH_SESSION_SECRET نباید جایگزین کلید گاوصندوق شود');
    process.env.VAULT_ENCRYPTION_KEY = 'too-short';
    assert.throws(() => encryptSecret('x'), VaultKeyError);

    process.env.VAULT_ENCRYPTION_KEY = VAULT_KEY;
    const cipher = encryptSecret('S3cret!');
    assert.ok(cipher.startsWith('enc:v1:'));
    assert.equal(decryptSecret(cipher), 'S3cret!');
    assert.equal(decryptSecret('plain-text-never-returned'), '');

    process.env.VAULT_ENCRYPTION_KEY = `${VAULT_KEY}-rotated`;
    assert.equal(decryptSecret(cipher), '', 'کلید اشتباه نباید متن را برگرداند');

    delete process.env.VAULT_ENCRYPTION_KEY;
    assert.throws(() => decryptSecret(cipher), VaultKeyError);
  } finally {
    if (saved === undefined) delete process.env.VAULT_ENCRYPTION_KEY;
    else process.env.VAULT_ENCRYPTION_KEY = saved;
  }
});

test('vault API answers 503 when VAULT_ENCRYPTION_KEY is missing', async () => {
  const saved = process.env.VAULT_ENCRYPTION_KEY;
  delete process.env.VAULT_ENCRYPTION_KEY;
  try {
    const list = await vaultRoute.GET(new NextRequest('http://portal.test/api/vault'));
    assert.equal(list.status, 503);
    const grants = await vaultGrants.GET(new NextRequest('http://portal.test/api/vault/grants'));
    assert.equal(grants.status, 503);
  } finally {
    if (saved !== undefined) process.env.VAULT_ENCRYPTION_KEY = saved;
  }
});

test('workspace writes can never inject vault ciphertext', () => {
  process.env.VAULT_ENCRYPTION_KEY = VAULT_KEY;
  const real = encryptSecret('real-secret');
  const current = normalizeWorkspacePayload({
    vaultCredentials: [{ id: 'c1', title: 'پنل', kind: 'پنل ادمین', secretCiphertext: real, hasSecret: true, status: 'active' }],
  });
  const incoming = normalizeWorkspacePayload({
    vaultCredentials: [
      { id: 'c1', title: 'پنل', kind: 'پنل ادمین', secretCiphertext: 'enc:v1:forged', hasSecret: true, status: 'active' },
      { id: 'c2', title: 'جدید', kind: 'پنل ادمین', secretCiphertext: 'plain', hasSecret: true, status: 'active' },
    ],
  });
  const out = preserveVaultSecrets(current, incoming);
  assert.equal(out.vaultCredentials.find((c) => c.id === 'c1')!.secretCiphertext, real);
  const c2 = out.vaultCredentials.find((c) => c.id === 'c2')!;
  assert.equal(c2.secretCiphertext, '');
  assert.equal(c2.hasSecret, false);
});

test('member password hash survives edits and never reaches the client', () => {
  const ws = normalizeWorkspacePayload(legacyProductionDocument());
  const hash = ws.members[0]!.passwordHash;
  const { next } = applyEntityOp(ws, admin, { kind: 'members', method: 'update', id: 'm1', data: { title: 'برنامه‌نویس' } });
  assert.equal(next.members[0]!.passwordHash, hash, 'ویرایش عضو بدون رمز تازه نباید رمز را پاک کند');
  assert.equal(next.members[0]!.title, 'برنامه‌نویس');

  const scoped = scopeWorkspace(next, admin);
  assert.equal(scoped.workspace.members[0]!.passwordHash, undefined);
  const ali: AuthUser = { username: 'ali', displayName: 'علی', role: 'editor', roleLabel: 'ویرایشگر', memberId: 'm1' };
  const own = scopeWorkspace(next, ali);
  assert.equal(own.workspace.members[0]!.passwordHash, undefined);
  assert.equal(own.access.member?.passwordHash, undefined);
});

test('meetings, vault and attendance revocations persist in the MongoDB workspace document', async () => {
  process.env.VAULT_ENCRYPTION_KEY = VAULT_KEY;
  const repo = getWorkspaceRepository();
  assert.equal(repo.mode, 'mongo');
  await repo.update((current) => {
    const seeded = normalizeWorkspacePayload({ ...current, ...legacyProductionDocument() });
    const withMeeting = applyEntityOp(seeded, admin, {
      kind: 'erpMeetings',
      method: 'create',
      data: { title: 'جلسهٔ هفتگی', kind: 'team', date: '2026-12-12', startTime: '10:00', deliveryMode: 'in-person', location: 'دفتر' },
    }).next;
    const withVault = applyEntityOp(withMeeting, admin, {
      kind: 'vaultCredentials',
      method: 'create',
      data: { title: 'پنل', kind: 'پنل ادمین', username: 'root', secretCiphertext: encryptSecret('pw-123'), hasSecret: true, status: 'active' },
    }).next;
    const withRevocation = applyEntityOp(withVault, admin, {
      kind: 'attendanceCorrections',
      method: 'create',
      data: {
        memberId: 'm1',
        date: '2026-12-08',
        workDayId: 'wd1',
        entryId: 'e1',
        kind: 'cancellation',
        targetEntryType: 'check-in',
        description: 'ورود اشتباه ثبت شد',
      },
    }).next;
    return { next: withRevocation, result: null };
  });

  const client = await getMongoClient();
  const doc = await client.db(getMongoDbName()).collection(WORKSPACES_COLLECTION).findOne({});
  assert.ok(doc, 'سند workspace باید در MongoDB باشد');
  const payload = (doc as unknown as { payload: Record<string, unknown[]> }).payload;
  assert.equal(payload.erpMeetings!.length, 1);
  assert.equal(payload.vaultCredentials!.length, 1);
  const stored = payload.vaultCredentials![0] as { secretCiphertext: string };
  assert.ok(stored.secretCiphertext.startsWith('enc:v1:'), 'رمز فقط رمزنگاری‌شده ذخیره می‌شود');
  assert.notEqual(stored.secretCiphertext.includes('pw-123'), true);
  const revocation = payload.attendanceCorrections!.find((c) => (c as { kind?: string }).kind === 'cancellation');
  assert.ok(revocation, 'درخواست ابطال تردد باید ذخیره شود');

  const reread = await repo.read();
  assert.equal(validateWorkspace(reread).ok, true);
  assert.equal(reread.erpMeetings[0]!.title, 'جلسهٔ هفتگی');
});
