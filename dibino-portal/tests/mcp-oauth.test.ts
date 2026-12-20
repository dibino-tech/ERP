import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { createSessionToken, SESSION_COOKIE_NAME } from '../lib/auth';
import { createMcpKey } from '../lib/mcp-keys';
import { resetOAuthIndexCacheForTests } from '../lib/mcp-oauth';
import { GET as getProtectedResource, OPTIONS as optionsProtectedResource } from '../app/.well-known/oauth-protected-resource/route';
import { GET as getProtectedResourceMcp } from '../app/.well-known/oauth-protected-resource/mcp/route';
import { GET as getAuthServerMeta } from '../app/.well-known/oauth-authorization-server/route';
import { POST as postRegister } from '../app/api/oauth/register/route';
import { GET as getAuthorize, POST as postAuthorize } from '../app/api/oauth/authorize/route';
import { POST as postToken } from '../app/api/oauth/token/route';
import { POST as postRevoke } from '../app/api/oauth/revoke/route';
import { POST as postMcpVerify } from '../app/api/mcp-keys/verify/route';
import { setupMongoTestEnv, stopMongoTestReplSet, teardownMongoTestEnv } from './mongo-test-helper';

function pkcePair() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier, 'utf8').digest('base64url');
  return { verifier, challenge };
}

function makeReq(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; cookie?: string }) {
  const headers = new Headers(init?.headers);
  if (init?.cookie) headers.set('cookie', init.cookie);
  return new NextRequest(url, {
    method: init?.method ?? 'GET',
    headers,
    ...(init?.body !== undefined ? { body: init.body } : {}),
  });
}

