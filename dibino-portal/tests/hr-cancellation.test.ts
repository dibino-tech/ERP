import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEntityOp, EntityError } from '../src/entity-ops';
import { computeWorkDayDurationSeconds, createDefaultWeeklySchedule, normalizeTimeInput } from '../src/hr-domain';
import type { AuthUser } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { validateWorkspace } from '../src/workspace-schema';

const admin: AuthUser = { username: 'ad', displayName: 'مدیر', role: 'admin', roleLabel: 'مدیر سامانه' };
const ali: AuthUser = { username: 'ali', displayName: 'علی', role: 'editor', roleLabel: 'ویرایشگر', memberId: 'm1' };

function baseWs() {
  return normalizeWorkspacePayload({
    members: [
      { id: 'm1', name: 'علی', username: 'ali', active: true, title: 'برنامه‌نویس', department: 'برنامه‌نویسی', cooperationType: 'فول‌تایم', employmentStatus: 'فعال', weeklySchedule: createDefaultWeeklySchedule() },
    ],
  });
}

function withDay() {
  return applyEntityOp(baseWs(), ali, {
    kind: 'workDays',
    method: 'create',
    data: {
      id: 'wd-1',
      date: '2026-11-27',
      status: 'closed',
      eodReport: 'گزارش پایان روز',
      entries: [
        { id: 'in-1', type: 'check-in', at: '2026-11-27T09:00:00', source: 'self', note: '' },
        { id: 'out-1', type: 'check-out', at: '2026-11-27T12:00:00', source: 'self', note: '' },
        { id: 'in-2', type: 'check-in', at: '2026-11-27T13:00:00', source: 'self', note: '' },
        { id: 'out-2', type: 'check-out', at: '2026-11-27T17:00:00', source: 'self', note: '' },
      ],
    },
  }).next;
}

test('normalizeTimeInput converts Persian/Arabic digits and pads', () => {
  assert.equal(normalizeTimeInput('۰۹:۱۵'), '09:15');
  assert.equal(normalizeTimeInput('٠٩:١٥'), '09:15');
  assert.equal(normalizeTimeInput('۹:۵'), '09:05');
  assert.equal(normalizeTimeInput('13:30'), '13:30');
  assert.equal(normalizeTimeInput('abc'), 'abc');
});

test('correction with Persian-digit times is stored normalized, validates and approves', () => {
  let ws = withDay();
  ws = applyEntityOp(ws, ali, {
    kind: 'attendanceCorrections',
    method: 'create',
    data: { id: 'c1', date: '2026-11-27', workDayId: 'wd-1', entryId: 'in-2', description: 'اصلاح', proposedCheckIn: '۱۳:۳۰' },
  }).next;
  assert.equal(ws.attendanceCorrections[0]!.proposedCheckIn, '13:30');
  assert.equal(validateWorkspace(ws).ok, true);
  ws = applyEntityOp(ws, admin, { kind: 'attendanceCorrections', method: 'update', id: 'c1', data: { status: 'approved' } }).next;
  assert.equal(ws.workDays.find((w) => w.id === 'wd-1')!.entries.find((e) => e.id === 'in-2')!.at, '2026-11-27T13:30:00');
  // مقدار خام فارسی هم در اعتبارسنجی schema رد نمی‌شود
  const raw = JSON.parse(JSON.stringify(ws));
  raw.attendanceCorrections[0].proposedCheckIn = '۱۳:۳۰';
  assert.equal(validateWorkspace(raw).ok, true);
});

test('cancellation: target stays until approval; approval removes only that entry and keeps EOD/history', () => {
  let ws = withDay();
  ws = applyEntityOp(ws, ali, {
    kind: 'attendanceCorrections',
    method: 'create',
    data: { id: 'x1', kind: 'cancellation', date: '2026-11-27', entryId: 'in-2', description: 'به‌اشتباه ثبت شد', proposedCheckIn: '10:00' },
  }).next;
  const req = ws.attendanceCorrections[0]!;
  assert.equal(req.kind, 'cancellation');
  assert.equal(req.proposedCheckIn, '');
  assert.equal(req.targetEntryType, 'check-in');
  assert.equal(ws.workDays[0]!.entries.length, 4); // قبل از تأیید بدون تغییر

  // ابطال بدون رکورد هدف / رکورد ناموجود رد می‌شود
  assert.throws(
    () => applyEntityOp(ws, ali, { kind: 'attendanceCorrections', method: 'create', data: { kind: 'cancellation', date: '2026-11-27', description: 'x' } }),
    (e: unknown) => e instanceof EntityError && e.status === 422,
  );
  assert.throws(
    () => applyEntityOp(ws, ali, { kind: 'attendanceCorrections', method: 'create', data: { kind: 'cancellation', date: '2026-11-27', entryId: 'nope', description: 'x' } }),
    (e: unknown) => e instanceof EntityError && e.status === 422,
  );
  // همکار نمی‌تواند تأیید کند
  assert.throws(
    () => applyEntityOp(ws, ali, { kind: 'attendanceCorrections', method: 'update', id: 'x1', data: { status: 'approved' } }),
    (e: unknown) => e instanceof EntityError && e.status === 403,
  );

  // رد: رکورد بدون تغییر
  const rejected = applyEntityOp(ws, admin, { kind: 'attendanceCorrections', method: 'update', id: 'x1', data: { status: 'rejected', managerNote: 'نه' } }).next;
  assert.equal(rejected.workDays[0]!.entries.length, 4);

  // تأیید: فقط in-2 حذف می‌شود؛ گزارش پایان روز و سابقهٔ درخواست می‌ماند
  const approved = applyEntityOp(ws, admin, { kind: 'attendanceCorrections', method: 'update', id: 'x1', data: { status: 'approved' } }).next;
  const day = approved.workDays[0]!;
  assert.deepEqual(day.entries.map((e) => e.id), ['in-1', 'out-1', 'out-2']);
  assert.equal(day.eodReport, 'گزارش پایان روز');
  assert.equal(day.status, 'closed');
  assert.equal(computeWorkDayDurationSeconds(day), 3 * 3600); // خروجِ بی‌جفت لحاظ نمی‌شود
  const kept = approved.attendanceCorrections[0]!;
  assert.equal(kept.status, 'approved');
  assert.equal(kept.reviewerId.length > 0, true);
  assert.equal(kept.targetEntryAt, '2026-11-27T13:00:00');
  assert.equal(validateWorkspace(approved).ok, true);

  // ابطال یک خروج: ورودِ بی‌جفت ناقص است و روزِ بسته «ناقص» می‌شود
  const c2 = applyEntityOp(ws, ali, { kind: 'attendanceCorrections', method: 'create', data: { id: 'x2', kind: 'cancellation', date: '2026-11-27', entryId: 'out-2', description: 'خروج اشتباه' } }).next;
  const a2 = applyEntityOp(c2, admin, { kind: 'attendanceCorrections', method: 'update', id: 'x2', data: { status: 'approved' } }).next;
  assert.equal(a2.workDays[0]!.status, 'incomplete');
  assert.equal(computeWorkDayDurationSeconds(a2.workDays[0]!), 3 * 3600);
});
