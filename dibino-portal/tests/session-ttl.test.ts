import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

process.env.AUTH_SESSION_SECRET = 'session-ttl-test-secret-0123456789abcdef-01234567';
process.env.PORTAL_USERS_JSON = JSON.stringify([{ username: 'ad', password: 'ad-pass-1', role: 'admin' }]);
delete process.env.AUTH_SESSION_TTL_DAYS;

/* eslint-disable @typescript-eslint/no-require-imports */
const login = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const auth = require('../lib/auth') as typeof import('../lib/auth');

const NINETY_DAYS = 90 * 24 * 60 * 60; // 7,776,000

test.before(async () => {
  await setupMongoTestEnv('portal_session_ttl');
});

test.after(async () => {
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

function tokenExp(token: string): number {
  const payload = JSON.parse(Buffer.from(token.split('.')[0] as string, 'base64url').toString('utf8')) as { exp: number };
  return payload.exp;
}

async function doLogin(): Promise<string> {
  const res = await login.POST(
    new NextRequest(new URL('http://portal.test/api/auth/login'), {
      method: 'POST',
      body: JSON.stringify({ username: 'ad', password: 'ad-pass-1' }),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '8.8.4.4' },
    }),
  );
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie') || '';
}

test('default session TTL is 90 days (7,776,000 s)', () => {
  assert.equal(NINETY_DAYS, 7_776_000);
  assert.equal(auth.getSessionTtlSeconds(), NINETY_DAYS);
});

test('login cookie is persistent with Max-Age = 90 days, and token exp is ~90 days', async () => {
  const before = Math.floor(Date.now() / 1000);
  const setCookie = await doLogin();
  assert.match(setCookie, /^portal_session=/);
  const maxAge = /max-age=(\d+)/i.exec(setCookie);
  assert.ok(maxAge, 'cookie must have Max-Age (persistent cookie)');
  assert.equal(Number(maxAge![1]), NINETY_DAYS);
  assert.match(setCookie, /httponly/i);
  assert.match(setCookie, /samesite=lax/i);
  assert.match(setCookie, /path=\//i);

  const token = decodeURIComponent(setCookie.split(';')[0]!.split('=')[1]!);
  const exp = tokenExp(token);
  assert.ok(exp - before >= NINETY_DAYS - 5 && exp - before <= NINETY_DAYS + 5, 'token exp delta ' + (exp - before));
  assert.equal((await auth.verifySessionToken(token))?.username, 'ad');
});

test('AUTH_SESSION_TTL_DAYS overrides; invalid values fall back to 90 days', () => {
  process.env.AUTH_SESSION_TTL_DAYS = '30';
  assert.equal(auth.getSessionTtlSeconds(), 30 * 24 * 60 * 60);
  for (const bad of ['abc', '0', '-5', '1000']) {
    process.env.AUTH_SESSION_TTL_DAYS = bad;
    assert.equal(auth.getSessionTtlSeconds(), NINETY_DAYS, bad);
  }
  delete process.env.AUTH_SESSION_TTL_DAYS;
});

test('MCP key exchange tokens keep the short 12h lifetime', () => {
  const before = Math.floor(Date.now() / 1000);
  const token = auth.createSessionToken({ username: 'ad', displayName: 'ad', role: 'admin', roleLabel: 'admin' }, auth.MCP_SESSION_TTL_SECONDS);
  const delta = tokenExp(token) - before;
  assert.ok(delta >= 12 * 3600 - 5 && delta <= 12 * 3600 + 5, 'mcp token delta ' + delta);
});