describe('MCP OAuth 2.0', () => {
  const prevSecret = process.env.AUTH_SESSION_SECRET;
  const prevUsers = process.env.PORTAL_USERS_JSON;
  const prevStorage = process.env.STORAGE_MODE;

  const adminUser = {
    username: 'kamyar',
    displayName: 'کامیار',
    role: 'admin' as const,
    roleLabel: 'مدیر سامانه',
  };
  let adminCookie = '';

  before(async () => {
    process.env.AUTH_SESSION_SECRET = 'test-oauth-session-secret-0123456789abcdef';
    process.env.PORTAL_USERS_JSON = JSON.stringify([
      { username: 'kamyar', displayName: 'کامیار', role: 'admin', password: 'test-password-123' },
    ]);
    process.env.STORAGE_MODE = 'mongo';
    await setupMongoTestEnv('mcp_oauth_test');
    resetOAuthIndexCacheForTests();
    adminCookie = `${SESSION_COOKIE_NAME}=${createSessionToken(adminUser)}`;
  });

  after(async () => {
    await teardownMongoTestEnv();
    await stopMongoTestReplSet();
    if (prevSecret === undefined) delete process.env.AUTH_SESSION_SECRET;
    else process.env.AUTH_SESSION_SECRET = prevSecret;
    if (prevUsers === undefined) delete process.env.PORTAL_USERS_JSON;
    else process.env.PORTAL_USERS_JSON = prevUsers;
    if (prevStorage === undefined) delete process.env.STORAGE_MODE;
    else process.env.STORAGE_MODE = prevStorage;
  });

  it('serves RFC 9728 and RFC 8414 discovery metadata with CORS headers', async () => {
    const headers = { 'x-forwarded-host': 'team.dibino.tech', 'x-forwarded-proto': 'https' };

    const optRes = await optionsProtectedResource();
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get('access-control-allow-origin'), '*');

    const prRes = await getProtectedResource(makeReq('http://localhost:3000/.well-known/oauth-protected-resource', { headers }));
    assert.equal(prRes.status, 200);
    assert.equal(prRes.headers.get('access-control-allow-origin'), '*');
    const pr = await prRes.json();
    assert.equal(pr.resource, 'https://team.dibino.tech/mcp');
    assert.deepEqual(pr.authorization_servers, ['https://team.dibino.tech']);
    assert.deepEqual(pr.bearer_methods_supported, ['header']);

    const prMcpRes = await getProtectedResourceMcp(makeReq('http://localhost:3000/.well-known/oauth-protected-resource/mcp', { headers }));
    assert.equal(prMcpRes.status, 200);
    const prMcp = await prMcpRes.json();
    assert.equal(prMcp.resource, 'https://team.dibino.tech/mcp');

    const asRes = await getAuthServerMeta(makeReq('http://localhost:3000/.well-known/oauth-authorization-server', { headers }));
    assert.equal(asRes.status, 200);
    const as = await asRes.json();
    assert.equal(as.issuer, 'https://team.dibino.tech');
    assert.equal(as.authorization_endpoint, 'https://team.dibino.tech/oauth/authorize');
    assert.equal(as.token_endpoint, 'https://team.dibino.tech/api/oauth/token');
    assert.equal(as.registration_endpoint, 'https://team.dibino.tech/api/oauth/register');
    assert.equal(as.revocation_endpoint, 'https://team.dibino.tech/api/oauth/revoke');
    assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
    assert.deepEqual(as.grant_types_supported, ['authorization_code', 'refresh_token']);
  });

  it('registers dynamic clients and rejects invalid redirect URIs', async () => {
    const badRes = await postRegister(
      makeReq('http://localhost:3000/api/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Bad Client',
          redirect_uris: ['http://evil.example.com/callback'],
        }),
      }),
    );
    assert.equal(badRes.status, 400);

    const okRes = await postRegister(
      makeReq('http://localhost:3000/api/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_name: 'ChatGPT',
          redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
          token_endpoint_auth_method: 'none',
        }),
      }),
    );
    assert.equal(okRes.status, 201);
    const client = await okRes.json();
    assert.ok(client.client_id.startsWith('erp_client_'));
    assert.equal(client.client_name, 'ChatGPT');
    assert.deepEqual(client.redirect_uris, ['https://chatgpt.com/connector_platform_oauth_redirect']);
  });

  it('runs full OAuth PKCE S256 flow: authorize -> token -> verify -> refresh -> revoke, while keeping erp_mcp_ keys working', async () => {
    const redirectUri = 'https://chatgpt.com/connector_platform_oauth_redirect';
    const regRes = await postRegister(
      makeReq('http://localhost:3000/api/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_name: 'ChatGPT',
          redirect_uris: [redirectUri],
          token_endpoint_auth_method: 'none',
        }),
      }),
    );
    const { client_id: clientId } = await regRes.json();
    const { verifier, challenge } = pkcePair();
    const state = 'state-abc-123';

    // 1. Unauthenticated GET /api/oauth/authorize returns valid=true, authenticated=false
    const authUrl =
      'http://localhost:3000/api/oauth/authorize?' +
      new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state,
        scope: 'mcp',
      }).toString();

    const unauthGet = await getAuthorize(makeReq(authUrl));
    assert.equal(unauthGet.status, 200);
    const unauthData = await unauthGet.json();
    assert.equal(unauthData.valid, true);
    assert.equal(unauthData.authenticated, false);

    // 2. Authenticated GET /api/oauth/authorize returns user and client info
    const authGet = await getAuthorize(makeReq(authUrl, { cookie: adminCookie }));
    assert.equal(authGet.status, 200);
    const authData = await authGet.json();
    assert.equal(authData.valid, true);
    assert.equal(authData.authenticated, true);
    assert.equal(authData.user.username, 'kamyar');
    assert.equal(authData.client.clientName, 'ChatGPT');

    // 3. Deny redirects with error=access_denied
    const denyRes = await postAuthorize(
      makeReq('http://localhost:3000/api/oauth/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', host: 'localhost:3000' },
        cookie: adminCookie,
        body: JSON.stringify({
          decision: 'deny',
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: 'code',
          code_challenge: challenge,
          code_challenge_method: 'S256',
          state,
        }),
      }),
    );
    assert.equal(denyRes.status, 200);
    const denyJson = await denyRes.json();
    const denyRedirect = new URL(denyJson.redirectTo);
    assert.equal(denyRedirect.searchParams.get('error'), 'access_denied');
    assert.equal(denyRedirect.searchParams.get('state'), state);

    // 4. Approve returns single-use code
    const approveRes = await postAuthorize(
      makeReq('http://localhost:3000/api/oauth/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', host: 'localhost:3000' },
        cookie: adminCookie,
        body: JSON.stringify({
          decision: 'approve',
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: 'code',
          code_challenge: challenge,
          code_challenge_method: 'S256',
          state,
          scope: 'mcp',
        }),
      }),
    );
    assert.equal(approveRes.status, 200);
    const approveJson = await approveRes.json();
    const codeUrl = new URL(approveJson.redirectTo);
    const code = codeUrl.searchParams.get('code') ?? '';
    assert.ok(code.startsWith('erp_code_'));
    assert.equal(codeUrl.searchParams.get('state'), state);

    // 5. Reject bad PKCE verifier (note: code is consumed atomically on first attempt -> re-issue a fresh code for happy path)
    const badVerifierRes = await postToken(
      makeReq('http://localhost:3000/api/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: clientId,
          code_verifier: 'wrong-verifier-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        }).toString(),
      }),
    );
    assert.equal(badVerifierRes.status, 400);
    assert.equal((await badVerifierRes.json()).error, 'invalid_grant');

    // Re-issue a fresh code for valid exchange
    const approveRes2 = await postAuthorize(
      makeReq('http://localhost:3000/api/oauth/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', host: 'localhost:3000' },
        cookie: adminCookie,
        body: JSON.stringify({
          decision: 'approve',
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: 'code',
          code_challenge: challenge,
          code_challenge_method: 'S256',
          state,
          scope: 'mcp',
        }),
      }),
    );
    const code2 = new URL((await approveRes2.json()).redirectTo).searchParams.get('code') ?? '';

    // 6. Exchange valid code + verifier for tokens
    const tokenRes = await postToken(
      makeReq('http://localhost:3000/api/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: code2,
          redirect_uri: redirectUri,
          client_id: clientId,
          code_verifier: verifier,
        }).toString(),
      }),
    );
    assert.equal(tokenRes.status, 200);
    const tokens = await tokenRes.json();
    assert.equal(tokens.token_type, 'Bearer');
    assert.ok(tokens.access_token.startsWith('erp_oauth_'));
    assert.ok(tokens.refresh_token.startsWith('erp_rt_'));

    // 7. Reusing the same code must fail
    const replayRes = await postToken(
      makeReq('http://localhost:3000/api/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: code2,
          redirect_uri: redirectUri,
          client_id: clientId,
          code_verifier: verifier,
        }).toString(),
      }),
    );
    assert.equal(replayRes.status, 400);
    assert.equal((await replayRes.json()).error, 'invalid_grant');

    // 8. Verify OAuth access token via /api/mcp-keys/verify
    const verifyOAuthRes = await postMcpVerify(
      makeReq('http://localhost:3000/api/mcp-keys/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: tokens.access_token }),
      }),
    );
    assert.equal(verifyOAuthRes.status, 200);
    const verifyOAuthBody = await verifyOAuthRes.json();
    assert.ok(typeof verifyOAuthBody.token === 'string' && verifyOAuthBody.token.length > 20);

    // 9. Existing static erp_mcp_ key STILL works via /api/mcp-keys/verify
    const staticKey = await createMcpKey('Cursor Test Key', adminUser);
    const verifyStaticRes = await postMcpVerify(
      makeReq('http://localhost:3000/api/mcp-keys/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: staticKey.secret }),
      }),
    );
    assert.equal(verifyStaticRes.status, 200);
    assert.ok((await verifyStaticRes.json()).token);

    // 10. Refresh token rotates cleanly and invalidates old refresh token
    const refreshRes = await postToken(
      makeReq('http://localhost:3000/api/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: tokens.refresh_token,
          client_id: clientId,
        }).toString(),
      }),
    );
    assert.equal(refreshRes.status, 200);
    const refreshed = await refreshRes.json();
    assert.ok(refreshed.access_token.startsWith('erp_oauth_'));
    assert.notEqual(refreshed.access_token, tokens.access_token);
    assert.notEqual(refreshed.refresh_token, tokens.refresh_token);

    const oldRefreshRes = await postToken(
      makeReq('http://localhost:3000/api/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: tokens.refresh_token,
          client_id: clientId,
        }).toString(),
      }),
    );
    assert.equal(oldRefreshRes.status, 400);

    // 11. Revoking the refreshed access token immediately blocks verification
    const revokeRes = await postRevoke(
      makeReq('http://localhost:3000/api/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: refreshed.access_token }).toString(),
      }),
    );
    assert.equal(revokeRes.status, 200);

    const afterRevokeVerify = await postMcpVerify(
      makeReq('http://localhost:3000/api/mcp-keys/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: refreshed.access_token }),
      }),
    );
    assert.equal(afterRevokeVerify.status, 401);
  });
});
