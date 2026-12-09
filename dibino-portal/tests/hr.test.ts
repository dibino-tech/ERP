import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';
import { AccessError, mergeScopedWrite, scopeWorkspace } from '../src/access';
import { applyEntityOp, EntityError } from '../src/entity-ops';
import {
  buildHrTodayOverview,
  buildWeeklyHoursSummary,
  calculateWeeklyScheduleHours,
  computeWorkDayDurationSeconds,
  createDefaultWeeklySchedule,
  effectiveWorkDayStatus,
  findLeaveAttendanceOverlaps,
  isMemberEmploymentActive,
  workDayIntervals,
} from '../src/hr-domain';
import type { AuthUser } from '../src/types';
import { normalizeWorkspacePayload } from '../src/workspace-config';
import { validateWorkspace } from '../src/workspace-schema';

process.env.AUTH_SESSION_SECRET = 'hr-test-secret-0123456789abcdef-0123456789';
process.env.PORTAL_USERS_JSON = JSON.stringify([
  { username: 'ad', password: 'ad-pass-1', role: 'admin' },
  { username: 'ali', password: 'ali-pass-1', role: 'editor', memberId: 'm1' },
  { username: 'suspended', password: 'sus-pass-1', role: 'editor', memberId: 'm-sus' },
  { username: 'terminated', password: 'ter-pass-1', role: 'editor', memberId: 'm-ter' },
]);

/* eslint-disable @typescript-eslint/no-require-imports */
const loginRoute = require('../app/api/auth/login/route') as typeof import('../app/api/auth/login/route');
const wsRoute = require('../app/api/workspace/route') as typeof import('../app/api/workspace/route');

