import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';
import { getPayslipPublicationsCollection } from '../lib/payslip-publications';

process.env.AUTH_SESSION_SECRET = 'payslip-receipt-test-secret-0123456789ab';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'ad', password: 'ad-pass-1', role: 'admin' },
  { username: 'ali', password: 'ali-pass-1', role: 'editor', memberId: 'm1' },
  { username: 'sara', password: 'sara-pass-1', role: 'editor', memberId: 'm2' },
]);

/* eslint-disable @typescript-eslint/no-require-imports */
const loginRoute = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const wsRoute = require('../app/api/workspace/route') as typeof import('../app/api/workspace/route');
const payslipsRoute = require('../app/api/payslips/route') as typeof import('../app/api/payslips/route');
const receiptRoute = require('../app/api/payslips/receipt/route') as typeof import('../app/api/payslips/receipt/route');
const publishRoute = require('../app/api/payslips/publish/route') as typeof import('../app/api/payslips/publish/route');

const BASE = 'http://portal.test';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

function req(
  url: string,
  init: {
    method?: string;
    body?: BodyInit;
    cookie?: string;
    headers?: Record<string, string>;
  } = {},
) {
  return new NextRequest(new URL(url, BASE), {
    method: init.method ?? 'GET',
    body: init.body,
    headers: {
      ...(init.cookie ? { cookie: init.cookie } : {}),
      ...(init.headers ?? {}),
    },
  });
}

async function signIn(username: string, password: string, ip: string): Promise<string> {
  const res = await loginRoute.POST(
    req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    }),
  );
  assert.equal(res.status, 200);
  return (res.headers.get('set-cookie') || '').split(';')[0] as string;
}

test.before(async () => {
  await setupMongoTestEnv('portal_payslip_receipt');
});

