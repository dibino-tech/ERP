import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyMemberCredentials,
  extractMemberPasswords,
  MemberCredentialError,
  redactMemberSecrets,
  verifyMemberCredentials,
} from '../lib/member-credentials';
import { isPasswordHash } from '../lib/passwords';
import type { WorkspaceMember } from '../src/types';

const base = (over: Partial<WorkspaceMember> = {}): WorkspaceMember => ({
  id: 'm1',
  name: 'علی',
  username: 'ali',
  active: true,
  title: 'برنامه‌نویس',
  weeklyCapacityHours: null,
  email: 'ali@example.com',
  phone: '',
  roleId: 'role-developer',
  department: '',
  cooperationType: '',
  employmentStatus: 'فعال',
  startDate: '',
  notes: '',
  weeklySchedule: [],
  ...over,
});

test('member credentials: set password hashes and enables login', () => {
  const passwords = extractMemberPasswords({
    members: [{ id: 'm1', password: 'SecretPass1' }, { id: 'm2', password: '' }],
  });
  assert.equal(passwords.get('m1'), 'SecretPass1');
  assert.equal(passwords.has('m2'), false);

  const next = applyMemberCredentials([base()], [], passwords);
  assert.ok(next[0]?.passwordHash && isPasswordHash(next[0].passwordHash));
  assert.equal(next[0]?.password, undefined);

  const user = verifyMemberCredentials(next, 'ali', 'SecretPass1');
  assert.equal(user?.memberId, 'm1');
  assert.equal(user?.role, 'editor');
  assert.equal(verifyMemberCredentials(next, 'ali', 'wrong-pass'), null);
});

test('member credentials: empty password keeps previous hash; email fills username', () => {
  const first = applyMemberCredentials([base({ username: '' })], [], new Map([['m1', 'SecretPass1']]));
  assert.equal(first[0]?.username, 'ali@example.com');
  const kept = applyMemberCredentials([base({ username: 'ali' })], first, new Map());
  assert.equal(kept[0]?.passwordHash, first[0]?.passwordHash);
});

test('member credentials: rejects short password and duplicate usernames', () => {
  assert.throws(
    () => applyMemberCredentials([base()], [], new Map([['m1', 'short']])),
    MemberCredentialError,
  );
  const a = applyMemberCredentials([base()], [], new Map([['m1', 'SecretPass1']]));
  assert.throws(
    () =>
      applyMemberCredentials(
        [base({ id: 'm2', name: 'سارا', username: 'ali', email: 's@x.test' })],
        a,
        new Map([['m2', 'SecretPass2']]),
      ),
    MemberCredentialError,
  );
});

test('member credentials: redact strips secrets', () => {
  const m = base({ passwordHash: 'scrypt:1:1:1:YQ==:YQ==', password: 'SecretPass1' });
  const publicMember = redactMemberSecrets(m);
  assert.equal(publicMember.passwordHash, undefined);
  assert.equal(publicMember.password, undefined);
  assert.equal(publicMember.username, 'ali');
});
