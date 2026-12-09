import { NextRequest, NextResponse } from 'next/server';
import { isSameOrigin, jsonError } from '../../../../lib/http';
import { isPushConfigured } from '../../../../lib/push/config';
import { noStore, pushContext } from '../../../../lib/push/route-context';
import { sendTestNotification } from '../../../../lib/push/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, 'درخواست از مبدأ نامعتبر است.');
  if (!isPushConfigured()) return jsonError(503, 'اعلان‌ها روی سرور پیکربندی نشده‌اند.');
  const ctx = await pushContext(request);
  if (ctx instanceof NextResponse) return ctx;
  const report = await sendTestNotification(ctx.recipientKey);
  if (report.sent === 0) return jsonError(404, 'هیچ دستگاه فعالی برای اعلان پیدا نشد؛ اول اعلان‌ها را روی این دستگاه فعال کنید.');
  return NextResponse.json({ ok: true, ...report }, { headers: noStore });
}
