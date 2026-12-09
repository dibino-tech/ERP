import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, isPasswordHash, verifyPasswordHash } from '../lib/passwords';
import { LoginRateLimiter } from '../lib/rate-limit';
import {
  createSessionToken,
  parseConfiguredUsers,
  resolveRole,
  revokeSessionToken,
  verifyCredentials,
  verifySessionToken,
} from '../lib/auth';
import { getMongoClient, getMongoDbName } from '../lib/mongo-client';
import { REVOKED_SESSIONS_COLLECTION, ensureMongoIndexes } from '../lib/mongo-storage';
import { getWorkspaceRepository, resetWorkspaceRepositoryForTests, WorkspaceConflictError } from '../lib/storage';
import { resetSessionStoreCacheForTests } from '../lib/session-store';
import { createEmptyWorkspace, mergeWorkspaces, needsAttention, normalizeWorkspacePayload, stageToStatus } from '../src/workspace-config';
import { validateWorkspace } from '../src/workspace-schema';
import type { PortalProject, WorkspacePayload } from '../src/types';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

process.env.AUTH_SESSION_SECRET = 'unit-test-secret-0123456789abcdef-0123456789';

test.before(async () => {
  await setupMongoTestEnv('portal_server');
});

test.after(async () => {
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

function project(id: string, name: string, extra: Partial<PortalProject> = {}): PortalProject {
  return normalizeWorkspacePayload({ projects: [{ id, name, stage: 'in-progress', ...extra }] }).projects[0] as PortalProject;
}

test('scrypt password hashes verify and reject wrong passwords', () => {
  const hash = hashPassword('S3cret!pass', { N: 1024, r: 8, p: 1 });
  assert.ok(hash.startsWith('scrypt:1024:'));
  const legacy = hash.replace(/:/g, '$');
  assert.ok(isPasswordHash(legacy));
  assert.ok(verifyPasswordHash('S3cret!pass', legacy));
  assert.equal(verifyPasswordHash('S3cret!pass', hash), true);
  assert.equal(verifyPasswordHash('wrong', hash), false);
  assert.equal(verifyPasswordHash('S3cret!pass', 'plain-text'), false);
});

test('users: hashed + legacy plain passwords, roles enforced from config', () => {
  const hash = hashPassword('hashed-pass', { N: 1024, r: 8, p: 1 });
  process.env.PORTAL_USERS_JSON = JSON.stringify([
    { username: 'boss', passwordHash: hash, displayName: 'مدیر', role: 'admin' },
    { username: 'old', password: 'plain-pass', role: 'مدیر سامانه' },
    { username: 'guest', password: 'guest-pass', role: 'something-else' },
  ]);
  assert.equal(verifyCredentials('boss', 'hashed-pass')?.role, 'admin');
  assert.equal(verifyCredentials('BOSS', 'nope'), null);
  assert.equal(verifyCredentials('old', 'plain-pass')?.role, 'admin');
  assert.equal(verifyCredentials('guest', 'guest-pass')?.role, 'viewer');
  assert.equal(verifyCredentials('nobody', 'x'), null);
  assert.equal(resolveRole('editor', 'x'), 'editor');
  assert.equal(parseConfiguredUsers('[{"username":"no-pass"}]').length, 0);
});

test('no default admin without explicit AUTH_DEV_FALLBACK', () => {
  const saved = process.env.PORTAL_USERS_JSON;
  delete process.env.PORTAL_USERS_JSON;
  delete process.env.AUTH_DEV_FALLBACK;
  assert.throws(() => verifyCredentials('admin', 'ChangeMe@1405'));
  process.env.AUTH_DEV_FALLBACK = '1';
  assert.equal(verifyCredentials('admin', 'ChangeMe@1405')?.role, 'admin');
  delete process.env.AUTH_DEV_FALLBACK;
  process.env.PORTAL_USERS_JSON = saved;
});

test('logout revokes the session server-side in Mongo', async () => {
  const token = createSessionToken({ username: 'boss', displayName: 'مدیر', role: 'admin', roleLabel: 'مدیر سامانه' });
  const parsed = await verifySessionToken(token);
  assert.equal(parsed?.username, 'boss');
  await revokeSessionToken(token);
  assert.equal(await verifySessionToken(token), null);
  const other = createSessionToken({ username: 'boss', displayName: 'مدیر', role: 'admin', roleLabel: 'مدیر سامانه' });
  assert.equal((await verifySessionToken(other))?.username, 'boss');
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());
  const docs = await db.collection(REVOKED_SESSIONS_COLLECTION).countDocuments();
  assert.ok(docs >= 1);
});

test('revoked session stays rejected after in-process cache reset', async () => {
  const token = createSessionToken({ username: 'boss', displayName: 'مدیر', role: 'admin', roleLabel: 'مدیر سامانه' });
  await revokeSessionToken(token);
  resetSessionStoreCacheForTests();
  assert.equal(await verifySessionToken(token), null);
});

test('login rate limiter locks per IP+username and per IP', () => {
  const rl = new LoginRateLimiter({ windowMs: 60000, maxPerUser: 3, maxPerIp: 5 });
  const t = 1_000_000;
  for (let i = 0; i < 3; i += 1) rl.recordFailure('1.1.1.1', 'boss', t);
  assert.ok(rl.retryAfter('1.1.1.1', 'boss', t) > 0);
  assert.equal(rl.retryAfter('1.1.1.1', 'other', t), 0);
  rl.recordFailure('1.1.1.1', 'a', t);
  rl.recordFailure('1.1.1.1', 'b', t);
  assert.ok(rl.retryAfter('1.1.1.1', 'fresh', t) > 0, 'IP-wide lock');
  assert.equal(rl.retryAfter('2.2.2.2', 'boss', t), 0);
  assert.equal(rl.retryAfter('1.1.1.1', 'boss', t + 61000), 0, 'lock expires');
});

test('mongo storage: optimistic concurrency rejects stale writes (no silent overwrite)', async () => {
  const repo = getWorkspaceRepository();
  const start = await repo.read();
  assert.equal(start.revision, 0);
  const a = structuredClone(start);
  a.projects.push(project('pa', 'پروژهٔ A'));
  const savedA = await repo.write(a, 0);
  assert.equal(savedA.revision, 1);
  const b = structuredClone(start);
  b.projects.push(project('pb', 'پروژهٔ B'));
  await assert.rejects(repo.write(b, 0), (e: unknown) => e instanceof WorkspaceConflictError && e.current.revision === 1);
  const after = await repo.read();
  assert.deepEqual(after.projects.map((p) => p.id), ['pa']);
});

test('parallel writes with the same base: exactly one wins', async () => {
  const repo = getWorkspaceRepository();
  const base = await repo.read();
  const results = await Promise.allSettled(
    [1, 2, 3].map((n) => {
      const ws = structuredClone(base);
      ws.projects.push(project(`par-${n}`, `موازی ${n}`));
      return repo.write(ws, base.revision);
    }),
  );
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
});

test('getWorkspaceRepository requires MONGODB_URI', () => {
  const saved = process.env.MONGODB_URI;
  delete process.env.MONGODB_URI;
  resetWorkspaceRepositoryForTests();
  assert.throws(() => getWorkspaceRepository(), /MONGODB_URI is required/);
  process.env.MONGODB_URI = saved;
  resetWorkspaceRepositoryForTests();
});

test('revoked_sessions TTL index exists', async () => {
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());
  await ensureMongoIndexes(db);
  const indexes = await db.collection(REVOKED_SESSIONS_COLLECTION).indexes();
  const ttl = indexes.find((idx) => idx.key && 'expiresAt' in idx.key && idx.expireAfterSeconds === 0);
  assert.ok(ttl);
});

