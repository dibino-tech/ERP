import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyApprovedCorrectionToWorkDay,
  buildHrTodayOverview,
  calculateWeeklyScheduleHours,
  computeWorkDayDurationSeconds,
  createDefaultHrSettings,
  effectiveWorkDayStatus,
  findLeaveAttendanceOverlaps,
  formatDurationHuman,
  getOpenCheckIn,
  hrGroupOptions,
  isMemberEmploymentActive,
  leaveDurationLabel,
  summarizeWeeklySchedule,
} from '../src/hr-domain';
import type { AttendanceCorrectionRequest, LeaveRequest, WorkDay } from '../src/hr-domain';
import { applyEntityOp } from '../src/entity-ops';
import { createEmptyWorkspace } from '../src/workspace-config';
import type { AuthUser, WorkspaceMember } from '../src/types';

const admin: AuthUser = { username: 'admin', displayName: 'مدیر', role: 'admin', roleLabel: 'مدیر سامانه' };
const editor: AuthUser = {
  username: 'sara',
  displayName: 'سارا',
  role: 'editor',
  roleLabel: 'ویرایشگر',
  memberId: 'm1',
};

function member(partial: Partial<WorkspaceMember> & Pick<WorkspaceMember, 'id' | 'name'>): WorkspaceMember {
  return {
    username: '',
    active: true,
    title: '',
    weeklyCapacityHours: null,
    email: '',
    phone: '',
    accessLevel: '',
    department: '',
    cooperationType: '',
    employmentStatus: 'فعال',
    startDate: '',
    notes: '',
    weeklySchedule: [],
    ...partial,
  };
}

test('hr settings defaults and group options', () => {
  const settings = createDefaultHrSettings();
  assert.ok(settings.employmentStatuses.includes('فعال'));
  assert.ok(settings.employmentStatuses.includes('معلق'));
  assert.ok(settings.employmentStatuses.includes('خاتمه‌یافته'));
  const opts = hrGroupOptions(settings.positions, 'سفارشی');
  assert.ok(opts.some((o) => o.value === 'سفارشی'));
});

test('employment active gate', () => {
  assert.equal(isMemberEmploymentActive(member({ id: '1', name: 'a', active: false })), false);
  assert.equal(isMemberEmploymentActive(member({ id: '1', name: 'a', employmentStatus: 'معلق' })), false);
  assert.equal(isMemberEmploymentActive(member({ id: '1', name: 'a', employmentStatus: 'خاتمه‌یافته' })), false);
  assert.equal(isMemberEmploymentActive(member({ id: '1', name: 'a' })), true);
});

test('weekly schedule helpers', () => {
  const schedule = [
    { dayOfWeek: 0, enabled: true, startTime: '09:00', endTime: '17:00' },
    { dayOfWeek: 1, enabled: true, startTime: '09:00', endTime: '13:00' },
    { dayOfWeek: 2, enabled: false, startTime: '', endTime: '' },
  ];
  assert.equal(calculateWeeklyScheduleHours(schedule), 12);
  assert.match(summarizeWeeklySchedule(schedule), /۲ روز/);
});

test('work day duration and open check-in', () => {
  const wd: WorkDay = {
    id: 'w1',
    memberId: 'm1',
    date: '2026-11-30',
    status: 'open',
    eodReport: '',
    entries: [
      { id: 'e1', type: 'check-in', at: '2026-11-30T09:00:00+03:30' },
      { id: 'e2', type: 'check-out', at: '2026-11-30T12:00:00+03:30' },
      { id: 'e3', type: 'check-in', at: '2026-11-30T13:00:00+03:30' },
    ],
  };
  assert.ok(getOpenCheckIn(wd));
  assert.equal(computeWorkDayDurationSeconds(wd, '2026-11-30T14:00:00+03:30'), 4 * 3600);
  assert.equal(effectiveWorkDayStatus({ ...wd, eodReport: 'done', status: 'closed', entries: wd.entries.slice(0, 2) }, '2026-12-01'), 'closed');
  assert.equal(formatDurationHuman(3660), '۱ ساعت و ۱ دقیقه');
});

test('leave duration and overlaps', () => {
  const leave: LeaveRequest = {
    id: 'l1',
    memberId: 'm1',
    leaveType: 'استحقاقی',
    fromDate: '2026-11-30',
    toDate: '2026-12-01',
    fromTime: '',
    toTime: '',
    status: 'pending',
    memberNote: '',
    managerNote: '',
    reviewerId: '',
    reviewedAt: '',
    createdAt: '',
    updatedAt: '',
  };
  assert.equal(leaveDurationLabel(leave), '۲ روز');
  const overlaps = findLeaveAttendanceOverlaps(leave, [
    {
      id: 'w1',
      memberId: 'm1',
      date: '2026-11-30',
      status: 'open',
      eodReport: '',
      entries: [{ id: 'e1', type: 'check-in', at: '2026-11-30T09:00:00+03:30' }],
    },
  ]);
  assert.deepEqual(overlaps, ['2026-11-30']);
});