test.after(async () => {
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

test('payslip receipt upload, metadata, access control, and legacy docs without receipts', async () => {
  const adminCookie = await signIn('ad', 'ad-pass-1', '8.8.8.1');
  const current = (await (await wsRoute.GET(req('/api/workspace', { cookie: adminCookie }))).json()) as {
    workspace: { revision: number; [k: string]: unknown };
  };
  const put = await wsRoute.PUT(
    req('/api/workspace', {
      method: 'PUT',
      cookie: adminCookie,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        baseRevision: current.workspace.revision,
        workspace: {
          ...current.workspace,
          members: [
            { id: 'm1', name: 'علی', username: 'ali', active: true, employmentStatus: 'فعال' },
            { id: 'm2', name: 'سارا', username: 'sara', active: true, employmentStatus: 'فعال' },
          ],
        },
      }),
    }),
  );
  assert.equal(put.status, 200);

  const col = await getPayslipPublicationsCollection();
  await col.insertOne({
    workspaceId: 'default',
    memberId: 'm1',
    year: 1405,
    month: 9,
    status: 'published',
    adminNote: 'قدیمی بدون رسید',
    publishedAt: new Date('2026-12-22T09:00:00.000Z'),
    publishedBy: 'مدیر',
    publishedSnapshot: {
      payslip: {
        year: 1405,
        month: 9,
        monthName: 'آذر',
        periodRange: '۱ تا ۳۰ آذر ۱۴۰۵',
        totalToman: 1,
        paidToman: 1,
        remainingToman: 0,
        status: 'paid',
        lastPaidAt: null,
        lastPaidAtJalali: null,
        recordCount: 1,
        groups: { monthly: [], hourly: [], bonus: [], project: [] },
        summary: { monthlyToman: 1, hourlyToman: 0, bonusToman: 0, projectToman: 0 },
      },
      member: {
        id: 'm1',
        name: 'علی',
        title: '',
        department: '',
        cooperationType: 'monthly',
      },
      tarazPerson: {
        id: 'tp1',
        name: 'علی',
        cooperationType: 'monthly',
        bankAccount: null,
      },
    },
    notifiedAt: null,
    updatedAt: new Date(),
    updatedBy: 'مدیر',
  });

  const aliCookie = await signIn('ali', 'ali-pass-1', '8.8.8.2');
  const saraCookie = await signIn('sara', 'sara-pass-1', '8.8.8.3');

  const legacyGet = await payslipsRoute.GET(
    req('/api/payslips?year=1405&month=9', { cookie: aliCookie }),
  );
  assert.equal(legacyGet.status, 200);
  const legacyJson = (await legacyGet.json()) as {
    publication?: { hasReceipt?: boolean; adminNote?: string };
  };
  assert.equal(legacyJson.publication?.hasReceipt, false);
  assert.equal(legacyJson.publication?.adminNote, 'قدیمی بدون رسید');
  assert.equal(JSON.stringify(legacyJson).includes('bytes'), false);

  const missing = await receiptRoute.GET(
    req('/api/payslips/receipt?year=1405&month=9', { cookie: aliCookie }),
  );
  assert.equal(missing.status, 404);

  const form = new FormData();
  form.set('memberId', 'm1');
  form.set('year', '1405');
  form.set('month', '9');
  form.set('file', new File([PNG], 'receipt.png', { type: 'image/png' }));
  const uploaded = await receiptRoute.POST(
    req('/api/payslips/receipt', { method: 'POST', cookie: adminCookie, body: form }),
  );
  assert.equal(uploaded.status, 200);
  const uploadedJson = (await uploaded.json()) as {
    publication?: { hasReceipt?: boolean; receiptFileName?: string; receiptContentType?: string };
  };
  assert.equal(uploadedJson.publication?.hasReceipt, true);
  assert.equal(uploadedJson.publication?.receiptFileName, 'receipt.png');
  assert.equal(uploadedJson.publication?.receiptContentType, 'image/png');

  const withMeta = await payslipsRoute.GET(
    req('/api/payslips?year=1405&month=9', { cookie: aliCookie }),
  );
  const withMetaJson = (await withMeta.json()) as {
    publication?: { hasReceipt?: boolean; receiptFileName?: string };
  };
  assert.equal(withMetaJson.publication?.hasReceipt, true);
  assert.equal(withMetaJson.publication?.receiptFileName, 'receipt.png');
  assert.equal(JSON.stringify(withMetaJson).includes(PNG.toString('base64')), false);

  const ownDownload = await receiptRoute.GET(
    req('/api/payslips/receipt?memberId=m1&year=1405&month=9', { cookie: aliCookie }),
  );
  assert.equal(ownDownload.status, 200);
  assert.equal(ownDownload.headers.get('content-type'), 'image/png');
  const downloaded = Buffer.from(await ownDownload.arrayBuffer());
  assert.equal(downloaded.equals(PNG), true);

  const otherMember = await receiptRoute.GET(
    req('/api/payslips/receipt?memberId=m1&year=1405&month=9', { cookie: saraCookie }),
  );
  assert.equal(otherMember.status, 403);

  const employeeForm = new FormData();
  employeeForm.set('memberId', 'm1');
  employeeForm.set('year', '1405');
  employeeForm.set('month', '9');
  employeeForm.set('file', new File([PNG], 'receipt.png', { type: 'image/png' }));
  const employeeUpload = await receiptRoute.POST(
    req('/api/payslips/receipt', {
      method: 'POST',
      cookie: aliCookie,
      body: employeeForm,
    }),
  );
  assert.equal(employeeUpload.status, 403);

  const unpublished = await publishRoute.POST(
    req('/api/payslips/publish', {
      method: 'POST',
      cookie: adminCookie,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ memberId: 'm1', year: 1405, month: 9, action: 'unpublish' }),
    }),
  );
  assert.equal(unpublished.status, 200);

  const afterUnpublish = await receiptRoute.GET(
    req('/api/payslips/receipt?year=1405&month=9', { cookie: aliCookie }),
  );
  assert.equal(afterUnpublish.status, 404);

  const adminDraftDownload = await receiptRoute.GET(
    req('/api/payslips/receipt?memberId=m1&year=1405&month=9', { cookie: adminCookie }),
  );
  assert.equal(adminDraftDownload.status, 200);

  const badForm = new FormData();
  badForm.set('memberId', 'm1');
  badForm.set('year', '1405');
  badForm.set('month', '9');
  badForm.set('file', new File([Buffer.from('hello')], 'note.txt', { type: 'text/plain' }));
  const badUpload = await receiptRoute.POST(
    req('/api/payslips/receipt', { method: 'POST', cookie: adminCookie, body: badForm }),
  );
  assert.equal(badUpload.status, 400);

  const deleted = await receiptRoute.DELETE(
    req('/api/payslips/receipt?memberId=m1&year=1405&month=9', {
      method: 'DELETE',
      cookie: adminCookie,
    }),
  );
  assert.equal(deleted.status, 200);
  const deletedJson = (await deleted.json()) as { publication?: { hasReceipt?: boolean } };
  assert.equal(deletedJson.publication?.hasReceipt, false);
});