const BASE = 'http://portal.test';
const makeReq = (url: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(new URL(url, BASE), {
    method: init.method ?? 'GET',
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers: {
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(init.cookie ? { cookie: init.cookie } : {}),
      ...(init.headers ?? {}),
    },
  });

const admin: AuthUser = { username: 'ad', displayName: 'مدیر', role: 'admin', roleLabel: 'مدیر سامانه' };
const ali: AuthUser = { username: 'ali', displayName: 'علی', role: 'editor', roleLabel: 'ویرایشگر', memberId: 'm1' };
const sara: AuthUser = { username: 'sara', displayName: 'سارا', role: 'editor', roleLabel: 'ویرایشگر', memberId: 'm2' };

function makeBaseWs() {
  return normalizeWorkspacePayload({
    members: [
      {
        id: 'm1',
        name: 'علی',
        username: 'ali',
        active: true,
        title: 'برنامه‌نویس',
        department: 'برنامه‌نویسی',
        cooperationType: 'فول‌تایم',
        employmentStatus: 'فعال',
        weeklySchedule: createDefaultWeeklySchedule(),
      },
      {
        id: 'm2',
        name: 'سارا',
        username: 'sara',
        active: true,
        title: 'طراح محصول',
        department: 'طراحی محصول',
        cooperationType: 'پارت‌تایم',
        employmentStatus: 'فعال',
      },
    ],
  });
}

test.before(async () => {
  await setupMongoTestEnv('portal_hr');
});

test.after(async () => {
  await teardownMongoTestEnv();
  await stopMongoTestReplSet();
});

test('HR normalization, schedule calculations and employment status check', () => {
  const ws = makeBaseWs();
  assert.equal(validateWorkspace(ws).ok, true);
  assert.equal(calculateWeeklyScheduleHours(ws.members[0]!.weeklySchedule), 50);
  assert.equal(isMemberEmploymentActive(ws.members[0]), true);
  assert.equal(isMemberEmploymentActive({ active: true, employmentStatus: 'معلق' }), false);
  assert.equal(isMemberEmploymentActive({ active: true, employmentStatus: 'خاتمه‌یافته' }), false);
  assert.equal(isMemberEmploymentActive({ active: false, employmentStatus: 'فعال' }), false);
  assert.ok(ws.hrSettings.positions.length >= 4);
  assert.ok(ws.hrSettings.leaveTypes.length >= 4);
});

test('HR suspended/terminated members are blocked from logging in and reading workspace', async () => {
  // Login as admin and save members including suspended & terminated
  const adRes = await loginRoute.POST(
    makeReq('/api/auth/login', { method: 'POST', body: { username: 'ad', password: 'ad-pass-1' }, headers: { 'x-forwarded-for': '2.2.2.1' } }),
  );
  assert.equal(adRes.status, 200);
  const adCookie = (adRes.headers.get('set-cookie') || '').split(';')[0] as string;

  const cur = (await (await wsRoute.GET(makeReq('/api/workspace', { cookie: adCookie }))).json()) as {
    workspace: { revision: number; [k: string]: unknown };
  };
  const putRes = await wsRoute.PUT(
    makeReq('/api/workspace', {
      method: 'PUT',
      cookie: adCookie,
      body: {
        baseRevision: cur.workspace.revision,
        workspace: {
          ...cur.workspace,
          members: [
            { id: 'm1', name: 'علی', username: 'ali', active: true, employmentStatus: 'فعال' },
            { id: 'm-sus', name: 'معلق', username: 'suspended', active: false, employmentStatus: 'معلق' },
            { id: 'm-ter', name: 'خاتمه', username: 'terminated', active: false, employmentStatus: 'خاتمه‌یافته' },
          ],
        },
      },
    }),
  );
  assert.equal(putRes.status, 200);

  // Active member can log in
  const okRes = await loginRoute.POST(
    makeReq('/api/auth/login', { method: 'POST', body: { username: 'ali', password: 'ali-pass-1' }, headers: { 'x-forwarded-for': '2.2.2.2' } }),
  );
  assert.equal(okRes.status, 200);

  // Suspended member gets 403
  const susRes = await loginRoute.POST(
    makeReq('/api/auth/login', { method: 'POST', body: { username: 'suspended', password: 'sus-pass-1' }, headers: { 'x-forwarded-for': '2.2.2.3' } }),
  );
  assert.equal(susRes.status, 403);

  // Terminated member gets 403
  const terRes = await loginRoute.POST(
    makeReq('/api/auth/login', { method: 'POST', body: { username: 'terminated', password: 'ter-pass-1' }, headers: { 'x-forwarded-for': '2.2.2.4' } }),
  );
  assert.equal(terRes.status, 403);
});

test('HR attendance intervals, weekly hours summary, EOD requirement and scoping', () => {
  let ws = makeBaseWs();
  // شنبه 2026-11-28: دو بازه حضور (۹ تا ۱۳ و ۱۴ تا ۱۸ = ۸ ساعت)
  ws = applyEntityOp(ws, ali, {
    kind: 'workDays',
    method: 'create',
    data: {
      id: 'wd-1',
      date: '2026-11-28',
      status: 'in-progress',
      entries: [
        { id: 'e1', type: 'check-in', at: '2026-11-28T09:00:00', source: 'self', note: '' },
        { id: 'e2', type: 'check-out', at: '2026-11-28T13:00:00', source: 'self', note: '' },
        { id: 'e3', type: 'check-in', at: '2026-11-28T14:00:00', source: 'self', note: '' },
        { id: 'e4', type: 'check-out', at: '2026-11-28T18:00:00', source: 'self', note: '' },
      ],
    },
  }).next;

  const wd = ws.workDays[0]!;
  assert.equal(computeWorkDayDurationSeconds(wd), 8 * 3600);
  const intervals = workDayIntervals(wd);
  assert.equal(intervals.length, 2);
  assert.equal(intervals[0]?.startMinute, 9 * 60);
  assert.equal(intervals[1]?.endMinute, 18 * 60);
  assert.equal(effectiveWorkDayStatus(wd, '2026-11-29'), 'incomplete');

  // بستن روز بدون گزارش پایان روز باید رد شود
  assert.throws(
    () => applyEntityOp(ws, ali, { kind: 'workDays', method: 'update', id: 'wd-1', data: { status: 'closed', eodReport: '' } }),
    (e: unknown) => e instanceof EntityError && e.status === 422,
  );

  // بستن روز با گزارش پایان روز موفق است
  ws = applyEntityOp(ws, ali, {
    kind: 'workDays',
    method: 'update',
    id: 'wd-1',
    data: { status: 'closed', eodReport: 'تکمیل پیاده‌سازی ماژول حضور و غیاب و تست‌ها' },
  }).next;
  assert.equal(effectiveWorkDayStatus(ws.workDays[0]!, '2026-11-29'), 'closed');

  // خلاصهٔ ساعات هفتهٔ جاری روی شنبه 2026-11-28: ۸ ساعت کارکرد در برابر ۹ ساعت شیفت → ۶۰ دقیقه کسری
  const weekly = buildWeeklyHoursSummary(ws.members[0]!, ws.workDays, ws.leaveRequests, '2026-11-28', '2026-11-28T18:30:00');
  assert.equal(weekly.totalWorkedMinutes, 480);
  assert.equal(weekly.plannedToDateMinutes, 540);
  assert.equal(weekly.deltaToDateMinutes, -60);

  // سارا نباید تردد علی را ببیند
  assert.equal(scopeWorkspace(ws, sara).workspace.workDays.length, 0);
  assert.equal(scopeWorkspace(ws, ali).workspace.workDays.length, 1);
  assert.equal(scopeWorkspace(ws, admin).workspace.workDays.length, 1);
});

test('HR correction targets exact entryId and manager direct attendance edit works', () => {
  let ws = makeBaseWs();
  ws = applyEntityOp(ws, ali, {
    kind: 'workDays',
    method: 'create',
    data: {
      id: 'wd-multi',
      date: '2026-11-27',
      status: 'in-progress',
      entries: [
        { id: 'in-1', type: 'check-in', at: '2026-11-27T09:00:00', source: 'self', note: '' },
        { id: 'out-1', type: 'check-out', at: '2026-11-27T12:00:00', source: 'self', note: '' },
        { id: 'in-2', type: 'check-in', at: '2026-11-27T14:30:00', source: 'self', note: '' },
        { id: 'out-2', type: 'check-out', at: '2026-11-27T18:00:00', source: 'self', note: '' },
      ],
    },
  }).next;

  // اصلاح دقیق رکورد دوم ورود (in-2 از ۱۴:۳۰ به ۱۳:۳۰)
  ws = applyEntityOp(ws, ali, {
    kind: 'attendanceCorrections',
    method: 'create',
    data: {
      id: 'c1',
      date: '2026-11-27',
      workDayId: 'wd-multi',
      entryId: 'in-2',
      description: 'ورود دوم ساعت ۱۳:۳۰ بود نه ۱۴:۳۰',
      proposedCheckIn: '13:30',
    },
  }).next;

  // همکار نمی‌تواند درخواست خودش را تأیید کند
  assert.throws(
    () => applyEntityOp(ws, ali, { kind: 'attendanceCorrections', method: 'update', id: 'c1', data: { status: 'approved' } }),
    (e: unknown) => e instanceof EntityError && e.status === 403,
  );

  // رد بدون توضیح مدیریت رد می‌شود
  assert.throws(
    () => applyEntityOp(ws, admin, { kind: 'attendanceCorrections', method: 'update', id: 'c1', data: { status: 'rejected', managerNote: '' } }),
    (e: unknown) => e instanceof EntityError && e.status === 422,
  );

  // تأیید توسط مدیر باید دقیقاً in-2 را به ۱۳:۳۰ تغییر دهد و in-1 را دست‌نخورده بگذارد
  ws = applyEntityOp(ws, admin, {
    kind: 'attendanceCorrections',
    method: 'update',
    id: 'c1',
    data: { status: 'approved' },
  }).next;
  const updatedDay = ws.workDays.find((d) => d.id === 'wd-multi');
  assert.ok(updatedDay);
  assert.equal(updatedDay.entries.find((e) => e.id === 'in-1')?.at, '2026-11-27T09:00:00');
  assert.equal(updatedDay.entries.find((e) => e.id === 'in-2')?.at, '2026-11-27T13:30:00');
  assert.equal(updatedDay.entries.find((e) => e.id === 'in-2')?.source, 'approved-correction');

  // اصلاح مستقیم توسط مدیریت (source: 'manager')
  ws = applyEntityOp(ws, admin, {
    kind: 'workDays',
    method: 'update',
    id: 'wd-multi',
    data: {
      status: 'closed',
      eodReport: 'تکمیل مستقیم توسط مدیر',
      entries: [
        ...updatedDay.entries,
      ],
    },
  }).next;
  assert.equal(ws.workDays.find((d) => d.id === 'wd-multi')?.status, 'closed');
});

test('HR leave draft workflow, editing draft, overlap warning, and non-admin hrSettings protection', () => {
  let ws = makeBaseWs();
  ws = applyEntityOp(ws, ali, {
    kind: 'workDays',
    method: 'create',
    data: {
      id: 'wd-ov',
      date: '2026-12-01',
      status: 'in-progress',
      entries: [{ id: 'e-ov', type: 'check-in', at: '2026-12-01T09:00:00', source: 'self', note: '' }],
    },
  }).next;

  // ثبت به‌عنوان پیش‌نویس (draft)
  ws = applyEntityOp(ws, ali, {
    kind: 'leaveRequests',
    method: 'create',
    data: {
      id: 'l1',
      leaveType: 'استحقاقی',
      fromDate: '2026-12-01',
      toDate: '2026-12-01',
      fullDay: true,
      status: 'draft',
      memberNote: 'پیش‌نویس اولیه',
    },
  }).next;
  assert.equal(ws.leaveRequests[0]?.status, 'draft');

  // همکار می‌تواند فیلدهای پیش‌نویس خودش را ویرایش و سپس برای تأیید ارسال کند
  ws = applyEntityOp(ws, ali, {
    kind: 'leaveRequests',
    method: 'update',
    id: 'l1',
    data: {
      toDate: '2026-12-02',
      memberNote: 'کار شخصی نهایی',
      status: 'pending',
    },
  }).next;
  assert.equal(ws.leaveRequests[0]?.status, 'pending');
  assert.equal(ws.leaveRequests[0]?.toDate, '2026-12-02');
  assert.deepEqual(findLeaveAttendanceOverlaps(ws.leaveRequests[0]!, ws.workDays), ['2026-12-01']);

  // تأیید مرخصی توسط مدیر
  ws = applyEntityOp(ws, admin, {
    kind: 'leaveRequests',
    method: 'update',
    id: 'l1',
    data: { status: 'approved' },
  }).next;
  assert.equal(ws.leaveRequests[0]?.status, 'approved');

  // همکار نمی‌تواند مرخصی تأییدشده را لغو کند
  assert.throws(
    () => applyEntityOp(ws, ali, { kind: 'leaveRequests', method: 'update', id: 'l1', data: { status: 'cancelled' } }),
    (e: unknown) => e instanceof EntityError && e.status === 403,
  );

  // همکار نمی‌تواند تنظیمات HR را تغییر دهد
  const scopedAli = scopeWorkspace(ws, ali).workspace;
  const tampered = structuredClone(scopedAli);
  tampered.hrSettings.positions.push({ id: 'x', label: 'تست', order: 99, active: true, isDefault: false });
  assert.throws(() => mergeScopedWrite(ws, tampered, ali), AccessError);

  const overview = buildHrTodayOverview(ws.members, ws.workDays, ws.leaveRequests, ws.attendanceCorrections, '2026-12-01');
  assert.equal(overview.checkedInTodayCount, 1);
  assert.equal(overview.onLeaveTodayCount, 1);
});
