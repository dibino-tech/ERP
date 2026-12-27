import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getMongoClient, getMongoDbName } from './mongo-client';
import { decryptSecret, encryptSecret, isVaultConfigured } from './vault-crypto';
import { getRequestUser, SessionStoreError } from './auth';
import { getWorkspaceRepository } from './storage';
import { effectiveUser, hasPermission } from '../src/access';
import type { PermissionKey } from '../src/roles';
import type { AuthUser, WorkspacePayload } from '../src/types';
import type {
  OrderLookup,
  TarazPayrollRecord,
  TarazPerson,
} from '../src/payslip-domain';

const COLLECTION = 'taraz_integrations';
const DEFAULT_WORKSPACE_ID = 'default';

export type PendingTarazOAuth = {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  tarazUrl: string;
  clientId: string;
  createdAt: Date;
};

export type TarazIntegrationDoc = {
  _id: string;
  workspaceId: string;
  tarazUrl: string;
  clientId: string;
  accessTokenEnc: string;
  refreshTokenEnc: string;
  tokenExpiresAt: Date | null;
  connectedUserEmail: string;
  connectedUserName: string;
  connectedAt: Date | null;
  connectedBy: string;
  memberMappings: Record<string, string>;
  loopIntegrationTokenEnc?: string;
  pendingOAuth?: PendingTarazOAuth | null;
  updatedAt?: Date;
};

export class TarazApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function normalizeTarazUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new TarazApiError(400, 'آدرس تراز نامعتبر است (مثال: https://taraz.dibino.tech).');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new TarazApiError(400, 'آدرس تراز باید با http یا https شروع شود.');
  }
  parsed.hash = '';
  parsed.search = '';
  return parsed.toString().replace(/\/+$/, '');
}

export function getPublicOrigin(request: NextRequest): string {
  const configured = process.env.PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (fwdHost) {
    return `${fwdProto || 'https'}://${fwdHost}`;
  }
  const host = request.headers.get('host');
  if (host) {
    const proto = fwdProto || request.nextUrl.protocol.replace(':', '') || 'http';
    return `${proto}://${host}`;
  }
  return request.nextUrl.origin;
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export async function getTarazCollection() {
  const client = await getMongoClient();
  return client.db(getMongoDbName()).collection<TarazIntegrationDoc>(COLLECTION);
}

export async function getTarazIntegration(): Promise<TarazIntegrationDoc | null> {
  const col = await getTarazCollection();
  return col.findOne({ _id: DEFAULT_WORKSPACE_ID });
}

export async function upsertTarazIntegration(
  update: Partial<TarazIntegrationDoc>,
): Promise<TarazIntegrationDoc> {
  const col = await getTarazCollection();
  const now = new Date();
  const setFields: Partial<TarazIntegrationDoc> = {
    ...update,
    workspaceId: DEFAULT_WORKSPACE_ID,
    updatedAt: now,
  };
  const updateOp: {
    $set: Partial<TarazIntegrationDoc>;
    $setOnInsert?: Partial<TarazIntegrationDoc>;
  } = { $set: setFields };
  if (update.memberMappings === undefined) {
    updateOp.$setOnInsert = { memberMappings: {} };
  }
  await col.updateOne({ _id: DEFAULT_WORKSPACE_ID }, updateOp, { upsert: true });
  const doc = await col.findOne({ _id: DEFAULT_WORKSPACE_ID });
  if (!doc) throw new Error('Failed to load taraz_integrations doc');
  return doc;
}

export async function requirePermissionApi(
  request: NextRequest,
  permission: PermissionKey,
  forbiddenMessage = 'نقش شما مجوز دسترسی به این بخش را ندارد.',
): Promise<
  | { ok: true; user: AuthUser; workspace: WorkspacePayload }
  | { ok: false; status: number; message: string }
> {
  let sessionUser: AuthUser | null;
  try {
    sessionUser = await getRequestUser(request);
  } catch (err) {
    if (err instanceof SessionStoreError) {
      return { ok: false, status: 503, message: 'بررسی نشست موقتاً در دسترس نیست.' };
    }
    throw err;
  }
  if (!sessionUser) {
    return { ok: false, status: 401, message: 'لطفاً ابتدا وارد حساب کاربری شوید.' };
  }
  const workspace = await getWorkspaceRepository().read();
  const eff = effectiveUser(sessionUser, workspace.members, workspace.roles);
  if (!hasPermission(eff, permission)) {
    return { ok: false, status: 403, message: forbiddenMessage };
  }
  return { ok: true, user: eff, workspace };
}

export async function requireAdminApi(request: NextRequest): Promise<
  | { ok: true; user: AuthUser; workspace: WorkspacePayload }
  | { ok: false; status: number; message: string }
> {
  return requirePermissionApi(request, 'taraz.manage', 'این بخش فقط با مجوز مدیریت اتصال تراز در دسترس است.');
}

export async function getValidTarazAccessToken(
  doc: TarazIntegrationDoc,
): Promise<{ accessToken: string; tarazUrl: string }> {
  if (!isVaultConfigured()) {
    throw new TarazApiError(503, 'VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده است.');
  }
  if (!doc.accessTokenEnc || !doc.tarazUrl) {
    throw new TarazApiError(400, 'اتصال تراز هنوز برقرار نشده است.');
  }

  const now = Date.now();
  const expiresAt = doc.tokenExpiresAt ? new Date(doc.tokenExpiresAt).getTime() : 0;
  const currentAccess = decryptSecret(doc.accessTokenEnc);

  // If token is valid for at least 60 more seconds, reuse it.
  if (currentAccess && expiresAt > now + 60_000) {
    return { accessToken: currentAccess, tarazUrl: doc.tarazUrl };
  }

  const currentRefresh = doc.refreshTokenEnc ? decryptSecret(doc.refreshTokenEnc) : '';
  if (!currentRefresh) {
    if (currentAccess) return { accessToken: currentAccess, tarazUrl: doc.tarazUrl };
    throw new TarazApiError(401, 'نشست اتصال تراز منقضی شده است؛ لطفاً دوباره متصل شوید.');
  }

  const res = await fetch(`${doc.tarazUrl}/api/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      refresh_token: currentRefresh,
      client_id: doc.clientId,
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new TarazApiError(401, 'تمدید خودکار اتصال تراز ناموفق بود؛ لطفاً دوباره به تراز متصل شوید.');
  }

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new TarazApiError(502, 'پاسخ توکن تراز نامعتبر است.');
  }

  const nextExpires = new Date(Date.now() + (Number(data.expires_in) || 3600) * 1000);
  await upsertTarazIntegration({
    accessTokenEnc: encryptSecret(data.access_token),
    refreshTokenEnc: data.refresh_token ? encryptSecret(data.refresh_token) : doc.refreshTokenEnc,
    tokenExpiresAt: nextExpires,
  });

  return { accessToken: data.access_token, tarazUrl: doc.tarazUrl };
}

async function tarazGetJson<T>(
  tarazUrl: string,
  accessToken: string,
  path: string,
): Promise<T> {
  const res = await fetch(`${tarazUrl}${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
  });
  if (res.status === 401 || res.status === 403) {
    throw new TarazApiError(res.status, 'دسترسی تراز معتبر نیست؛ لطفاً اتصال تراز را بررسی یا تجدید کنید.');
  }
  if (!res.ok) {
    throw new TarazApiError(502, `خطا در ارتباط با تراز (کد ${res.status}).`);
  }
  return (await res.json()) as T;
}

type Paginated<T> = {
  items?: T[];
  data?: T[];
  total?: number;
  page?: number;
  pageSize?: number;
};

function extractItems<T>(payload: Paginated<T> | T[]): T[] {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.items)) return payload.items;
  if (Array.isArray(payload.data)) return payload.data;
  return [];
}

