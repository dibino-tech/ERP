import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { McpConfig } from './config.js';

/** Per-request Authorization header of the MCP HTTP request. */
export const authContext = new AsyncLocalStorage<{ authorization?: string }>();

const COOKIE_NAME = 'portal_session';
const CACHE_MS = 11 * 60 * 60 * 1000; // ERP session TTL is 12h
const cache = new Map<string, { cookie: string; exp: number }>();

export class AuthError extends Error {}

function safeEq(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

type Identity =
  | { kind: 'password'; username: string; password: string }
  | { kind: 'session'; token: string }
  | { kind: 'mcpkey'; key: string };

function identityFromHeader(config: McpConfig, header: string | undefined): Identity {
  if (!header) {
    throw new AuthError(
      'Missing Authorization header. Use "Authorization: Bearer <MCP key from settings | MCP access key | portal session token>" or "Authorization: Basic base64(username:password)" on the MCP request.',
    );
  }
  const m = /^(Bearer|Basic)\s+(.+)$/i.exec(header.trim());
  if (!m) throw new AuthError('Unsupported Authorization scheme (use Bearer or Basic).');
  const scheme = m[1]!.toLowerCase();
  const value = m[2]!.trim();
  if (scheme === 'basic') {
    const decoded = Buffer.from(value, 'base64').toString('utf8');
    const i = decoded.indexOf(':');
    if (i < 1) throw new AuthError('Malformed Basic credentials.');
    return { kind: 'password', username: decoded.slice(0, i), password: decoded.slice(i + 1) };
  }
  if (value.startsWith('erp_mcp_')) return { kind: 'mcpkey', key: value };
  if (config.accessKey && safeEq(value, config.accessKey)) {
    return { kind: 'password', username: config.serviceUsername!, password: config.servicePassword! };
  }
  return { kind: 'session', token: value };
}

async function login(config: McpConfig, username: string, password: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(config.erpBaseUrl + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ username, password }),
    });
  } catch (e) {
    throw new Error('Could not reach ERP at ' + config.erpBaseUrl + ': ' + (e instanceof Error ? e.message : String(e)));
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new AuthError('ERP login failed (' + res.status + '): ' + (body.error ?? res.statusText));
  }
  for (const c of res.headers.getSetCookie()) {
    const m = new RegExp('^' + COOKIE_NAME + '=([^;]+)').exec(c);
    if (m) return m[1]!;
  }
  throw new AuthError('ERP login did not return a session cookie.');
}

const KEY_CACHE_MS = 60 * 1000; // کلید باطل‌شده حداکثر یک دقیقه بعد رد می‌شود

async function exchangeKey(config: McpConfig, key: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(config.erpBaseUrl + '/api/mcp-keys/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ key }),
    });
  } catch (e) {
    throw new Error('Could not reach ERP at ' + config.erpBaseUrl + ': ' + (e instanceof Error ? e.message : String(e)));
  }
  const body = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !body.token) throw new AuthError('MCP key rejected (' + res.status + '): ' + (body.error ?? res.statusText));
  return body.token;
}

/** Returns the portal_session cookie value for the current MCP request. */
export async function getSessionToken(config: McpConfig, force = false): Promise<string> {
  const id = identityFromHeader(config, authContext.getStore()?.authorization);
  if (id.kind === 'session') return id.token;
  const isKey = id.kind === 'mcpkey';
  const key = isKey
    ? createHash('sha256').update('k\0' + id.key).digest('hex')
    : createHash('sha256').update(id.username + '\0' + id.password).digest('hex');
  const hit = cache.get(key);
  if (!force && hit && hit.exp > Date.now()) return hit.cookie;
  const cookie = isKey ? await exchangeKey(config, id.key) : await login(config, id.username, id.password);
  if (cache.size > 200) cache.clear();
  cache.set(key, { cookie, exp: Date.now() + (isKey ? KEY_CACHE_MS : CACHE_MS) });
  return cookie;
}
