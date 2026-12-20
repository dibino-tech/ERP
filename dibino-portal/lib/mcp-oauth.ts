import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { AuthUser } from '../src/types';
import { getMongoClient, getMongoDbName } from './mongo-client';
import { resolveCurrentOwner } from './mcp-keys';

export const OAUTH_CLIENTS_COLLECTION = 'oauth_clients';
export const OAUTH_CODES_COLLECTION = 'oauth_codes';
export const OAUTH_TOKENS_COLLECTION = 'oauth_tokens';
export const OAUTH_REFRESH_TOKENS_COLLECTION = 'oauth_refresh_tokens';

export const OAUTH_ACCESS_TOKEN_PREFIX = 'erp_oauth_';
export const OAUTH_REFRESH_TOKEN_PREFIX = 'erp_rt_';
export const OAUTH_CODE_PREFIX = 'erp_code_';
export const OAUTH_CLIENT_PREFIX = 'erp_client_';

export const OAUTH_CODE_TTL_SECONDS = 5 * 60; // 5 minutes
export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 12 * 60 * 60; // 12 hours
export const OAUTH_REFRESH_TOKEN_TTL_SECONDS = 60 * 24 * 60 * 60; // 60 days

const ACCESS_TOKEN_FORMAT = /^erp_oauth_([a-f0-9]{16})_([A-Za-z0-9_-]{20,})$/;
const REFRESH_TOKEN_FORMAT = /^erp_rt_([a-f0-9]{16})_([A-Za-z0-9_-]{20,})$/;
const CODE_CHALLENGE_FORMAT = /^[A-Za-z0-9_-]{43,128}$/;

export type TokenEndpointAuthMethod = 'none' | 'client_secret_post' | 'client_secret_basic';

export type OAuthClientDoc = {
  _id: string;
  clientName: string;
  redirectUris: string[];
  grantTypes: string[];
  responseTypes: string[];
  tokenEndpointAuthMethod: TokenEndpointAuthMethod;
  clientSecretHash?: string;
  createdAt: Date;
};

export type OAuthCodeDoc = {
  _id: string; // HMAC-SHA256 of code
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  scope: string;
  resource?: string;
  user: AuthUser;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
};

