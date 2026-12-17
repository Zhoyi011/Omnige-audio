import { directAdapter } from './direct-adapter';
import {
  AdapterContext,
  AudioCandidate,
  ResolveErrorResponse,
  ResolveRequest,
  ResolveSuccessResponse,
  ResolverAdapter,
} from './types';
import {
  UpstreamResolverError,
  fallbackUpstreamAdapter,
  platformRouterAdapter,
  primaryUpstreamAdapter,
} from './upstream-adapter';
import {
  isSafePublicHttpsUrl,
  normalizePreferredFormats,
  rankAndDedupeCandidates,
} from './validation';

export interface PipelineOutcome {
  ok: boolean;
  status: number;
  body: ResolveSuccessResponse | ResolveErrorResponse;
  source?: string;
}

export const DEFAULT_ADAPTERS: readonly ResolverAdapter[] = [
  directAdapter,
  platformRouterAdapter,
  primaryUpstreamAdapter,
  fallbackUpstreamAdapter,
];

function formatSuccessResponse(
  candidates: AudioCandidate[],
  durationSeconds?: number,
  expiresAt?: number
): ResolveSuccessResponse {
  const primary = candidates[0];
  const response: ResolveSuccessResponse = {
    audioUrl: primary.url,
    mimeType: primary.mimeType,
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    ...(expiresAt !== undefined ? { expiresAt } : {}),
    headers: primary.headers ?? {},
    candidates: candidates.map((c) => ({
      url: c.url,
      mimeType: c.mimeType,
      ...(c.bitrate !== undefined ? { bitrate: c.bitrate } : {}),
      headers: c.headers ?? {},
    })),
  };
  return response;
}

export function buildResolveRequestFromSearchParams(
  searchParams: URLSearchParams
): ResolveRequest {
  const url = searchParams.get('url')?.trim() || undefined;
  const platform = searchParams.get('platform')?.trim() || undefined;
  const id = searchParams.get('id')?.trim() || undefined;
  const title = searchParams.get('title')?.trim() || undefined;
  const artist = searchParams.get('artist')?.trim() || undefined;

  const rawPrefer = searchParams.getAll('preferFormats');
  const preferFormats: string[] = [];
  for (const entry of rawPrefer) {
    for (const part of entry.split(',')) {
      const cleaned = part.trim();
      if (cleaned) preferFormats.push(cleaned);
    }
  }

  return {
    url,
    platform,
    id,
    title,
    artist,
    ...(preferFormats.length > 0 ? { preferFormats } : {}),
  };
}

export function validateResolveInput(
  raw: unknown
): { valid: true; request: ResolveRequest } | { valid: false; error: ResolveErrorResponse } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      error: {
        error: 'invalid_request',
        message: 'Request payload must be a JSON object.',
      },
    };
  }

  const obj = raw as Record<string, unknown>;
  const url = typeof obj.url === 'string' ? obj.url.trim() : undefined;
  const platform = typeof obj.platform === 'string' ? obj.platform.trim() : undefined;
  const id = typeof obj.id === 'string' ? obj.id.trim() : undefined;
  const title = typeof obj.title === 'string' ? obj.title.trim() : undefined;
  const artist = typeof obj.artist === 'string' ? obj.artist.trim() : undefined;
  const preferFormats = Array.isArray(obj.preferFormats)
    ? obj.preferFormats.filter((v): v is string => typeof v === 'string')
    : undefined;
  const candidates = Array.isArray(obj.candidates) ? obj.candidates : undefined;

  if (url !== undefined && url !== '' && !isSafePublicHttpsUrl(url)) {
    return {
      valid: false,
      error: {
        error: 'invalid_url',
        message: 'The provided url must be a valid public https:// URL.',
      },
    };
  }

  const hasIdentifier = Boolean(
    (url && url.length > 0) ||
      (id && id.length > 0) ||
      (title && title.length > 0) ||
      (candidates && candidates.length > 0)
  );

  if (!hasIdentifier) {
    return {
      valid: false,
      error: {
        error: 'invalid_request',
        message: 'Provide at least one of: url, id, title, or candidates.',
      },
    };
  }

  return {
    valid: true,
    request: {
      url: url || undefined,
      platform: platform || undefined,
      id: id || undefined,
      title: title || undefined,
      artist: artist || undefined,
      preferFormats,
      candidates,
    },
  };
}

export async function resolveAudio(
  rawInput: unknown,
  options?: {
    adapters?: readonly ResolverAdapter[];
    nowMs?: number;
  }
): Promise<PipelineOutcome> {
  const validation = validateResolveInput(rawInput);
  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      body: validation.error,
    };
  }

  const nowMs = options?.nowMs ?? Date.now();
  const preferredFormats = normalizePreferredFormats(validation.request.preferFormats);
  const ctx: AdapterContext = {
    request: validation.request,
    preferredFormats,
    nowMs,
  };

  const adapters = options?.adapters ?? DEFAULT_ADAPTERS;
  let upstreamFailure: UpstreamResolverError | null = null;

  for (const adapter of adapters) {
    try {
      const output = await adapter.resolve(ctx);
      if (output && output.candidates.length > 0) {
        const ranked = rankAndDedupeCandidates(
          output.candidates,
          preferredFormats,
          nowMs
        );
        if (ranked.length > 0) {
          return {
            ok: true,
            status: 200,
            body: formatSuccessResponse(
              ranked,
              output.durationSeconds ?? ranked[0].durationSeconds,
              output.expiresAt ?? ranked[0].expiresAt
            ),
            source: output.source,
          };
        }
      }
    } catch (err) {
      if (err instanceof UpstreamResolverError) {
        upstreamFailure = err;
        continue;
      }
      upstreamFailure = new UpstreamResolverError(
        'Unexpected resolver adapter failure.',
        502
      );
    }
  }

  if (upstreamFailure) {
    return {
      ok: false,
      status: upstreamFailure.statusCode,
      body: {
        error: 'upstream_error',
        message: upstreamFailure.message,
      },
    };
  }

  return {
    ok: false,
    status: 404,
    body: {
      error: 'no_audio_stream',
      message:
        'No playable https:// direct audio stream could be resolved for the supplied input.',
    },
  };
}

export function getAdapterStatuses(
  adapters: readonly ResolverAdapter[] = DEFAULT_ADAPTERS
) {
  return adapters.map((a) => ({
    name: a.name,
    description: a.description,
    enabled: a.isEnabled(),
  }));
}
