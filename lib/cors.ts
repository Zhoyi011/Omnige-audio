import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_METHODS = 'GET, POST, OPTIONS';
const ALLOWED_HEADERS = 'Content-Type, Authorization, X-Requested-With';

export function resolveCorsOrigin(requestOrigin: string | null): string {
  const configured = process.env.CORS_ALLOW_ORIGIN?.trim();
  if (!configured || configured === '*') {
    return '*';
  }

  const allowedList = configured
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (allowedList.length === 0) {
    return '*';
  }

  if (requestOrigin && allowedList.includes(requestOrigin)) {
    return requestOrigin;
  }

  return allowedList[0];
}

export function buildCorsHeaders(req?: NextRequest): Record<string, string> {
  const originHeader = req?.headers.get('origin') ?? null;
  const allowOrigin = resolveCorsOrigin(originHeader);

  const headers: Record<string, string> = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
  };

  if (allowOrigin !== '*') {
    headers['Vary'] = 'Origin';
  }

  return headers;
}

export function jsonWithCors(
  req: NextRequest,
  body: unknown,
  status: number = 200
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: buildCorsHeaders(req),
  });
}

export function corsPreflightResponse(req: NextRequest): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(req),
  });
}
