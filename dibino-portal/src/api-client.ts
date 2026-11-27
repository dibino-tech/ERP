import type { AccessInfo } from './access';
import type { AuthUser, WorkspacePayload } from './types';

export interface SessionState {
  authenticated: boolean;
  user?: AuthUser;
  devMode?: boolean;
}

export interface WorkspaceResponse {
  workspace: WorkspacePayload;
  storageMode: 'file' | 'remote-api';
  access: AccessInfo;
  user?: AuthUser;
}

/** خطای قابل‌نمایش؛ fields برای نمایش خطا زیر هر فیلد است. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
    readonly code = '',
  ) {
    super(message);
  }
}

export class ConflictError extends Error {
  constructor(readonly current: WorkspacePayload) {
    super('CONFLICT');
  }
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function fetchSession(): Promise<SessionState> {
  const res = await fetch('/api/auth/me', { cache: 'no-store' });
  const data = (await readJson(res)) as unknown as SessionState;
  if (!res.ok || !data.authenticated) return { authenticated: false, devMode: Boolean(data.devMode) };
  return data;
}

export async function loginRequest(username: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await readJson(res);
  if (!res.ok || !data.user) {
    throw new ApiError(
      res.status,
      typeof data.error === 'string' ? data.error : 'ورود ناموفق بود.',
      (data.fields as Record<string, string>) || {},
    );
  }
  return data.user as AuthUser;
}

export async function logoutRequest(): Promise<void> {
  clearPreloadedWorkspace();
  await fetch('/api/auth/logout', { method: 'POST' });
}

async function parseWorkspaceResponse(res: Response): Promise<WorkspaceResponse> {
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  const data = (await readJson(res)) as unknown as WorkspaceResponse & { error?: string };
  if (!res.ok || !data.workspace) {
    throw new Error(data.error || 'بارگذاری فضای کاری ناموفق بود.');
  }
  return data;
}

export async function fetchWorkspace(): Promise<WorkspaceResponse> {
  return parseWorkspaceResponse(await fetch('/api/workspace', { cache: 'no-store' }));
}

/** دریافت دوره‌ای: اگر نسخه تغییر نکرده باشد سرور 304 می‌دهد و null برمی‌گردد (بدون انتقال کل داده). */
export async function fetchWorkspaceIfChanged(revision: number): Promise<WorkspaceResponse | null> {
  const res = await fetch('/api/workspace', { cache: 'no-store', headers: { 'If-None-Match': `"${revision}"` } });
  if (res.status === 304) return null;
  return parseWorkspaceResponse(res);
}

declare global {
  interface Window {
    /** درخواستی که اسکریپت درون‌خطی <head> پیش از بارگذاری JS شروع کرده است (app/layout.tsx). */
    __dibinoWorkspace?: Promise<Response>;
  }
}

let preloaded: Promise<WorkspaceResponse> | null = null;

/** بلافاصله پس از ورود صدا زده می‌شود تا داده موازی با رفتن به داشبورد دریافت شود. */
export function preloadWorkspace(): void {
  preloaded = fetchWorkspace();
  preloaded.catch(() => undefined);
}

/**
 * دادهٔ اولیهٔ فضای کاری با کمترین رفت‌وبرگشت: اول درخواستِ از قبل شروع‌شده (اسکریپت head یا پس از ورود)،
 * وگرنه یک درخواست تازه. هر پیش‌بارگذاری فقط یک بار مصرف می‌شود تا دادهٔ کهنه دوباره استفاده نشود.
 */
export function takeInitialWorkspace(): Promise<WorkspaceResponse> {
  if (preloaded) {
    const p = preloaded;
    preloaded = null;
    return p;
  }
  const early = typeof window !== 'undefined' ? window.__dibinoWorkspace : undefined;
  if (early) {
    window.__dibinoWorkspace = undefined;
    return early.then(parseWorkspaceResponse, () => fetchWorkspace());
  }
  return fetchWorkspace();
}

export function clearPreloadedWorkspace(): void {
  preloaded = null;
  if (typeof window !== 'undefined') window.__dibinoWorkspace = undefined;
}

export async function saveWorkspaceApi(
  payload: WorkspacePayload,
  baseRevision: number,
): Promise<WorkspaceResponse> {
  const res = await fetch('/api/workspace', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace: payload, baseRevision }),
  });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  const data = (await readJson(res)) as unknown as WorkspaceResponse & { error?: string; code?: string };
  if (res.status === 409 && data.workspace) throw new ConflictError(data.workspace);
  if (!res.ok || !data.workspace) {
    throw new ApiError(res.status, data.error || 'ذخیره‌سازی در سرور ناموفق بود.', {}, data.code || '');
  }
  return data;
}
