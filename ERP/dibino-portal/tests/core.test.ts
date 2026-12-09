import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  sanitizeHttpUrl,
  sanitizeLabelColor,
  sanitizePlainText,
} from '../src/sanitize';
import {
  formatJalaliHuman,
  gregorianToJalali,
  isoToJalaliString,
  jalaliStringToIso,
  jalaliToGregorian,
} from '../src/jalali';
import {
  calculateProjectPriority,
  calculateProjectProgress,
  getMilestoneWarnings,
  getNextProjectCode,
} from '../src/project-domain';
import { createEmptyWorkspace, normalizeWorkspacePayload } from '../src/workspace-config';
import { createSessionToken, verifySessionToken } from '../lib/auth';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

test('XSS escaping neutralizes scripts, tags, and attribute breakouts', () => {
  const payload = `"><img src=x onerror=alert(1)><script>evil()</script>`;
  const escaped = escapeHtml(payload);
  assert.equal(escaped.includes('<script>'), false);
  assert.equal(escaped.includes('<img'), false);
  assert.equal(escaped.includes('"'), false);
  assert.ok(escaped.includes('&lt;script&gt;'));
});

test('URL sanitizer blocks javascript:, data:, and invalid URLs', () => {
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeHttpUrl('JAVASCRIPT:alert(1)'), '');
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeHttpUrl('not-a-url'), '');
  assert.equal(
    sanitizeHttpUrl('https://drive.google.com/file/d/123'),
    'https://drive.google.com/file/d/123',
  );
});

test('Label color allowlist rejects class injection', () => {
  assert.equal(sanitizeLabelColor('red" onclick="alert(1)'), 'orange');
  assert.equal(sanitizeLabelColor('green'), 'green');
  assert.equal(sanitizePlainText('  hello\u0000world  '), 'helloworld');
});

test('Jalali <-> Gregorian conversion is exact including leap year 1403', () => {
  assert.deepEqual(gregorianToJalali(2025, 3, 20), [1403, 12, 30]);
  assert.deepEqual(jalaliToGregorian(1403, 12, 30), [2025, 3, 20]);
  assert.deepEqual(gregorianToJalali(2026, 11, 26), [1405, 9, 5]);
  assert.deepEqual(jalaliToGregorian(1405, 9, 5), [2026, 11, 26]);
  assert.equal(jalaliStringToIso('۱۴۰۵/۰۹/۰۵'), '2026-11-26');
  assert.equal(jalaliStringToIso('1405/09/05'), '2026-11-26');
  assert.equal(isoToJalaliString('2026-11-26'), '۱۴۰۵/۰۹/۰۵');
  assert.equal(formatJalaliHuman('2026-11-26'), '۵ آذر ۱۴۰۵');
  assert.equal(jalaliStringToIso('1404/12/30'), ''); // ۱۴۰۴ کبیسه نیست
});

test('Domain formulas: priority, progress, milestone warnings, and code generation', () => {
  assert.equal(calculateProjectPriority({ urgency: 5, value: 4, risk: 3, dependency: 2 }), 31);
  assert.equal(calculateProjectPriority({ urgency: 5, value: null, risk: 3, dependency: 2 }), null);
  assert.equal(calculateProjectProgress([]), 0);
  assert.equal(getNextProjectCode(['PRJ-1405-0001', 'PRJ-1405-0004'], 'PRJ', '1405'), 'PRJ-1405-0005');

  const warnings = getMilestoneWarnings(
    {
      id: 'm1',
      title: 'تحویل اول',
      output: '',
      customerDeadline: '2026-11-01',
      developerDeadline: '2026-11-10',
      actualDeliveryDate: '',
      status: 'in-progress',
      note: '',
      order: 0,
      createdAt: '',
      updatedAt: '',
    },
    new Date('2026-11-26T12:00:00Z'),
  );
  assert.equal(warnings.length, 2);
});

test('Empty workspace contains zero hardcoded labels, clients, or projects', () => {
  const ws = createEmptyWorkspace();
  assert.equal(ws.projects.length, 0);
  assert.equal(ws.customers.length, 0);
  assert.equal(ws.labels.length, 0);
  const normalized = normalizeWorkspacePayload({
    labels: [{ name: '<script>x</script>', color: 'invalid-color' }],
  });
  assert.equal(normalized.labels[0]?.color, 'orange');
});

test('Session token verifies valid user and rejects tampered tokens', async () => {
  process.env.AUTH_SESSION_SECRET = 'core-test-secret-0123456789abcdef-0123456789';
  await setupMongoTestEnv('portal_core');
  try {
    const token = createSessionToken({ username: 'admin', displayName: 'مدیر پروژه', role: 'admin', roleLabel: 'مدیر سامانه' });
    const verified = await verifySessionToken(token);
    assert.equal(verified?.username, 'admin');
    assert.equal(verified?.displayName, 'مدیر پروژه');
    assert.equal(await verifySessionToken(`${token}x`), null);
    assert.equal(await verifySessionToken('invalid'), null);
  } finally {
    await teardownMongoTestEnv();
    await stopMongoTestReplSet();
  }
});
