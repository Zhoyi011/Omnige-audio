import { NextRequest } from 'next/server';
import { corsPreflightResponse, jsonWithCors } from '@/lib/cors';
import { getAdapterStatuses } from '@/lib/resolvers/pipeline';

export const dynamic = 'force-dynamic';

export async function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req);
}

export async function GET(req: NextRequest) {
  return jsonWithCors(
    req,
    {
      ok: true,
      service: 'audio-resolver',
      timestamp: new Date().toISOString(),
      adapters: getAdapterStatuses(),
    },
    200
  );
}
