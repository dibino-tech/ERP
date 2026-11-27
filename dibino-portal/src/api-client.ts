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
  if (!res.ok) return { authenticated: false, devMode: Boolean(data.devMode) };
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
  await fetch('/api/auth/logout', { method: 'POST' });
}

export async function fetchWorkspace(): Promise<WorkspaceResponse> {
  const res = await fetch('/api/workspace', { cache: 'no-store' });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  const data = (await readJson(res)) as unknown as WorkspaceResponse & { error?: string };
  if (!res.ok || !data.workspace) {
    throw new Error(data.error || 'بارگذاری فضای کاری ناموفق بود.');
  }
  return data;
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
