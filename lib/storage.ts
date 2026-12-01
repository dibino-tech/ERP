import fs from 'node:fs/promises';
import path from 'node:path';
import type { WorkspacePayload } from '../src/types';
import { createEmptyWorkspace, normalizeWorkspacePayload } from '../src/workspace-config';
import { getDataDir } from './data-dir';

/** نسخهٔ سرور با نسخه‌ای که کاربر رویش کار می‌کرد یکی نیست. */
export class WorkspaceConflictError extends Error {
  constructor(readonly current: WorkspacePayload) {
    super('WORKSPACE_CONFLICT');
  }
}

export interface WorkspaceRepository {
  readonly mode: 'file' | 'remote-api';
  read(): Promise<WorkspacePayload>;
  /**
   * فقط وقتی می‌نویسد که revision فعلی برابر expectedRevision باشد؛
   * در غیر این صورت WorkspaceConflictError می‌دهد. revision ذخیره‌شده یکی بالا می‌رود.
   */
  write(payload: WorkspacePayload, expectedRevision: number): Promise<WorkspacePayload>;
  /**
   * تغییر اتمیک: آخرین نسخه را می‌خواند، mutator را رویش اجرا می‌کند و با revision همان نسخه می‌نویسد.
   * چون تغییر روی آخرین نسخه اعمال می‌شود، ویرایش هم‌زمان دو موجودیت متفاوت به 409 نمی‌خورد.
   */
  update<R>(mutator: (current: WorkspacePayload) => { next: WorkspacePayload; result: R }): Promise<{ saved: WorkspacePayload; result: R }>;
}

/** قفل درون‌فرایندی تا «خواندن، مقایسه، نوشتن» اتمیک باشد. */
let fileLock: Promise<unknown> = Promise.resolve();
function withFileLock<T>(task: () => Promise<T>): Promise<T> {
  const run = fileLock.then(task, task);
  fileLock = run.catch(() => undefined);
  return run;
}

class FileWorkspaceRepository implements WorkspaceRepository {
  readonly mode = 'file' as const;

  private get file(): string {
    return path.join(getDataDir(), 'workspace.json');
  }

  async read(): Promise<WorkspacePayload> {
    let content: string;
    try {
      content = await fs.readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return createEmptyWorkspace();
      throw error;
    }
    // فایل خراب نباید بی‌صدا با فضای خالی جایگزین شود (از دست رفتن داده).
    return normalizeWorkspacePayload(JSON.parse(content));
  }

  private async persist(payload: WorkspacePayload, currentRevision: number): Promise<WorkspacePayload> {
    const normalized = normalizeWorkspacePayload({
      ...payload,
      revision: currentRevision + 1,
      updatedAt: new Date().toISOString(),
    });
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tempPath = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(normalized, null, 2), 'utf8');
    await fs.rename(tempPath, this.file);
    return normalized;
  }

  write(payload: WorkspacePayload, expectedRevision: number): Promise<WorkspacePayload> {
    return withFileLock(async () => {
      const current = await this.read();
      if (current.revision !== expectedRevision) throw new WorkspaceConflictError(current);
      return this.persist(payload, current.revision);
    });
  }

  update<R>(mutator: (current: WorkspacePayload) => { next: WorkspacePayload; result: R }): Promise<{ saved: WorkspacePayload; result: R }> {
    return withFileLock(async () => {
      const current = await this.read();
      const { next, result } = mutator(current);
      const saved = await this.persist(next, current.revision);
      return { saved, result };
    });
  }
}

/**
 * قرارداد API بیرونی:
 *  GET  {URL}/workspace  -> سند workspace با فیلد revision (عدد صحیح)
 *  PUT  {URL}/workspace  با هدر If-Match: "<revision فعلی>" و بدنهٔ سند جدید (revision = قبلی + ۱)
 *       اگر revision سرور فرق داشت باید 409 یا 412 برگرداند.
 */
class RemoteApiWorkspaceRepository implements WorkspaceRepository {
  readonly mode = 'remote-api' as const;
  private readonly apiUrl: string;
  private readonly apiToken: string;

  constructor(apiUrl: string, apiToken: string) {
    this.apiUrl = apiUrl.replace(/\/$/, '');
    this.apiToken = apiToken;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extra };
    if (this.apiToken) headers.Authorization = `Bearer ${this.apiToken}`;
    return headers;
  }

  async read(): Promise<WorkspacePayload> {
    const res = await fetch(`${this.apiUrl}/workspace`, {
      headers: this.headers(),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Remote API read failed: ${res.status}`);
    return normalizeWorkspacePayload(await res.json());
  }

  async write(payload: WorkspacePayload, expectedRevision: number): Promise<WorkspacePayload> {
    const normalized = normalizeWorkspacePayload({
      ...payload,
      revision: expectedRevision + 1,
      updatedAt: new Date().toISOString(),
    });
    const res = await fetch(`${this.apiUrl}/workspace`, {
      method: 'PUT',
      headers: this.headers({ 'If-Match': `"${expectedRevision}"` }),
      body: JSON.stringify({ ...normalized, expectedRevision }),
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 409 || res.status === 412) throw new WorkspaceConflictError(await this.read());
    if (!res.ok) throw new Error(`Remote API write failed: ${res.status}`);
    return normalized;
  }

  async update<R>(mutator: (current: WorkspacePayload) => { next: WorkspacePayload; result: R }): Promise<{ saved: WorkspacePayload; result: R }> {
    // API بیرونی قفل ندارد؛ روی آخرین نسخه دوباره تلاش می‌کنیم.
    for (let attempt = 0; ; attempt += 1) {
      const current = await this.read();
      const { next, result } = mutator(current);
      try {
        return { saved: await this.write(next, current.revision), result };
      } catch (error) {
        if (!(error instanceof WorkspaceConflictError) || attempt >= 4) throw error;
      }
    }
  }
}

export function getWorkspaceRepository(): WorkspaceRepository {
  const mode = process.env.STORAGE_MODE?.trim();
  const remoteUrl = process.env.WORKSPACE_API_URL?.trim();
  if (mode === 'remote-api') {
    if (!remoteUrl) throw new Error('STORAGE_MODE=remote-api requires WORKSPACE_API_URL.');
    return new RemoteApiWorkspaceRepository(remoteUrl, process.env.WORKSPACE_API_TOKEN?.trim() || '');
  }
  return new FileWorkspaceRepository();
}
