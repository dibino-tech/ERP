import type { AuthUser, WorkspacePayload } from './types';

export interface SessionState {
  authenticated: boolean;
  user?: AuthUser;
  devMode?: boolean;
}

export interface WorkspaceResponse {
  workspace: WorkspacePayload;
  storageMode: 'file' | 'remote-api';
}

export async function fetchSession(): Promise<SessionState> {
  const res = await fetch('/api/auth/me', { cache: 'no-store' });
  const data = (await res.json()) as SessionState;
  if (!res.ok) {
    return { authenticated: false, devMode: Boolean(data.devMode) };
  }
  return data;
}

export async function loginRequest(username: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json()) as { user?: AuthUser; error?: string };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'ورود ناموفق بود.');
  }
  return data.user;
}

export async function logoutRequest(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST' });
}

export async function fetchWorkspace(): Promise<WorkspaceResponse> {
  const res = await fetch('/api/workspace', { cache: 'no-store' });
  if (res.status === 401) {
    throw new Error('UNAUTHORIZED');
  }
  const data = (await res.json()) as WorkspaceResponse & { error?: string };
  if (!res.ok || !data.workspace) {
    throw new Error(data.error || 'بارگذاری فضای کاری ناموفق بود.');
  }
  return data;
}

export async function saveWorkspaceApi(payload: WorkspacePayload): Promise<WorkspaceResponse> {
  const res = await fetch('/api/workspace', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) {
    throw new Error('UNAUTHORIZED');
  }
  const data = (await res.json()) as WorkspaceResponse & { error?: string };
  if (!res.ok || !data.workspace) {
    throw new Error(data.error || 'ذخیره‌سازی در سرور ناموفق بود.');
  }
  return data;
}
