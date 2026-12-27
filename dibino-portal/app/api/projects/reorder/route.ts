import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser } from '../../../../lib/auth';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../../lib/http';
import { getWorkspaceRepository } from '../../../../lib/storage';
import { effectiveUser, hasPermission, resolveMember } from '../../../../src/access';
import { EntityError } from '../../../../src/entity-ops';
import { isMemberEmploymentActive } from '../../../../src/hr-domain';
import { ProjectReorderError, applyProjectOrderList, sortProjectsByOrder } from '../../../../src/project-order';
import type { WorkspacePayload } from '../../../../src/types';
import { validateWorkspace } from '../../../../src/workspace-schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 64 * 1024;
const noStore = { 'Cache-Control': 'no-store' };

/**
 * ترتیب دستی پروژه‌ها (همان فیلد `order` که درگ‌اند‌دراپ صفحهٔ پروژه‌ها ذخیره می‌کند).
 * بدنه: { projectIds: string[] } — شناسه یا کد پروژه، به ترتیب دلخواه. فقط مدیر سامانه (مثل درگ در UI).
 */
export async function POST(request: NextRequest) {
  let sessionUser;
  try {
    sessionUser = await getRequestUser(request);
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    throw error;
  }
  if (!sessionUser) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');

  let data: unknown;
  try {
    data = await readJsonBody(request, MAX_BYTES);
  } catch (error) {
    if (error instanceof BodyError) return jsonError(error.status, error.message);
    return jsonError(400, 'درخواست نامعتبر است.');
  }
  const refs = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>).projectIds : undefined;
  if (!Array.isArray(refs) || refs.some((x) => typeof x !== 'string')) {
    return jsonError(400, 'بدنهٔ درخواست باید { projectIds: string[] } باشد.');
  }

  try {
    const repo = getWorkspaceRepository();
    const { saved } = await repo.update((current) => {
      const member = resolveMember(sessionUser, current.members);
      if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
        throw new EntityError(403, 'حساب همکاری شما غیرفعال است.');
      }
      const user = effectiveUser(sessionUser, current.members, current.roles);
      if (!hasPermission(user, 'projects.reorder')) throw new EntityError(403, 'نقش شما مجوز تغییر ترتیب پروژه‌ها را ندارد.');
      const { projects, changedIds } = applyProjectOrderList(current.projects, refs as string[]);
      const next: WorkspacePayload = changedIds.length ? { ...current, projects } : current;
      const validation = validateWorkspace(next);
      if (!validation.ok) throw new EntityError(422, 'داده‌های ارسالی معتبر نیستند.', validation.issues);
      return { next, result: null };
    });
    const items = sortProjectsByOrder(saved.projects).map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      order: p.order,
      recordStatus: p.recordStatus,
    }));
    return NextResponse.json({ items, revision: saved.revision }, { headers: { ...noStore, ETag: `"${saved.revision}"` } });
  } catch (error) {
    if (error instanceof ProjectReorderError) return jsonError(error.status, error.message);
    if (error instanceof EntityError) return jsonError(error.status, error.message, error.issues ? { issues: error.issues } : {});
    console.error('[projects] reorder failed', error);
    return jsonError(502, 'ذخیره‌سازی داده‌ها ناموفق بود.');
  }
}
