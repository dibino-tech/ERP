import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, getRequestUser } from './auth';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from './http';
import { redactMemberSecrets } from './member-credentials';
import { getWorkspaceRepository } from './storage';
import { effectiveUser, resolveMember } from '../src/access';
import { isMemberEmploymentActive } from '../src/hr-domain';
import { applyEntityOp, EntityError, listEntities } from '../src/entity-ops';
import type { EntityKind, EntityOp } from '../src/entity-ops';
import type { WorkspaceMember, WorkspacePayload } from '../src/types';
import { notifyWorkspaceChange } from './push/service';

const MAX_ENTITY_BYTES = 512 * 1024;
const noStore = { 'Cache-Control': 'no-store' };

/** پارامترهای مسیر پویا در Next 16 به‌صورت Promise می‌آیند. */
export type Ctx<T extends Record<string, string>> = { params: Promise<T> };

export async function entityList(request: NextRequest, kind: EntityKind, projectId?: string): Promise<NextResponse> {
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
    const ws = await repo.read();
    const member = resolveMember(sessionUser, ws.members);
    if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
      return jsonError(403, 'حساب همکاری شما غیرفعال است.');
    }
    const user = effectiveUser(sessionUser, ws.members, ws.roles);
    const filter = projectId ?? request.nextUrl.searchParams.get('projectId') ?? undefined;
    const items = listEntities(ws, user, kind, filter);
    const safe = kind === 'members' ? (items as WorkspaceMember[]).map(redactMemberSecrets) : items;
    return NextResponse.json({ items: safe, revision: ws.revision }, { headers: noStore });
  } catch (error) {
    if (error instanceof EntityError) return jsonError(error.status, error.message);
    console.error(`[${kind}] list failed`, error);
    return jsonError(502, 'بارگذاری داده‌ها ناموفق بود.');
  }
}

export async function entityGet(request: NextRequest, kind: EntityKind, id: string, projectId?: string): Promise<NextResponse> {
  let sessionUser;
  try {
    sessionUser = await getRequestUser(request);
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    throw error;
  }
  if (!sessionUser) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  try {
    const ws = await getWorkspaceRepository().read();
    const member = resolveMember(sessionUser, ws.members);
    if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
      return jsonError(403, 'حساب همکاری شما غیرفعال است.');
    }
    const user = effectiveUser(sessionUser, ws.members, ws.roles);
    const item = (listEntities(ws, user, kind, projectId) as Array<{ id: string }>).find((x) => x.id === id);
    if (!item) return jsonError(404, 'موردی پیدا نشد.');
    const safe = kind === 'members' ? redactMemberSecrets(item as WorkspaceMember) : item;
    return NextResponse.json({ item: safe, revision: ws.revision }, { headers: noStore });
  } catch (error) {
    if (error instanceof EntityError) return jsonError(error.status, error.message);
    console.error(`[${kind}] get failed`, error);
    return jsonError(502, 'بارگذاری داده‌ها ناموفق بود.');
  }
}

/**
 * ساخت/ویرایش/حذف یک موجودیت. تغییر روی آخرین نسخهٔ سند و داخل قفل اعمال می‌شود،
 * پس دو نفر که هم‌زمان دو موجودیت متفاوت را تغییر می‌دهند به 409 نمی‌خورند.
 */
export async function entityWrite(request: NextRequest, op: Omit<EntityOp, 'data'>): Promise<NextResponse> {
  let user;
  try {
    user = await getRequestUser(request);
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    throw error;
  }
  if (!user) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
  // نقش مؤثر (با سطح دسترسی فرم اعضا) داخل قفل روی آخرین نسخه بررسی می‌شود؛ applyEntityOp بیننده را رد می‌کند.

  let data: unknown = undefined;
  if (op.method !== 'delete') {
    try {
      data = await readJsonBody(request, MAX_ENTITY_BYTES);
    } catch (error) {
      if (error instanceof BodyError) return jsonError(error.status, error.message);
      return jsonError(400, 'درخواست نامعتبر است.');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return jsonError(400, 'بدنهٔ درخواست باید یک شیء JSON باشد.');
  }

  try {
    const repo = getWorkspaceRepository();
    let before = null as WorkspacePayload | null;
    const { saved, result } = await repo.update((current) => {
      before = current;
      const member = resolveMember(user, current.members);
      if (user.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
        throw new EntityError(403, 'حساب همکاری شما غیرفعال است.');
      }
      const { next, entity } = applyEntityOp(current, effectiveUser(user, current.members, current.roles), { ...op, data });
      return { next, result: entity };
    });
    if (before) notifyWorkspaceChange(before, saved, user);
    return NextResponse.json(
      { item: result, revision: saved.revision },
      { status: op.method === 'create' ? 201 : 200, headers: { ...noStore, ETag: `"${saved.revision}"` } },
    );
  } catch (error) {
    if (error instanceof EntityError) return jsonError(error.status, error.message, error.issues ? { issues: error.issues } : {});
    console.error(`[${op.kind}] ${op.method} failed`, error);
    return jsonError(502, 'ذخیره‌سازی داده‌ها ناموفق بود.');
  }
}
