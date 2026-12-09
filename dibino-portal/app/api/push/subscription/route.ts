import { NextRequest, NextResponse } from 'next/server';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../../lib/http';
import { isPushConfigured } from '../../../../lib/push/config';
import { noStore, pushContext } from '../../../../lib/push/route-context';
import { countSubscriptions, hasSubscription, removeSubscription, saveSubscription } from '../../../../lib/push/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const b64url = /^[A-Za-z0-9_-]+={0,2}$/;

function parseSubscription(raw: unknown): { endpoint: string; keys: { p256dh: string; auth: string } } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = typeof r.endpoint === 'string' ? r.endpoint.trim() : '';
  const p256dh = typeof r.keys?.p256dh === 'string' ? r.keys.p256dh : '';
  const auth = typeof r.keys?.auth === 'string' ? r.keys.auth : '';
  if (!endpoint || endpoint.length > 2048 || !p256dh || !auth || p256dh.length > 256 || auth.length > 64) return null;
  if (!b64url.test(p256dh) || !b64url.test(auth)) return null;
  try {
    if (new URL(endpoint).protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return { endpoint, keys: { p256dh, auth } };
}

/** وضعیت اشتراک این دستگاه (endpoint در query). */
export async function GET(request: NextRequest) {
  const ctx = await pushContext(request);
  if (ctx instanceof NextResponse) return ctx;
  const endpoint = request.nextUrl.searchParams.get('endpoint') ?? '';
  const [devices, thisDevice] = await Promise.all([
    countSubscriptions(ctx.recipientKey),
    endpoint ? hasSubscription(endpoint, ctx.recipientKey) : Promise.resolve(false),
  ]);
  return NextResponse.json({ configured: isPushConfigured(), devices, subscribed: thisDevice }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
  if (!isPushConfigured()) return jsonError(503, 'اعلان‌ها روی سرور پیکربندی نشده‌اند.');
  const ctx = await pushContext(request);
  if (ctx instanceof NextResponse) return ctx;
  let body: unknown;
  try {
    body = await readJsonBody(request, 8 * 1024);
  } catch (error) {
    if (error instanceof BodyError) return jsonError(error.status, error.message);
    return jsonError(400, 'درخواست نامعتبر است.');
  }
  const sub = parseSubscription((body as { subscription?: unknown })?.subscription);
  if (!sub) return jsonError(422, 'اشتراک اعلان نامعتبر است.');
  await saveSubscription({
    ...sub,
    recipientKey: ctx.recipientKey,
    username: ctx.user.username,
    userAgent: (request.headers.get('user-agent') ?? '').slice(0, 300),
  });
  return NextResponse.json({ ok: true, devices: await countSubscriptions(ctx.recipientKey) }, { headers: noStore });
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
  const ctx = await pushContext(request);
  if (ctx instanceof NextResponse) return ctx;
  let body: unknown;
  try {
    body = await readJsonBody(request, 4 * 1024);
  } catch (error) {
    if (error instanceof BodyError) return jsonError(error.status, error.message);
    return jsonError(400, 'درخواست نامعتبر است.');
  }
  const endpoint = typeof (body as { endpoint?: unknown })?.endpoint === 'string' ? (body as { endpoint: string }).endpoint : '';
  if (!endpoint) return jsonError(422, 'endpoint لازم است.');
  const removed = await removeSubscription(endpoint, ctx.recipientKey);
  return NextResponse.json({ ok: true, removed }, { headers: noStore });
}
