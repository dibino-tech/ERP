import fs from 'node:fs/promises';
import path from 'node:path';
import type { WorkspacePayload } from '../src/types';
import { createEmptyWorkspace, normalizeWorkspacePayload } from '../src/workspace-config';

export interface WorkspaceRepository {
  readonly mode: 'file' | 'remote-api';
  read(): Promise<WorkspacePayload>;
  write(payload: WorkspacePayload): Promise<WorkspacePayload>;
}

const DATA_FILE = path.join(process.cwd(), 'data', 'workspace.json');

class FileWorkspaceRepository implements WorkspaceRepository {
  readonly mode = 'file' as const;

  async read(): Promise<WorkspacePayload> {
    try {
      const content = await fs.readFile(DATA_FILE, 'utf8');
      return normalizeWorkspacePayload(JSON.parse(content));
    } catch {
      return createEmptyWorkspace();
    }
  }

  async write(payload: WorkspacePayload): Promise<WorkspacePayload> {
    const normalized = normalizeWorkspacePayload({
      ...payload,
      updatedAt: new Date().toISOString(),
    });
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    const tempPath = `${DATA_FILE}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(normalized, null, 2), 'utf8');
    await fs.rename(tempPath, DATA_FILE);
    return normalized;
  }
}

class RemoteApiWorkspaceRepository implements WorkspaceRepository {
  readonly mode = 'remote-api' as const;
  private readonly apiUrl: string;
  private readonly apiToken: string;

  constructor(apiUrl: string, apiToken: string) {
    this.apiUrl = apiUrl.replace(/\/$/, '');
    this.apiToken = apiToken;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiToken) headers.Authorization = `Bearer ${this.apiToken}`;
    return headers;
  }

  async read(): Promise<WorkspacePayload> {
    const res = await fetch(`${this.apiUrl}/workspace`, {
      headers: this.headers(),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Remote API read failed: ${res.status}`);
    return normalizeWorkspacePayload(await res.json());
  }

  async write(payload: WorkspacePayload): Promise<WorkspacePayload> {
    const normalized = normalizeWorkspacePayload({
      ...payload,
      updatedAt: new Date().toISOString(),
    });
    const res = await fetch(`${this.apiUrl}/workspace`, {
      method: 'PUT',
      headers: this.headers(),
      body: JSON.stringify(normalized),
    });
    if (!res.ok) throw new Error(`Remote API write failed: ${res.status}`);
    return normalized;
  }
}

export function getWorkspaceRepository(): WorkspaceRepository {
  const mode = process.env.STORAGE_MODE?.trim();
  const remoteUrl = process.env.WORKSPACE_API_URL?.trim();
  if (mode === 'remote-api' && remoteUrl) {
    return new RemoteApiWorkspaceRepository(remoteUrl, process.env.WORKSPACE_API_TOKEN?.trim() || '');
  }
  return new FileWorkspaceRepository();
}