test('three-way merge keeps both users\' new projects and reports real conflicts', () => {
  const base = createEmptyWorkspace();
  base.projects = [project('p1', 'مشترک')];
  base.revision = 3;
  const mine: WorkspacePayload = structuredClone(base);
  mine.projects.push(project('mine', 'مال من'));
  const theirs: WorkspacePayload = structuredClone(base);
  theirs.projects.push(project('theirs', 'مال دیگری'));
  theirs.revision = 4;
  const { merged, conflicts } = mergeWorkspaces(base, mine, theirs);
  assert.deepEqual(merged.projects.map((p) => p.id).sort(), ['mine', 'p1', 'theirs']);
  assert.equal(conflicts.length, 0);
  assert.equal(merged.revision, 4);

  const mine2 = structuredClone(base);
  (mine2.projects[0] as PortalProject).name = 'نام من';
  const theirs2 = structuredClone(base);
  (theirs2.projects[0] as PortalProject).name = 'نام دیگری';
  const r2 = mergeWorkspaces(base, mine2, theirs2);
  assert.deepEqual(r2.conflicts, ['project:p1']);
  assert.equal(r2.merged.projects[0]?.name, 'نام دیگری');

  const mine3 = structuredClone(base);
  mine3.projects = [];
  const r3 = mergeWorkspaces(base, mine3, structuredClone(base));
  assert.equal(r3.merged.projects.length, 0, 'local delete applies when remote untouched');
});

