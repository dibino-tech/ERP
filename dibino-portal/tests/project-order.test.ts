import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareProjectOrder,
  ensureProjectOrders,
  nextProjectOrder,
  reorderProjectsInView,
  reorderWorkspaceProjects,
  applyProjectOrderList,
  ProjectReorderError,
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

test('project reorder list: full list gets exactly the given order (ids or codes)', () => {
  const ps = [stub('a', 0), stub('b', 1), stub('c', 2), stub('d', 3)].map((p, i) => ({ ...p, code: 'C-' + i }));
  const r = applyProjectOrderList(ps, ['d', 'C-1', 'a', 'c']);
  const sorted = sortProjectsByOrder(r.projects);
  assert.deepEqual(sorted.map((p) => p.id), ['d', 'b', 'a', 'c']);
  assert.deepEqual(sorted.map((p) => p.order), [0, 1, 2, 3]);
  assert.deepEqual([...r.changedIds].sort(), ['a', 'c', 'd']);
});

test('project reorder list: partial list rearranges only listed projects within their slots', () => {
  // ترتیب فعلی: a(فعال) X(بایگانی) b c Y(بایگانی) d
  const ps = [stub('a', 0), stub('X', 1), stub('b', 2), stub('c', 3), stub('Y', 4), stub('d', 5)];
  const r = applyProjectOrderList(ps, ['d', 'c', 'b', 'a']);
  assert.deepEqual(sortProjectsByOrder(r.projects).map((p) => p.id), ['d', 'X', 'c', 'b', 'Y', 'a']);
  // پروژه‌های فهرست‌نشده جایگاهشان عوض نمی‌شود
  const byId = new Map(r.projects.map((p) => [p.id, p.order]));
  assert.equal(byId.get('X'), 1);
  assert.equal(byId.get('Y'), 4);
});

test('project reorder list: unchanged order reports no changes; invalid input rejected', () => {
  const ps = [stub('a', 0), stub('b', 1)];
  assert.deepEqual(applyProjectOrderList(ps, ['a', 'b']).changedIds, []);
  assert.throws(() => applyProjectOrderList(ps, []), (e: unknown) => e instanceof ProjectReorderError && e.status === 400);
  assert.throws(() => applyProjectOrderList(ps, ['a', 'a']), (e: unknown) => e instanceof ProjectReorderError && e.status === 400);
  assert.throws(() => applyProjectOrderList(ps, ['a', 'zzz']), (e: unknown) => e instanceof ProjectReorderError && e.status === 404);
});
