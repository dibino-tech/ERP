import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePriority } from '../src/dashboard';

test('round 5: shared priority order (score desc, then overdue actions, then manual order)', () => {
  const rows = [
    { id: 'low', score: 10, overdueActions: 0, order: 0 },
    { id: 'none', score: null, overdueActions: 5, order: 1 },
    { id: 'top', score: 32, overdueActions: 0, order: 18 },
    { id: 'tie-overdue', score: 20, overdueActions: 2, order: 9 },
    { id: 'tie', score: 20, overdueActions: 0, order: 3 },
  ];
  assert.deepEqual([...rows].sort(comparePriority).map((r) => r.id), ['top', 'tie-overdue', 'tie', 'low', 'none']);
});
