import { NextResponse } from 'next/server';
import { getMongoClient, getMongoDbName } from '../../../lib/mongo-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!process.env.MONGODB_URI?.trim()) {
    return NextResponse.json(
      { ok: false, mongo: 'failed', storageMode: 'mongo', error: 'MONGODB_URI is required.', timestamp: new Date().toISOString() },
      { status: 503 },
    );
  }
  try {
    const client = await getMongoClient();
    await client.db(getMongoDbName()).command({ ping: 1 });
    return NextResponse.json({
      ok: true,
      mongo: 'ok',
      storageMode: 'mongo',
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { ok: false, mongo: 'failed', storageMode: 'mongo', timestamp: new Date().toISOString() },
      { status: 503 },
    );
  }
}