import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareProjectOrder,
  ensureProjectOrders,
  nextProjectOrder,
  reorderProjectsInView,
  reorderWorkspaceProjects,
  sortProjectsByOrder,
} from '../src/project-order';
import { sortableMoveIds } from '../src/project-order';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import type { PortalProject } from '../src/types';

const stub = (id: string, order?: number): PortalProject =>
  normalizeWorkspacePayload({
    projects: [{ id, name: id, order }],
  }).projects[0]!;

test('project order: sort, compare, and next slot', () => {
  const sorted = sortProjectsByOrder([
    { id: 'b', order: 2 },
    { id: 'a', order: 0 },
    { id: 'c', order: 1 },
  ]);
  assert.deepEqual(sorted.map((p) => p.id), ['a', 'c', 'b']);
  assert.ok(compareProjectOrder({ id: 'x', order: 1 }, { id: 'y', order: 3 }) < 0);
  assert.equal(nextProjectOrder([{ order: 0 }, { order: 4 }, { order: 2 }]), 5);
});

test('project order: migration keeps array order when all orders are zero', () => {
  const raw = {
    projects: [
      { id: 'first', name: 'اول' },
      { id: 'second', name: 'دوم' },
      { id: 'third', name: 'سوم' },
    ],
  };
  const ws = normalizeWorkspacePayload(raw);
  assert.deepEqual(ws.projects.map((p) => p.order), [0, 1, 2]);
  assert.deepEqual(ws.projects.map((p) => p.id), ['first', 'second', 'third']);
});

test('project order: duplicate orders are renumbered stably', () => {
  const fixed = ensureProjectOrders([
    stub('a', 0),
    stub('b', 0),
    stub('c', 2),
  ]);
  assert.deepEqual(fixed.map((p) => p.order), [0, 1, 2]);
  assert.deepEqual(fixed.map((p) => p.id), ['a', 'b', 'c']);
});

test('sortable drag indices map to moved id list', () => {
  assert.deepEqual(sortableMoveIds(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']);
  assert.deepEqual(sortableMoveIds(['a', 'b', 'c'], 'a', 'c'), ['b', 'c', 'a']);
});

test('project order: reorderWorkspaceProjects updates all rows', () => {
  const base = [stub('a', 0), stub('b', 1), stub('c', 2)];
  const moved = reorderWorkspaceProjects(base, 'c', 'a');
  assert.deepEqual(
    sortProjectsByOrder(moved).map((p) => p.id),
    ['c', 'a', 'b'],
  );
});

test('project order: reorderProjectsInView only reshuffles visible subset', () => {
  const base = [stub('a', 0), stub('b', 1), stub('c', 2), stub('d', 3)];
  const view = ['b', 'c'];
  const moved = reorderProjectsInView(base, view, 'c', 'b');
  assert.deepEqual(
    sortProjectsByOrder(moved).map((p) => p.id),
    ['a', 'c', 'b', 'd'],
  );
});