export type OAuthTokenDoc = {
  _id: string; // UUID
  tokenPrefix: string;
  tokenHash: string;
  clientId: string;
  grantId: string;
  scope: string;
  resource?: string;
  user: AuthUser;
  createdAt: Date;
  expiresAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

export type OAuthRefreshTokenDoc = {
  _id: string; // UUID
  tokenPrefix: string;
  tokenHash: string;
  clientId: string;
  grantId: string;
  scope: string;
  resource?: string;
  user: AuthUser;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
};

export type ResolvedOAuthClient = {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  grantTypes: string[];
  responseTypes: string[];
  tokenEndpointAuthMethod: TokenEndpointAuthMethod;
  clientSecretHash?: string;
};

export const OAUTH_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export const OAUTH_NO_STORE_HEADERS: Record<string, string> = {
  ...OAUTH_CORS_HEADERS,
  'Cache-Control': 'no-store',
  Pragma: 'no-cache',
};

export function isOAuthAccessTokenFormat(token: string): boolean {
  return ACCESS_TOKEN_FORMAT.test(token);
}

export function isOAuthRefreshTokenFormat(token: string): boolean {
  return REFRESH_TOKEN_FORMAT.test(token);
}

export function hashOAuthSecret(secret: string): string {
  const pepper = process.env.AUTH_SESSION_SECRET?.trim() || '';
  return crypto.createHmac('sha256', pepper).update(secret).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function safeEqualUtf8(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** Derive public origin (e.g. https://team.dibino.tech) without requiring extra env vars. */
export function getPublicBaseUrl(request: NextRequest): string {
  const envUrl = process.env.PUBLIC_BASE_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');

  const xfHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = xfHost || request.headers.get('host')?.trim() || request.nextUrl.host || 'team.dibino.tech';
  const xfProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  const proto =
    xfProto === 'http' || xfProto === 'https'
      ? xfProto
      : isLocal
        ? request.nextUrl.protocol.replace(':', '') || 'http'
        : 'https';
  return `${proto}://${host}`.replace(/\/+$/, '');
}

export function buildProtectedResourceMetadata(baseUrl: string) {
  return {
    resource: `${baseUrl}/mcp`,
    authorization_servers: [baseUrl],
    bearer_methods_supported: ['header'],
    scopes_supported: ['mcp'],
  };
}

export function buildAuthorizationServerMetadata(baseUrl: string) {
  return {
    issuer: baseUrl,
    authorization_endpoint: `${baseUrl}/oauth/authorize`,
    token_endpoint: `${baseUrl}/api/oauth/token`,
    registration_endpoint: `${baseUrl}/api/oauth/register`,
    revocation_endpoint: `${baseUrl}/api/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['mcp'],
    client_id_metadata_document_supported: true,
  };
}

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';
}

export function isValidRedirectUri(raw: string): boolean {
  if (!raw || raw.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.hash) return false;
  if (url.protocol === 'https:') return Boolean(url.hostname);
  if (url.protocol === 'http:') return isLoopbackHost(url.hostname);
  return false;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'localhost' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^0\./.test(h) ||
    /^f[cd][0-9a-f]{2}:/i.test(h) ||
    /^fe80:/i.test(h)
  ) {
    return true;
  }
  return false;
}

let indexesReadyForDb: string | null = null;

export function resetOAuthIndexCacheForTests(): void {
  indexesReadyForDb = null;
}

async function getOAuthCollections() {
  const client = await getMongoClient();
  const dbName = getMongoDbName();
  const db = client.db(dbName);
  const clients = db.collection<OAuthClientDoc>(OAUTH_CLIENTS_COLLECTION);
  const codes = db.collection<OAuthCodeDoc>(OAUTH_CODES_COLLECTION);
  const tokens = db.collection<OAuthTokenDoc>(OAUTH_TOKENS_COLLECTION);
  const refreshTokens = db.collection<OAuthRefreshTokenDoc>(OAUTH_REFRESH_TOKENS_COLLECTION);

  if (indexesReadyForDb !== dbName) {
    await Promise.all([
      codes.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      tokens.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      tokens.createIndex({ tokenHash: 1 }, { unique: true }),
      tokens.createIndex({ grantId: 1 }),
      refreshTokens.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      refreshTokens.createIndex({ tokenHash: 1 }, { unique: true }),
      refreshTokens.createIndex({ grantId: 1 }),
    ]);
    indexesReadyForDb = dbName;
  }

  return { clients, codes, tokens, refreshTokens };
}

function ownerSnapshot(user: AuthUser): AuthUser {
  return {
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    roleLabel: user.roleLabel,
    ...(user.memberId ? { memberId: user.memberId } : {}),
  };
}

export type RegisterClientInput = {
  client_name?: unknown;
  redirect_uris?: unknown;
  grant_types?: unknown;
  response_types?: unknown;
  token_endpoint_auth_method?: unknown;
};

export async function registerOAuthClient(input: RegisterClientInput) {
  if (!Array.isArray(input.redirect_uris) || input.redirect_uris.length === 0 || input.redirect_uris.length > 20) {
    throw new OAuthError('invalid_redirect_uri', 'redirect_uris must be a non-empty array of valid URIs.', 400);
  }
  const redirectUris: string[] = [];
  for (const item of input.redirect_uris) {
    if (typeof item !== 'string' || !isValidRedirectUri(item.trim())) {
      throw new OAuthError('invalid_redirect_uri', `Invalid redirect_uri: ${String(item)}`, 400);
    }
    const clean = item.trim();
    if (!redirectUris.includes(clean)) redirectUris.push(clean);
  }

  const rawAuthMethod = typeof input.token_endpoint_auth_method === 'string' ? input.token_endpoint_auth_method.trim() : 'none';
  if (rawAuthMethod !== 'none' && rawAuthMethod !== 'client_secret_post' && rawAuthMethod !== 'client_secret_basic') {
    throw new OAuthError('invalid_client_metadata', 'Unsupported token_endpoint_auth_method.', 400);
  }
  const tokenEndpointAuthMethod: TokenEndpointAuthMethod = rawAuthMethod;

  const allowedGrants = new Set(['authorization_code', 'refresh_token']);
  const grantTypes =
    Array.isArray(input.grant_types) && input.grant_types.length > 0
      ? input.grant_types.filter((g): g is string => typeof g === 'string' && allowedGrants.has(g))
      : ['authorization_code', 'refresh_token'];
  if (!grantTypes.includes('authorization_code')) {
    throw new OAuthError('invalid_client_metadata', 'grant_types must include authorization_code.', 400);
  }

  const responseTypes =
    Array.isArray(input.response_types) && input.response_types.length > 0
      ? input.response_types.filter((r): r is string => r === 'code')
      : ['code'];
  if (!responseTypes.includes('code')) {
    throw new OAuthError('invalid_client_metadata', 'response_types must include code.', 400);
  }

  const fallbackName = (() => {
    try {
      return new URL(redirectUris[0]!).hostname;
    } catch {
      return 'MCP Client';
    }
  })();
  const clientName =
    typeof input.client_name === 'string' && input.client_name.trim()
      ? input.client_name.trim().slice(0, 120)
      : fallbackName;

  const clientId = OAUTH_CLIENT_PREFIX + crypto.randomBytes(16).toString('hex');
  const now = new Date();
  let clientSecret: string | undefined;
  let clientSecretHash: string | undefined;
  if (tokenEndpointAuthMethod !== 'none') {
    clientSecret = 'erp_cs_' + crypto.randomBytes(32).toString('base64url');
    clientSecretHash = hashOAuthSecret(clientSecret);
  }

  const doc: OAuthClientDoc = {
    _id: clientId,
    clientName,
    redirectUris,
    grantTypes,
    responseTypes,
    tokenEndpointAuthMethod,
    ...(clientSecretHash ? { clientSecretHash } : {}),
    createdAt: now,
  };

  const { clients } = await getOAuthCollections();
  await clients.insertOne(doc);

  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(now.getTime() / 1000),
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: grantTypes,
    response_types: responseTypes,
    token_endpoint_auth_method: tokenEndpointAuthMethod,
    ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
  };
}

/** Resolve a registered client from MongoDB, or via Client ID Metadata Document (CIMD) if client_id is an HTTPS URL. */
export async function resolveOAuthClient(clientId: string): Promise<ResolvedOAuthClient | null> {
  const id = clientId.trim();
  if (!id || id.length > 512) return null;

  const { clients } = await getOAuthCollections();
  const doc = await clients.findOne({ _id: id });
  if (doc) {
    return {
      clientId: doc._id,
      clientName: doc.clientName,
      redirectUris: doc.redirectUris,
      grantTypes: doc.grantTypes,
      responseTypes: doc.responseTypes,
      tokenEndpointAuthMethod: doc.tokenEndpointAuthMethod,
      clientSecretHash: doc.clientSecretHash,
    };
  }

  // Optional Client ID Metadata Document (CIMD): HTTPS URL with non-empty path
  if (id.startsWith('https://')) {
    let url: URL;
    try {
      url = new URL(id);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' || !url.pathname || url.pathname === '/' || isPrivateOrLocalHostname(url.hostname)) {
      return null;
    }
    try {
      const res = await fetch(url.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const text = await res.text();
      if (text.length > 32 * 1024) return null;
      const meta = JSON.parse(text) as Record<string, unknown>;
      if (meta.client_id !== id) return null;
      if (!Array.isArray(meta.redirect_uris) || meta.redirect_uris.length === 0) return null;
      const redirectUris = meta.redirect_uris.filter((u): u is string => typeof u === 'string' && isValidRedirectUri(u));
      if (redirectUris.length === 0) return null;
      return {
        clientId: id,
        clientName: typeof meta.client_name === 'string' && meta.client_name.trim() ? meta.client_name.trim().slice(0, 120) : url.hostname,
        redirectUris,
        grantTypes: ['authorization_code', 'refresh_token'],
        responseTypes: ['code'],
        tokenEndpointAuthMethod: 'none',
      };
    } catch {
      return null;
    }
  }

  return null;
}

export class OAuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
  }
}

export type AuthorizeRequestParams = {
  clientId: string;
  redirectUri: string;
  responseType: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  state: string;
  scope: string;
  resource: string;
};

export async function validateAuthorizeRequest(params: AuthorizeRequestParams): Promise<{ client: ResolvedOAuthClient; scope: string }> {
  if (!params.clientId) throw new OAuthError('invalid_request', 'شناسهٔ اپلیکیشن (client_id) ارسال نشده است.');
  const client = await resolveOAuthClient(params.clientId);
  if (!client) throw new OAuthError('invalid_client', 'اپلیکیشن درخواست‌کننده ثبت نشده یا نامعتبر است.');

  if (!params.redirectUri || !client.redirectUris.includes(params.redirectUri)) {
    throw new OAuthError('invalid_redirect_uri', 'نشانی بازگشت (redirect_uri) با اپلیکیشن ثبت‌شده مطابقت ندارد.');
  }
  if (params.responseType !== 'code') {
    throw new OAuthError('unsupported_response_type', 'فقط جریان authorization_code (response_type=code) پشتیبانی می‌شود.');
  }
  if (params.codeChallengeMethod !== 'S256' || !CODE_CHALLENGE_FORMAT.test(params.codeChallenge)) {
    throw new OAuthError('invalid_request', 'پارامتر امنیتی PKCE (code_challenge با روش S256) الزامی است.');
  }
  const scope = params.scope.trim() || 'mcp';
  return { client, scope };
}

export async function createAuthorizationCode(input: {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  resource?: string;
  user: AuthUser;
}): Promise<string> {
  const code = OAUTH_CODE_PREFIX + crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OAUTH_CODE_TTL_SECONDS * 1000);
  const { codes } = await getOAuthCollections();
  await codes.insertOne({
    _id: hashOAuthSecret(code),
    clientId: input.clientId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    codeChallengeMethod: 'S256',
    scope: input.scope,
    ...(input.resource ? { resource: input.resource } : {}),
    user: ownerSnapshot(input.user),
    createdAt: now,
    expiresAt,
    usedAt: null,
  });
  return code;
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!codeVerifier || codeVerifier.length < 43 || codeVerifier.length > 128) return false;
  const computed = crypto.createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');
  return safeEqualUtf8(computed, codeChallenge);
}

function assertClientAuth(client: ResolvedOAuthClient, clientSecret?: string): void {
  if (client.tokenEndpointAuthMethod === 'none') return;
  if (!clientSecret || !client.clientSecretHash) {
    throw new OAuthError('invalid_client', 'Client authentication failed.', 401);
  }
  if (!safeEqualHex(client.clientSecretHash, hashOAuthSecret(clientSecret))) {
    throw new OAuthError('invalid_client', 'Client authentication failed.', 401);
  }
}

async function mintTokenPair(input: {
  clientId: string;
  grantId: string;
  scope: string;
  resource?: string;
  user: AuthUser;
}) {
  const now = new Date();
  const accessLookup = crypto.randomBytes(8).toString('hex');
  const accessToken = OAUTH_ACCESS_TOKEN_PREFIX + accessLookup + '_' + crypto.randomBytes(32).toString('base64url');
  const accessExpiresAt = new Date(now.getTime() + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000);

  const refreshLookup = crypto.randomBytes(8).toString('hex');
  const refreshToken = OAUTH_REFRESH_TOKEN_PREFIX + refreshLookup + '_' + crypto.randomBytes(32).toString('base64url');
  const refreshExpiresAt = new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_SECONDS * 1000);

  const snap = ownerSnapshot(input.user);
  const { tokens, refreshTokens } = await getOAuthCollections();
  await Promise.all([
    tokens.insertOne({
      _id: crypto.randomUUID(),
      tokenPrefix: OAUTH_ACCESS_TOKEN_PREFIX + accessLookup,
      tokenHash: hashOAuthSecret(accessToken),
      clientId: input.clientId,
      grantId: input.grantId,
      scope: input.scope,
      ...(input.resource ? { resource: input.resource } : {}),
      user: snap,
      createdAt: now,
      expiresAt: accessExpiresAt,
      lastUsedAt: null,
      revokedAt: null,
    }),
    refreshTokens.insertOne({
      _id: crypto.randomUUID(),
      tokenPrefix: OAUTH_REFRESH_TOKEN_PREFIX + refreshLookup,
      tokenHash: hashOAuthSecret(refreshToken),
      clientId: input.clientId,
      grantId: input.grantId,
      scope: input.scope,
      ...(input.resource ? { resource: input.resource } : {}),
      user: snap,
      createdAt: now,
      expiresAt: refreshExpiresAt,
      revokedAt: null,
    }),
  ]);

  return {
    access_token: accessToken,
    token_type: 'Bearer' as const,
    expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: input.scope,
  };
}

export async function exchangeAuthorizationCode(input: {
  code: string;
  redirectUri: string;
  codeVerifier: string;
  clientId: string;
  clientSecret?: string;
}) {
  if (!input.code || !input.redirectUri || !input.codeVerifier || !input.clientId) {
    throw new OAuthError('invalid_request', 'Missing required parameters (code, redirect_uri, code_verifier, client_id).');
  }
  const client = await resolveOAuthClient(input.clientId);
  if (!client) throw new OAuthError('invalid_client', 'Unknown client_id.', 401);
  assertClientAuth(client, input.clientSecret);

  const now = new Date();
  const { codes } = await getOAuthCollections();
  // Atomically mark code used so replay is impossible even under concurrent requests.
  const doc = await codes.findOneAndUpdate(
    { _id: hashOAuthSecret(input.code), usedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { returnDocument: 'before' },
  );
  if (!doc) {
    throw new OAuthError('invalid_grant', 'Authorization code is invalid, expired, or already used.');
  }
  if (doc.clientId !== input.clientId || doc.redirectUri !== input.redirectUri) {
    throw new OAuthError('invalid_grant', 'Authorization code does not match client_id or redirect_uri.');
  }
  if (!verifyPkceS256(input.codeVerifier, doc.codeChallenge)) {
    throw new OAuthError('invalid_grant', 'PKCE code_verifier verification failed.');
  }

  const liveUser = await resolveCurrentOwner(doc.user);
  if (!liveUser) {
    throw new OAuthError('invalid_grant', 'User account is no longer active.');
  }

  return mintTokenPair({
    clientId: doc.clientId,
    grantId: crypto.randomUUID(),
    scope: doc.scope,
    resource: doc.resource,
    user: liveUser,
  });
}

export async function exchangeRefreshToken(input: {
  refreshToken: string;
  clientId?: string;
  clientSecret?: string;
}) {
  if (!input.refreshToken || !isOAuthRefreshTokenFormat(input.refreshToken)) {
    throw new OAuthError('invalid_grant', 'Invalid refresh_token.');
  }
  const now = new Date();
  const { refreshTokens } = await getOAuthCollections();
  const hash = hashOAuthSecret(input.refreshToken);
  const existing = await refreshTokens.findOne({ tokenHash: hash });
  if (!existing || existing.revokedAt || existing.expiresAt <= now) {
    throw new OAuthError('invalid_grant', 'Refresh token is invalid, expired, or revoked.');
  }
  if (input.clientId && existing.clientId !== input.clientId) {
    throw new OAuthError('invalid_grant', 'Refresh token does not belong to this client.');
  }
  const client = await resolveOAuthClient(existing.clientId);
  if (!client) throw new OAuthError('invalid_client', 'Unknown client.', 401);
  assertClientAuth(client, input.clientSecret);

  // Atomically rotate: mark old refresh token revoked.
  const consumed = await refreshTokens.findOneAndUpdate(
    { _id: existing._id, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
    { returnDocument: 'before' },
  );
  if (!consumed) {
    throw new OAuthError('invalid_grant', 'Refresh token was already used or revoked.');
  }

  const liveUser = await resolveCurrentOwner(consumed.user);
  if (!liveUser) {
    throw new OAuthError('invalid_grant', 'User account is no longer active.');
  }

  return mintTokenPair({
    clientId: consumed.clientId,
    grantId: consumed.grantId,
    scope: consumed.scope,
    resource: consumed.resource,
    user: liveUser,
  });
}

export async function verifyOAuthAccessToken(token: string): Promise<{ user: AuthUser; tokenId: string; clientId: string } | null> {
  if (!isOAuthAccessTokenFormat(token)) return null;
  const { tokens } = await getOAuthCollections();
  const now = new Date();
  const doc = await tokens.findOne({ tokenHash: hashOAuthSecret(token) });
  if (!doc || doc.revokedAt || doc.expiresAt <= now) return null;

  const user = await resolveCurrentOwner(doc.user);
  if (!user) return null;

  if (!doc.lastUsedAt || now.getTime() - doc.lastUsedAt.getTime() > 60_000) {
    await tokens.updateOne({ _id: doc._id }, { $set: { lastUsedAt: now } });
  }
  return { user, tokenId: doc._id, clientId: doc.clientId };
}

export async function revokeOAuthToken(token: string): Promise<void> {
  const trimmed = token.trim();
  if (!trimmed) return;
  const now = new Date();
  const hash = hashOAuthSecret(trimmed);
  const { tokens, refreshTokens } = await getOAuthCollections();

  if (isOAuthAccessTokenFormat(trimmed)) {
    await tokens.updateOne({ tokenHash: hash, revokedAt: null }, { $set: { revokedAt: now } });
    return;
  }
  if (isOAuthRefreshTokenFormat(trimmed)) {
    const rt = await refreshTokens.findOneAndUpdate(
      { tokenHash: hash, revokedAt: null },
      { $set: { revokedAt: now } },
      { returnDocument: 'before' },
    );
    if (rt) {
      await tokens.updateMany({ grantId: rt.grantId, revokedAt: null }, { $set: { revokedAt: now } });
    }
    return;
  }
  // Fallback: attempt revocation in both collections
  await Promise.all([
    tokens.updateOne({ tokenHash: hash, revokedAt: null }, { $set: { revokedAt: now } }),
    refreshTokens.updateOne({ tokenHash: hash, revokedAt: null }, { $set: { revokedAt: now } }),
  ]);
}
