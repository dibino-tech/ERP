import { NextRequest, NextResponse } from 'next/server';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../../lib/http';
import { noStore, pushContext } from '../../../../lib/push/route-context';
import { getPreferences, savePreferences } from '../../../../lib/push/store';
import { normalizeNotificationPreferences } from '../../../../src/notifications';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const ctx = await pushContext(request);
  if (ctx instanceof NextResponse) return ctx;
  return NextResponse.json({ preferences: await getPreferences(ctx.recipientKey) }, { headers: noStore });
}

export async function PUT(request: NextRequest) {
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
  const prefs = normalizeNotificationPreferences((body as { preferences?: unknown })?.preferences);
  return NextResponse.json({ preferences: await savePreferences(ctx.recipientKey, prefs) }, { headers: noStore });
}
