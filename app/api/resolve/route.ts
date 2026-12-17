import { NextRequest } from 'next/server';
import { corsPreflightResponse, jsonWithCors } from '@/lib/cors';
import {
  buildResolveRequestFromSearchParams,
  resolveAudio,
} from '@/lib/resolvers/pipeline';

export const dynamic = 'force-dynamic';

export async function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req);
}

export async function GET(req: NextRequest) {
  try {
    const requestPayload = buildResolveRequestFromSearchParams(
      req.nextUrl.searchParams
    );
    const outcome = await resolveAudio(requestPayload);
    return jsonWithCors(req, outcome.body, outcome.status);
  } catch {
    return jsonWithCors(
      req,
      {
        error: 'internal_error',
        message: 'Unexpected error while resolving audio stream.',
      },
      500
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonWithCors(
        req,
        {
          error: 'invalid_json',
          message: 'Request body must be valid JSON.',
        },
        400
      );
    }

    const outcome = await resolveAudio(body);
    return jsonWithCors(req, outcome.body, outcome.status);
  } catch {
    return jsonWithCors(
      req,
      {
        error: 'internal_error',
        message: 'Unexpected error while resolving audio stream.',
      },
      500
    );
  }
}
