import { NextRequest, NextResponse } from 'next/server';
import { SessionStoreError, canEdit, getRequestUser } from '../../../lib/auth';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../lib/http';
import {
  applyMemberCredentials,
  extractMemberPasswords,
  MemberCredentialError,
} from '../../../lib/member-credentials';
import { notifyWorkspaceChange } from '../../../lib/push/service';
import { getWorkspaceRepository, WorkspaceConflictError } from '../../../lib/storage';
import { AccessError, effectiveUser, hasPermission, isAdmin, mergeScopedWrite, preserveVaultSecrets, resolveMember, scopeWorkspace } from '../../../src/access';
import { isMemberEmploymentActive } from '../../../src/hr-domain';
import { normalizeWorkspacePayload } from '../../../src/workspace-config';
import { validateWorkspace } from '../../../src/workspace-schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const maxBytes = (): number => {
  const n = Number(process.env.WORKSPACE_MAX_BYTES);
  return Number.isInteger(n) && n > 0 ? n : 5 * 1024 * 1024;
};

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
    const current = await repo.read();
    const member = resolveMember(sessionUser, current.members);
    if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
      return jsonError(403, `حساب همکاری شما در وضعیت «${member.employmentStatus || 'غیرفعال'}» است.`);
    }
    const user = effectiveUser(sessionUser, current.members, current.roles);
    const etag = `"${current.revision}"`;
    // دریافت دوره‌ای: اگر نسخه همان است، بدن پاسخ فرستاده نمی‌شود.
    if (request.headers.get('if-none-match') === etag) {
      return new NextResponse(null, { status: 304, headers: { 'Cache-Control': 'no-store', ETag: etag } });
    }
    const scoped = scopeWorkspace(current, user);
    return NextResponse.json(
      { workspace: scoped.workspace, access: scoped.access, storageMode: repo.mode, user },
      { headers: { 'Cache-Control': 'no-store', ETag: `"${scoped.workspace.revision}"` } },
    );
  } catch (error) {
    console.error('[workspace] read failed', error);
    return jsonError(502, 'بارگذاری داده‌های فضای کاری ناموفق بود.');
  }
}

export async function PUT(request: NextRequest) {
  let sessionUser;
  try {
    sessionUser = await getRequestUser(request);
  } catch (error) {
    if (error instanceof SessionStoreError) return jsonError(503, 'بررسی نشست موقتاً در دسترس نیست.');
    throw error;
  }
  if (!sessionUser) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
  const repo = getWorkspaceRepository();
  // نقش مؤثر از سطح دسترسی تعیین‌شده در فرم اعضا (روی نسخهٔ ذخیره‌شده، نه ورودی کاربر).
  let user = sessionUser;
  try {
    const snapshot = await repo.read();
    const member = resolveMember(sessionUser, snapshot.members);
    if (sessionUser.role !== 'admin' && member && !isMemberEmploymentActive(member)) {
      return jsonError(403, `حساب همکاری شما در وضعیت «${member.employmentStatus || 'غیرفعال'}» است.`);
    }
    user = effectiveUser(sessionUser, snapshot.members, snapshot.roles);
  } catch (error) {
    console.error('[workspace] read failed', error);
    return jsonError(502, 'بارگذاری داده‌های فضای کاری ناموفق بود.');
  }
  if (!canEdit(user)) return jsonError(403, 'حساب شما فقط اجازهٔ مشاهده دارد.');

  let body: unknown;
  try {
    body = await readJsonBody(request, maxBytes());
  } catch (error) {
    if (error instanceof BodyError) return jsonError(error.status, error.message);
    return jsonError(400, 'درخواست نامعتبر است.');
  }

  const envelope = (body ?? {}) as { workspace?: unknown; baseRevision?: unknown };
  const baseRevision = Number(envelope.baseRevision);
  if (!envelope.workspace || !Number.isInteger(baseRevision) || baseRevision < 0) {
    return jsonError(400, 'نسخهٔ پایهٔ داده (baseRevision) ارسال نشده است.');
  }
  const validation = validateWorkspace(envelope.workspace);
  if (!validation.ok) {
    return jsonError(422, 'داده‌های ارسالی معتبر نیستند.', { issues: validation.issues });
  }

  try {
    const passwords = extractMemberPasswords(envelope.workspace);
    const incoming = normalizeWorkspacePayload(envelope.workspace);
    const current = await repo.read();
    if (current.revision !== baseRevision) throw new WorkspaceConflictError(current);

    const canManageMembers = hasPermission(user, 'members.manage');
    if (passwords.size > 0 && !canManageMembers) {
      throw new AccessError('نقش شما مجوز تعیین رمز ورود اعضا را ندارد.');
    }
    const mergedIncoming = canManageMembers
      ? { ...incoming, members: applyMemberCredentials(incoming.members, current.members, passwords) }
      : incoming;
    const toWrite = mergeScopedWrite(current, mergedIncoming, user);
    const saved = await repo.write(toWrite, baseRevision);
    notifyWorkspaceChange(current, saved, user);
    const scoped = scopeWorkspace(saved, user);
    return NextResponse.json(
      { workspace: scoped.workspace, access: scoped.access, storageMode: repo.mode },
      { headers: { 'Cache-Control': 'no-store', ETag: `"${saved.revision}"` } },
    );
  } catch (error) {
    if (error instanceof MemberCredentialError) return jsonError(422, error.message);
    if (error instanceof AccessError) return jsonError(403, error.message);
    if (error instanceof WorkspaceConflictError) {
      return NextResponse.json(
        {
          error: 'هم‌زمان کاربر دیگری داده‌ها را تغییر داده است.',
          code: 'conflict',
          workspace: scopeWorkspace(error.current, user).workspace,
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    console.error('[workspace] write failed', error);
    return jsonError(502, 'ذخیره‌سازی داده‌ها ناموفق بود.');
  }
}