test('apply approved correction creates work day', () => {
  const corr: AttendanceCorrectionRequest = {
    id: 'c1',
    memberId: 'm1',
    date: '2026-11-30',
    workDayId: '',
    entryId: '',
    proposedCheckIn: '09:10',
    proposedCheckOut: '17:05',
    description: 'اشتباه ثبت',
    status: 'approved',
    managerNote: '',
    reviewerId: 'admin',
    reviewedAt: '2026-11-30T18:00:00+03:30',
    createdAt: '',
    updatedAt: '',
  };
  let n = 0;
  const wd = applyApprovedCorrectionToWorkDay(undefined, corr, '2026-11-30T18:00:00+03:30', () => `id-${++n}`);
  assert.equal(wd.memberId, 'm1');
  assert.equal(wd.entries.length, 2);
  assert.ok(wd.entries[0]!.at.includes('09:10'));
});

test('today overview counts', () => {
  const overview = buildHrTodayOverview(
    [member({ id: 'm1', name: 'سارا' }), member({ id: 'm2', name: 'رضا', employmentStatus: 'معلق', active: false })],
    [
      {
        id: 'w1',
        memberId: 'm1',
        date: '2026-11-30',
        status: 'open',
        eodReport: '',
        entries: [{ id: 'e1', type: 'check-in', at: '2026-11-30T09:00:00+03:30' }],
      },
    ],
    [],
    [],
    '2026-11-30',
  );
  assert.equal(overview.activeMembersCount, 1);
  assert.equal(overview.checkedInTodayCount, 1);
  assert.equal(overview.currentlyWorkingCount, 1);
});

test('entity-ops closes work day only with eodReport', () => {
  const ws = createEmptyWorkspace();
  ws.members = [member({ id: 'm1', name: 'سارا', username: 'sara' })];
  assert.throws(
    () =>
      applyEntityOp(ws, editor, {
        kind: 'workDays',
        method: 'create',
        data: { memberId: 'm1', date: '2026-11-30', status: 'closed', eodReport: '', entries: [] },
      }),
    (err: Error & { status?: number }) => err.status === 422,
  );
  const ok = applyEntityOp(ws, editor, {
    kind: 'workDays',
    method: 'create',
    data: {
      memberId: 'm1',
      date: '2026-11-30',
      status: 'closed',
      eodReport: 'کارهای امروز',
      entries: [{ id: 'e1', type: 'check-in', at: '2026-11-30T09:00:00+03:30' }],
    },
  });
  assert.equal((ok.entity as WorkDay).status, 'closed');
});

test('entity-ops reject leave requires managerNote', () => {
  const ws = createEmptyWorkspace();
  ws.members = [member({ id: 'm1', name: 'سارا', username: 'sara' })];
  ws.leaveRequests = [
    {
      id: 'l1',
      memberId: 'm1',
      leaveType: 'استحقاقی',
      fromDate: '2026-12-01',
      toDate: '2026-12-01',
      fromTime: '',
      toTime: '',
      status: 'pending',
      memberNote: '',
      managerNote: '',
      reviewerId: '',
      reviewedAt: '',
      createdAt: '2026-11-30T10:00:00+03:30',
      updatedAt: '2026-11-30T10:00:00+03:30',
    },
  ];
  assert.throws(
    () => applyEntityOp(ws, admin, { kind: 'leaveRequests', method: 'update', id: 'l1', data: { status: 'rejected' } }),
    (err: Error & { status?: number }) => err.status === 422,
  );
  const rejected = applyEntityOp(ws, admin, {
    kind: 'leaveRequests',
    method: 'update',
    id: 'l1',
    data: { status: 'rejected', managerNote: 'تداخل با ددلاین' },
  });
  assert.equal((rejected.entity as LeaveRequest).status, 'rejected');
});

test('approving correction applies to workDays atomically', () => {
  const ws = createEmptyWorkspace();
  ws.members = [member({ id: 'm1', name: 'سارا', username: 'sara' })];
  ws.attendanceCorrections = [
    {
      id: 'c1',
      memberId: 'm1',
      date: '2026-11-30',
      workDayId: '',
      entryId: '',
      proposedCheckIn: '08:45',
      proposedCheckOut: '16:30',
      description: 'فراموشی',
      status: 'pending',
      managerNote: '',
      reviewerId: '',
      reviewedAt: '',
      createdAt: '',
      updatedAt: '',
    },
  ];
  const result = applyEntityOp(ws, admin, {
    kind: 'attendanceCorrections',
    method: 'update',
    id: 'c1',
    data: { status: 'approved' },
  });
  assert.equal((result.entity as AttendanceCorrectionRequest).status, 'approved');
  assert.equal(result.next.workDays.length, 1);
  assert.equal(result.next.workDays[0]!.entries.length, 2);
});
