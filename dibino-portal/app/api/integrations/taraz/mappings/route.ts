import { NextRequest, NextResponse } from 'next/server';
import { BodyError, isSameOrigin, jsonError, readJsonBody } from '../../../../../lib/http';
import { requireAdminApi, upsertTarazIntegration } from '../../../../../lib/taraz-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return jsonError(auth.status, auth.message);
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');

  let body: Record<string, unknown>;
  try {
    const raw = await readJsonBody(request, 64 * 1024);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return jsonError(400, 'بدنهٔ درخواست نامعتبر است.');
    }
    body = raw as Record<string, unknown>;
  } catch (err) {
    if (err instanceof BodyError) return jsonError(err.status, err.message);
    return jsonError(400, 'بدنهٔ درخواست نامعتبر است.');
  }

  const rawMappings = body.memberMappings;
  if (!rawMappings || typeof rawMappings !== 'object' || Array.isArray(rawMappings)) {
    return jsonError(400, 'ساختار memberMappings نامعتبر است.');
  }

  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawMappings as Record<string, unknown>)) {
    const key = k.trim();
    const val = typeof v === 'string' ? v.trim() : '';
    if (key && val) {
      clean[key] = val;
    }
  }

  await upsertTarazIntegration({ memberMappings: clean });
  return NextResponse.json(
    { memberMappings: clean },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
