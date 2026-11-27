import { NextRequest, NextResponse } from 'next/server';
import { canEdit, getRequestUser } from '../../../lib/auth';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../lib/http';
import { getWorkspaceRepository, WorkspaceConflictError } from '../../../lib/storage';
import { normalizeWorkspacePayload } from '../../../src/workspace-config';
import { validateWorkspace } from '../../../src/workspace-schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const maxBytes = (): number => {
  const n = Number(process.env.WORKSPACE_MAX_BYTES);
  return Number.isInteger(n) && n > 0 ? n : 5 * 1024 * 1024;
};

export async function GET(request: NextRequest) {
  const user = getRequestUser(request);
  if (!user) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  try {
    const repo = getWorkspaceRepository();
    const workspace = await repo.read();
    return NextResponse.json(
      { workspace, storageMode: repo.mode, user },
      { headers: { 'Cache-Control': 'no-store', ETag: `"${workspace.revision}"` } },
    );
  } catch (error) {
    console.error('[workspace] read failed', error);
    return jsonError(502, 'بارگذاری داده‌های فضای کاری ناموفق بود.');
  }
}

export async function PUT(request: NextRequest) {
  const user = getRequestUser(request);
  if (!user) return jsonError(401, 'لطفاً ابتدا وارد حساب کاربری شوید.');
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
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
    const repo = getWorkspaceRepository();
    const incoming = normalizeWorkspacePayload(envelope.workspace);
    if (user.role !== 'admin') {
      const current = await repo.read();
      const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
      if (
        !same(current.settings, incoming.settings) ||
        !same(current.labels, incoming.labels) ||
        !same(current.tabColors, incoming.tabColors)
      ) {
        return jsonError(403, 'فقط مدیر سامانه می‌تواند تنظیمات، برچسب‌ها و رنگ تب‌ها را تغییر دهد.');
      }
    }
    const saved = await repo.write(incoming, baseRevision);
    return NextResponse.json(
      { workspace: saved, storageMode: repo.mode },
      { headers: { 'Cache-Control': 'no-store', ETag: `"${saved.revision}"` } },
    );
  } catch (error) {
    if (error instanceof WorkspaceConflictError) {
      return NextResponse.json(
        {
          error: 'هم‌زمان کاربر دیگری داده‌ها را تغییر داده است.',
          code: 'conflict',
          workspace: error.current,
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    console.error('[workspace] write failed', error);
    return jsonError(502, 'ذخیره‌سازی داده‌ها ناموفق بود.');
  }
}
