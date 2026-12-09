import { NextResponse } from 'next/server';
import { getVapidConfig } from '../../../../lib/push/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** کلید عمومی VAPID در زمان اجرا (بدون نیاز به build دوباره). کلید خصوصی هرگز اینجا نمی‌آید. */
export async function GET() {
  const cfg = getVapidConfig();
  return NextResponse.json(
    cfg ? { enabled: true, publicKey: cfg.publicKey } : { enabled: false, publicKey: '' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
