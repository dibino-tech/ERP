import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser } from '../../../lib/auth';
import { jsonError } from '../../../lib/http';
import { getWorkspaceRepository } from '../../../lib/storage';
import { effectiveUser, hasPermission, identityKeys, refersTo, scopeWorkspace } from '../../../src/access';
import { buildDashboard } from '../../../src/dashboard';
import type { DashboardFilters } from '../../../src/dashboard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FILTER_KEYS: Array<keyof DashboardFilters> = ['customerId', 'department', 'stage', 'owner', 'health', 'kind'];

/**
 * داشبورد محاسبه‌شده سمت سرور. کاربر عادی همیشه نمای شخصی دارد
 * (پروژه‌هایی که مالک/مدیر فنی است + اقدام‌هایی که مسئولش است). مدیر با ?view=mine نمای شخصی می‌گیرد.
 */
export async function GET(request: NextRequest) {
  let sessionUser;
  try {
    sessionUser = await getRequestUser(request);
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    throw error;
  }
  if (!sessionUser) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  try {
    const repo = getWorkspaceRepository();
    const raw = await repo.read();
    const user = effectiveUser(sessionUser, raw.members, raw.roles);
    const scoped = scopeWorkspace(raw, user);
    const params = request.nextUrl.searchParams;
    const canViewTeam = hasPermission(user, 'hr.view_team') || hasPermission(user, 'projects.view_all');
    const personal = !canViewTeam || params.get('view') === 'mine';
    const keys = identityKeys(user, raw.members);
    const filters: DashboardFilters = {};
    for (const k of FILTER_KEYS) {
      const v = params.get(k);
      if (v) filters[k] = v.slice(0, 200);
    }
    const dashboard = buildDashboard(scoped.workspace, {
      isMine: personal ? (id) => refersTo(id, keys) : undefined,
      partialProjectIds: scoped.access.partialProjectIds,
      filters,
    });
    return NextResponse.json(
      { dashboard, view: personal ? 'mine' : 'all', access: scoped.access },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[dashboard] read failed', error);
    return jsonError(502, 'بارگذاری داشبورد ناموفق بود.');
  }
}
