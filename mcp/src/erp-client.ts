import { AuthError, getSessionToken } from './auth.js';
import type { McpConfig } from './config.js';

export class ErpApiError extends Error {
  constructor(readonly status: number, message: string, readonly body: unknown) {
    super(message);
  }
}

export type Erp = {
  get<T = any>(path: string, query?: Record<string, string | undefined>): Promise<T>;
  send<T = any>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T>;
};

export function createErp(config: McpConfig): Erp {
  async function call<T>(method: string, path: string, body?: unknown, query?: Record<string, string | undefined>): Promise<T> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query ?? {})) if (v) qs.set(k, v);
    const url = config.erpBaseUrl + path + (qs.size ? '?' + qs : '');
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await getSessionToken(config, attempt > 0);
      const headers: Record<string, string> = { Accept: 'application/json', Cookie: 'portal_session=' + token };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      let res: Response;
      try {
        res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch (e) {
        throw new Error('Could not reach ERP at ' + url + ': ' + (e instanceof Error ? e.message : String(e)));
      }
      const text = await res.text();
      let parsed: unknown = text;
      try {
        parsed = text ? JSON.parse(text) : undefined;
      } catch {
        /* keep text */
      }
      if (res.status === 401 && attempt === 0) continue; // session expired: re-login once
      if (!res.ok) {
        const msg = parsed && typeof parsed === 'object' && 'error' in parsed ? String((parsed as { error: unknown }).error) : res.statusText;
        throw new ErpApiError(res.status, 'ERP ' + res.status + ': ' + msg, parsed);
      }
      return parsed as T;
    }
    throw new AuthError('ERP rejected the session (401).');
  }
  return {
    get: (path, query) => call('GET', path, undefined, query),
    send: (method, path, body) => call(method, path, body),
  };
}
