import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTodayPresenceList,
  formatDurationShort,
  type WorkDay,
} from '../src/hr-domain';
import {
  filterProjectActionsForDisplay,
  isActionCompletedToday,
  isActionHiddenByDefault,
  mergeVisibleActionEdits,
  type ProjectAction,
} from '../src/project-domain';

describe('Sidebar today presence (Asia/Tehran)', () => {
  const members = [
    { id: 'm1', name: 'سارا محمدی' },
    { id: 'm2', name: 'علی رضایی' },
    { id: 'm3', name: 'نگار کریمی' },
    { id: 'm4', name: 'امیر نادری' },
  ];

  // 2026-12-24T12:30:00+03:30 => 2026-12-24T09:00:00Z
  const fixedNow = new Date('2026-12-24T09:00:00.000Z');

  const workDays: WorkDay[] = [
    // m1: online with earlier completed session (1h) + active session (1h 30m) = 2h 30m (9000s)
    {
      id: 'wd-1',
      memberId: 'm1',
      date: '2026-12-24',
      status: 'in-progress',
      entries: [
        { id: 'e1', type: 'check-in', at: '2026-12-24T09:00:00', source: 'self', note: '' },
        { id: 'e2', type: 'check-out', at: '2026-12-24T10:00:00', source: 'self', note: '' },
        { id: 'e3', type: 'check-in', at: '2026-12-24T11:00:00', source: 'self', note: '' },
      ],
      eodReport: '',
      eodSubmittedAt: '',
      updatedAt: '2026-12-24T11:00:00',
    },
    // m2: left today (clocked in & out today) = 3h 15m (11700s)
    {
      id: 'wd-2',
      memberId: 'm2',
      date: '2026-12-24',
      status: 'closed',
      entries: [
        { id: 'e4', type: 'check-in', at: '2026-12-24T08:00:00', source: 'self', note: '' },
        { id: 'e5', type: 'check-out', at: '2026-12-24T11:15:00', source: 'self', note: '' },
      ],
      eodReport: 'گزارش پایان روز',
      eodSubmittedAt: '2026-12-24T11:16:00',
      updatedAt: '2026-12-24T11:16:00',
    },
    // m3: online single session (45m = 2700s)
    {
      id: 'wd-3',
      memberId: 'm3',
      date: '2026-12-24',
      status: 'in-progress',
      entries: [
        { id: 'e6', type: 'check-in', at: '2026-12-24T11:45:00', source: 'self', note: '' },
      ],
      eodReport: '',
      eodSubmittedAt: '',
      updatedAt: '2026-12-24T11:45:00',
    },
    // m4: yesterday's session only -> must NOT appear in today's presence
    {
      id: 'wd-4',
      memberId: 'm4',
      date: '2026-12-23',
      status: 'closed',
      entries: [
        { id: 'e7', type: 'check-in', at: '2026-12-23T09:00:00', source: 'self', note: '' },
        { id: 'e8', type: 'check-out', at: '2026-12-23T17:00:00', source: 'self', note: '' },
      ],
      eodReport: '',
      eodSubmittedAt: '',
      updatedAt: '2026-12-23T17:00:00',
    },
    // unknown member -> skipped cleanly
    {
      id: 'wd-5',
      memberId: 'unknown-member',
      date: '2026-12-24',
      status: 'in-progress',
      entries: [
        { id: 'e9', type: 'check-in', at: '2026-12-24T10:00:00', source: 'self', note: '' },
      ],
      eodReport: '',
      eodSubmittedAt: '',
      updatedAt: '2026-12-24T10:00:00',
    },
  ];

  it('returns online members first with live cumulative duration, then offline members from today', () => {
    const res = buildTodayPresenceList(members, workDays, fixedNow);
    assert.equal(res.date, '2026-12-24');
    assert.equal(res.serverNow, '2026-12-24T12:30:00');
    assert.equal(res.items.length, 3);

    // m1 online (9000s) before m3 online (2700s), then m2 offline (11700s)
    assert.deepEqual(
      res.items.map((i) => ({
        memberId: i.memberId,
        status: i.status,
        totalSeconds: i.totalSeconds,
        activeCheckInAt: i.activeCheckInAt,
      })),
      [
        { memberId: 'm1', status: 'online', totalSeconds: 9000, activeCheckInAt: '2026-12-24T11:00:00' },
        { memberId: 'm3', status: 'online', totalSeconds: 2700, activeCheckInAt: '2026-12-24T11:45:00' },
        { memberId: 'm2', status: 'offline', totalSeconds: 11700, activeCheckInAt: null },
      ],
    );
  });

  it('formats short duration in Persian HH:MM', () => {
    assert.equal(formatDurationShort(11700), '۰۳:۱۵');
    assert.equal(formatDurationShort(0), '۰۰:۰۰');
  });
});

