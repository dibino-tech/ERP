import { NextRequest } from 'next/server';
import { entityList, entityWrite } from '../../../../lib/entity-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return entityList(request, 'attendanceCorrections');
}

export function POST(request: NextRequest) {
  return entityWrite(request, { kind: 'attendanceCorrections', method: 'create' });
}
