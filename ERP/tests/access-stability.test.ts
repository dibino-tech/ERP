import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeScopedWrite, scopeWorkspace } from '../src/access';
import type { AuthUser } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';

const ali: AuthUser = { username: 'ali', displayName: 'علی', role: 'editor', roleLabel: 'ویرایشگر', memberId: 'm1' };

test('normalization is stable, so an editor saving attendance is never told settings changed', () => {
  const current = normalizeWorkspacePayload({
    members: [{ id: 'm1', name: 'علی', username: 'ali', active: true }],
    settings: { workspaceBadge: 'ERP X', workspaceName: ' دیبینو  ' },
  } as never);
  assert.equal(current.settings.workspaceBadge, normalizeWorkspacePayload(JSON.parse(JSON.stringify(current))).settings.workspaceBadge);

  const scoped = JSON.parse(JSON.stringify(scopeWorkspace(current, ali).workspace));
  scoped.workDays = [
    { id: 'w1', memberId: 'm1', date: '2026-12-09', status: 'in-progress', eodReport: '', eodSubmittedAt: '', updatedAt: '2026-12-09T09:00:00',
      entries: [{ id: 'e1', type: 'check-in', at: '2026-12-09T09:00:00', source: 'self', note: '' }] },
  ];
  const merged = mergeScopedWrite(current, normalizeWorkspacePayload(scoped), ali);
  assert.equal(merged.workDays.length, 1);
});
