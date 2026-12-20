import { NextRequest, NextResponse } from 'next/server';
import {
  buildAuthorizationServerMetadata,
  getPublicBaseUrl,
  OAUTH_CORS_HEADERS,
} from '../../../lib/mcp-oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const baseUrl = getPublicBaseUrl(request);
  return NextResponse.json(buildAuthorizationServerMetadata(baseUrl), {
    headers: { ...OAUTH_CORS_HEADERS, 'Cache-Control': 'public, max-age=300' },
  });
}
