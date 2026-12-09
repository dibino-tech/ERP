import test from 'node:test';
import assert from 'node:assert/strict';
import { identityKeys, mergeScopedWrite, normalizeIdentity, projectAccess, resolveMember, scopeWorkspace, AccessError } from '../src/access';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import type { AuthUser } from '../src/types';

const ws = normalizeWorkspacePayload({
  members: [
    { id: 'm1', name: 'علی رضایی', username: 'ali', active: true },
    { id: 'm2', name: 'سارا', username: '', active: true },
  ],
  projects: [
    { id: 'a', name: 'A', owner: 'm1', actions: [] },
    { id: 'b', name: 'B', owner: 'سارا', technicalManager: 'علي رضايي', actions: [] },
    { id: 'c', name: 'C', owner: 'm2', actions: [{ id: 'x', title: 'x', assigneeId: 'ali', status: 'open' }, { id: 'y', title: 'y', assigneeId: 'm2', status: 'open' }] },
    { id: 'd', name: 'D', owner: 'm2', actions: [] },
  ],
});
const ali: AuthUser = { username: 'ali', displayName: 'Ali', role: 'editor', roleLabel: '' };

test('identity normalisation and member resolution (username fallback, Arabic letters)', () => {
  assert.equal(normalizeIdentity(' علي  رضايي '), 'علی رضایی');
  assert.equal(resolveMember(ali, ws.members)?.id, 'm1');
  assert.equal(resolveMember({ ...ali, username: 'zz', memberId: 'm2' }, ws.members)?.id, 'm2');
});

test('project access levels and scoping', () => {
  const keys = identityKeys(ali, ws.members);
  assert.deepEqual(ws.projects.map((p) => projectAccess(p, keys)), ['full', 'full', 'partial', 'none']);
  const scoped = scopeWorkspace(ws, ali);
  assert.deepEqual(scoped.workspace.projects.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(scoped.workspace.projects[2]?.actions.map((a) => a.id), ['x']);
  const admin = scopeWorkspace(ws, { ...ali, role: 'admin' });
  assert.equal(admin.workspace.projects.length, 4);
  assert.equal(admin.access.scope, 'all');
});

test('mergeScopedWrite keeps hidden data and rejects foreign creations', () => {
  const scoped = scopeWorkspace(ws, ali).workspace;
  const merged = mergeScopedWrite(ws, { ...scoped, projects: [] }, ali);
  assert.equal(merged.projects.length, 4);
  assert.throws(() => mergeScopedWrite(ws, { ...scoped, projects: [...scoped.projects, { ...ws.projects[3]!, id: 'new' }] }, ali), AccessError);
});