export async function fetchTarazEmployees(
  doc: TarazIntegrationDoc,
): Promise<TarazPerson[]> {
  const { accessToken, tarazUrl } = await getValidTarazAccessToken(doc);
  const all: TarazPerson[] = [];
  for (let page = 1; page <= 10; page++) {
    const res = await tarazGetJson<Paginated<TarazPerson> | TarazPerson[]>(
      tarazUrl,
      accessToken,
      `/api/people?role=employee&page=${page}&pageSize=200`,
    );
    const items = extractItems(res);
    all.push(...items);
    if (items.length < 200) break;
  }
  return all;
}

export async function fetchTarazPayrollRecords(
  doc: TarazIntegrationDoc,
  employeeId: string,
): Promise<TarazPayrollRecord[]> {
  const { accessToken, tarazUrl } = await getValidTarazAccessToken(doc);
  const all: TarazPayrollRecord[] = [];
  for (let page = 1; page <= 10; page++) {
    const res = await tarazGetJson<Paginated<TarazPayrollRecord> | TarazPayrollRecord[]>(
      tarazUrl,
      accessToken,
      `/api/payroll?employeeId=${encodeURIComponent(employeeId)}&page=${page}&pageSize=200`,
    );
    const items = extractItems(res);
    all.push(...items);
    if (items.length < 200) break;
  }
  return all;
}

export async function fetchTarazOrdersLookup(
  doc: TarazIntegrationDoc,
  orderIds: string[],
): Promise<OrderLookup> {
  const uniqueIds = Array.from(new Set(orderIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};
  try {
    const { accessToken, tarazUrl } = await getValidTarazAccessToken(doc);
    const lookup: OrderLookup = {};
    const res = await tarazGetJson<
      Paginated<{ id?: string; _id?: string; orderNumber?: string; code?: string; title?: string; name?: string }>
    >(tarazUrl, accessToken, '/api/orders?page=1&pageSize=200&includeCompleted=true&includeCancelled=true');
    const items = extractItems(res);
    for (const o of items) {
      const id = String(o.id || o._id || '');
      if (id && uniqueIds.includes(id)) {
        lookup[id] = {
          code: o.orderNumber || o.code || '',
          title: o.title || o.name || '',
        };
      }
    }
    return lookup;
  } catch {
    return {};
  }
}

export async function ensureLoopIntegrationToken(
  doc: TarazIntegrationDoc,
): Promise<string> {
  if (!isVaultConfigured()) {
    throw new TarazApiError(503, 'VAULT_ENCRYPTION_KEY روی سرور تنظیم نشده است.');
  }
  if (doc.loopIntegrationTokenEnc) {
    const existing = decryptSecret(doc.loopIntegrationTokenEnc);
    if (existing && existing.length >= 16) return existing;
  }
  const fresh = 'loop_tr_' + crypto.randomBytes(32).toString('base64url');
  await upsertTarazIntegration({
    loopIntegrationTokenEnc: encryptSecret(fresh),
  });
  return fresh;
}

export async function registerLoopCallbackWithTaraz(
  request: NextRequest,
  doc: TarazIntegrationDoc,
  explicitAccessToken?: string,
): Promise<{ ok: boolean }> {
  try {
    const loopIntegrationToken = await ensureLoopIntegrationToken(doc);
    const accessToken =
      explicitAccessToken || (await getValidTarazAccessToken(doc)).accessToken;
    const loopBaseUrl = getPublicOrigin(request);
    const res = await fetch(`${doc.tarazUrl}/api/oauth/loop-callback-config`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ loopBaseUrl, loopIntegrationToken }),
      cache: 'no-store',
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}