test('schema validation rejects bad nested data and enforces limits', () => {
  const ws = createEmptyWorkspace();
  ws.projects = [project('p1', 'سالم')];
  assert.equal(validateWorkspace(ws).ok, true);
  const bad = structuredClone(ws) as unknown as { projects: Array<Record<string, unknown>> };
  (bad.projects[0] as Record<string, unknown>).milestoneDetails = [{ id: 'm', title: '', status: 'weird' }];
  const res = validateWorkspace(bad);
  assert.equal(res.ok, false);
  if (!res.ok) assert.ok(res.issues.some((i) => i.path.startsWith('projects.0.milestoneDetails.0')));
  const tooMany = structuredClone(ws);
  tooMany.labels = Array.from({ length: 201 }, (_, i) => ({ name: `l${i}`, color: 'red' }));
  assert.equal(validateWorkspace(tooMany).ok, false);
  const js = structuredClone(ws);
  (js.projects[0] as PortalProject).logoUrl = 'javascript:alert(1)';
  assert.equal(validateWorkspace(js).ok, false);
});

test('normalizer repairs malformed nested records instead of crashing the UI', () => {
  const ws = normalizeWorkspacePayload({
    projects: [
      {
        id: 'p',
        name: 'x',
        milestoneDetails: [{ title: 'بدون فیلد' }, 'junk', null, { id: 'm2', title: '' }],
        meetings: [{ id: 'mt', title: 'جلسه', attendees: 'not-an-array' }],
        history: [{ id: 'h', title: 'رویداد', at: 'not-a-date' }],
      },
    ],
  });
  const p = ws.projects[0] as PortalProject;
  assert.equal(p.milestoneDetails.length, 1);
  assert.equal(p.milestoneDetails[0]?.customerDeadline, '');
  assert.deepEqual(p.meetings[0]?.attendees, []);
  assert.equal(p.history[0]?.at, '');
});

test('paused is its own status and does not count as attention', () => {
  assert.equal(stageToStatus('paused'), 'paused');
  const paused = project('p', 'متوقف', { stage: 'paused', finalDeadline: '2020-01-01' });
  assert.equal(needsAttention(paused, '2026-11-27'), false);
  const late = project('q', 'دیرکرد', { finalDeadline: '2026-01-01' });
  assert.equal(needsAttention(late, '2026-11-27'), true);
});

test('memberId is optional, carried in session; legacy workspace without members still loads', async () => {
  process.env.PORTAL_USERS_JSON = JSON.stringify([
    { username: 'kamyar', password: 'k-pass', role: 'admin' },
    { username: 'ali', password: 'a-pass', role: 'editor', memberId: 'm-ali' },
  ]);
  const k = verifyCredentials('kamyar', 'k-pass');
  assert.equal(k?.role, 'admin');
  assert.equal(k?.memberId, undefined);
  const a = verifyCredentials('ali', 'a-pass');
  assert.equal(a?.memberId, 'm-ali');
  assert.equal((await verifySessionToken(createSessionToken(a!)))?.memberId, 'm-ali');
  const legacy = normalizeWorkspacePayload({ projects: [{ id: 'p', name: 'قدیمی', team: 'داخلی' }] });
  assert.deepEqual(legacy.members, []);
  assert.equal(legacy.projects[0]?.team, 'داخلی');
  assert.equal(validateWorkspace({ ...legacy, members: undefined }).ok, true);
});