describe('Project actions default hide-done rule with today exception (Asia/Tehran)', () => {
  const today = '2026-12-24';
  const makeAction = (overrides: Partial<ProjectAction>): ProjectAction => ({
    id: 'a-1',
    title: 'اقدام نمونه',
    origin: 'جلسه',
    assigneeId: 'm1',
    createdAt: '2026-12-20',
    deadline: '2026-12-28',
    completedAt: '',
    status: 'open',
    description: 'توضیحات اقدام',
    ...overrides,
  });

  const actions: ProjectAction[] = [
    makeAction({ id: 'open-1', title: 'اقدام باز', status: 'open' }),
    makeAction({ id: 'prog-1', title: 'در حال انجام', status: 'in-progress' }),
    makeAction({ id: 'done-today', title: 'انجام‌شده امروز', status: 'done', completedAt: '2026-12-24' }),
    makeAction({ id: 'done-yesterday', title: 'انجام‌شده دیروز', status: 'done', completedAt: '2026-12-23' }),
    makeAction({ id: 'done-no-date', title: 'انجام‌شده بدون تاریخ', status: 'done', completedAt: '' }),
  ];

  it('identifies actions completed today vs hidden by default', () => {
    assert.equal(isActionCompletedToday(actions[2]!, today), true);
    assert.equal(isActionHiddenByDefault(actions[2]!, today), false);

    assert.equal(isActionCompletedToday(actions[3]!, today), false);
    assert.equal(isActionHiddenByDefault(actions[3]!, today), true);

    assert.equal(isActionCompletedToday(actions[4]!, today), false);
    assert.equal(isActionHiddenByDefault(actions[4]!, today), true);

    // Next day: today's done action becomes hidden by default
    assert.equal(isActionCompletedToday(actions[2]!, '2026-12-25'), false);
    assert.equal(isActionHiddenByDefault(actions[2]!, '2026-12-25'), true);
  });

  it('hides older done actions by default while keeping today done actions visible', () => {
    const res = filterProjectActionsForDisplay(actions, {
      statusFilter: [],
      showDone: false,
      todayIso: today,
    });
    assert.equal(res.hiddenDoneCount, 2);
    assert.deepEqual(
      res.visible.map((a) => a.id),
      ['open-1', 'prog-1', 'done-today'],
    );
    assert.deepEqual(
      res.hidden.map((a) => a.id),
      ['done-yesterday', 'done-no-date'],
    );
  });

  it('shows all done actions when showDone is toggled on', () => {
    const res = filterProjectActionsForDisplay(actions, {
      statusFilter: [],
      showDone: true,
      todayIso: today,
    });
    assert.equal(res.hiddenDoneCount, 2);
    assert.equal(res.visible.length, 5);
    assert.equal(res.hidden.length, 0);
  });

  it('preserves hidden older done actions when editing or adding visible actions', () => {
    const { visible } = filterProjectActionsForDisplay(actions, {
      statusFilter: [],
      showDone: false,
      todayIso: today,
    });
    const visibleIds = new Set(visible.map((a) => a.id));

    // Edit open-1 -> mark done, reopen done-today -> open, and add new action
    const editedVisible: ProjectAction[] = [
      { ...visible[0]!, status: 'done', completedAt: '' },
      visible[1]!,
      { ...visible[2]!, status: 'open' },
      makeAction({ id: 'new-1', title: 'اقدام تازه', status: 'open' }),
    ];

    const merged = mergeVisibleActionEdits(actions, visibleIds, editedVisible, today);
    assert.equal(merged.length, 6);
    assert.equal(merged.find((a) => a.id === 'done-yesterday')?.title, 'انجام‌شده دیروز');
    assert.equal(merged.find((a) => a.id === 'done-no-date')?.title, 'انجام‌شده بدون تاریخ');
    assert.equal(merged.find((a) => a.id === 'open-1')?.completedAt, today);
    assert.equal(merged.find((a) => a.id === 'done-today')?.completedAt, '');
    assert.equal(merged.find((a) => a.id === 'new-1')?.title, 'اقدام تازه');
  });
});
