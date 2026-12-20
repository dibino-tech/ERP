import { NextRequest, NextResponse } from 'next/server';
import { createSessionToken, MCP_SESSION_TTL_SECONDS } from '../../../../lib/auth';
import { BodyError, getClientIp, jsonError, readJsonBody } from '../../../../lib/http';
import { isMcpKeyFormat, verifyMcpKey } from '../../../../lib/mcp-keys';
import { isOAuthAccessTokenFormat, verifyOAuthAccessToken } from '../../../../lib/mcp-oauth';
import { LoginRateLimiter } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** فقط سرویس MCP صدا می‌زند: کلید MCP یا توکن OAuth معتبر را به توکن نشست کوتاه‌عمر همان کاربر تبدیل می‌کند. */
const limiter = new LoginRateLimiter({ windowMs: 15 * 60 * 1000, maxPerUser: 20, maxPerIp: 60 });

export async function POST(request: NextRequest) {
  let body: { key?: unknown };
  try {
    body = ((await readJsonBody(request, 4096)) ?? {}) as typeof body;
  } catch (error) {
    if (error instanceof BodyError) return jsonError(error.status, 'درخواست نامعتبر است.');
    return jsonError(400, 'درخواست نامعتبر است.');
  }
  const key = typeof body.key === 'string' ? body.key.trim() : '';
  const ip = getClientIp(request);
  if (limiter.retryAfter(ip, 'mcp') > 0) return jsonError(429, 'تلاش‌های ناموفق زیاد بود.');

  const isMcpKey = isMcpKeyFormat(key);
  const isOAuthToken = !isMcpKey && isOAuthAccessTokenFormat(key);
  if (!isMcpKey && !isOAuthToken) {
    limiter.recordFailure(ip, 'mcp');
    return jsonError(401, 'کلید یا توکن دسترسی MCP نامعتبر است.');
  }
  try {
    const ok = isMcpKey ? await verifyMcpKey(key) : await verifyOAuthAccessToken(key);
    if (!ok) {
      limiter.recordFailure(ip, 'mcp');
      return jsonError(401, isMcpKey ? 'کلید MCP نامعتبر یا باطل شده است.' : 'توکن OAuth نامعتبر یا منقضی شده است.');
    }
    return NextResponse.json({ token: createSessionToken(ok.user, MCP_SESSION_TTL_SECONDS) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[mcp-keys] verify failed', error);
    return jsonError(503, 'بررسی دسترسی موقتاً در دسترس نیست.');
  }
}
