import {
  AdapterContext,
  AdapterOutput,
  AudioCandidate,
  ResolverAdapter,
} from './types';
import {
  isSafePublicHttpsUrl,
  normalizeAudioCandidate,
  normalizeTimestampMs,
  parsePositiveNumber,
  rankAndDedupeCandidates,
  sanitizeHeaders,
} from './validation';

export class UpstreamResolverError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number = 502) {
    super(message);
    this.name = 'UpstreamResolverError';
    this.statusCode = statusCode;
  }
}

interface HttpResolverConfig {
  name: string;
  description: string;
  getEndpoint: (ctx: AdapterContext) => string | undefined;
  getToken: () => string | undefined;
  timeoutMs: number;
}

function parseCustomPlatformMap(): Record<string, string> {
  const raw = process.env.CUSTOM_PLATFORM_RESOLVERS_JSON;
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const map: Record<string, string> = {};
    for (const [platform, url] of Object.entries(parsed)) {
      if (typeof platform === 'string' && isSafePublicHttpsUrl(url)) {
        map[platform.trim().toLowerCase()] = url.trim();
      }
    }
    return map;
  } catch {
    return {};
  }
}

function getTimeoutMs(): number {
  const raw = Number(process.env.UPSTREAM_RESOLVER_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw >= 500 && raw <= 30000) {
    return Math.round(raw);
  }
  return 8000;
}

function parseUpstreamPayload(
  payload: unknown,
  ctx: AdapterContext,
  source: string
): AdapterOutput | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }

  const data = payload as Record<string, unknown>;
  const collected: AudioCandidate[] = [];

  const topDuration = parsePositiveNumber(data.durationSeconds);
  const topExpiresAt = normalizeTimestampMs(data.expiresAt);
  const topHeaders = sanitizeHeaders(data.headers);

  if (typeof data.audioUrl === 'string') {
    const primary = normalizeAudioCandidate(
      {
        url: data.audioUrl,
        mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'audio/mp4',
        headers: topHeaders,
        durationSeconds: topDuration,
        expiresAt: topExpiresAt,
      },
      ctx.nowMs,
      false
    );
    if (primary) {
      collected.push(primary);
    }
  }

  if (Array.isArray(data.candidates)) {
    for (const item of data.candidates) {
      if (!item || typeof item !== 'object') continue;
      const itemObj = item as Record<string, unknown>;
      const normalized = normalizeAudioCandidate(
        {
          url: itemObj.url,
          mimeType: itemObj.mimeType ?? data.mimeType,
          bitrate: itemObj.bitrate,
          headers: itemObj.headers ?? topHeaders,
          durationSeconds: itemObj.durationSeconds ?? topDuration,
          expiresAt: itemObj.expiresAt ?? topExpiresAt,
        },
        ctx.nowMs,
        false
      );
      if (normalized) {
        collected.push(normalized);
      }
    }
  }

  const ranked = rankAndDedupeCandidates(collected, ctx.preferredFormats, ctx.nowMs);
  if (ranked.length === 0) {
    return null;
  }

  return {
    candidates: ranked,
    durationSeconds: topDuration ?? ranked[0].durationSeconds,
    expiresAt: topExpiresAt ?? ranked[0].expiresAt,
    source,
  };
}

function createHttpUpstreamAdapter(config: HttpResolverConfig): ResolverAdapter {
  return {
    name: config.name,
    description: config.description,
    isEnabled: () => {
      if (config.name === 'platform-router') {
        return Object.keys(parseCustomPlatformMap()).length > 0;
      }
      if (config.name === 'upstream-resolver') {
        return isSafePublicHttpsUrl(process.env.UPSTREAM_RESOLVER_URL);
      }
      if (config.name === 'fallback-resolver') {
        return isSafePublicHttpsUrl(process.env.FALLBACK_RESOLVER_URL);
      }
      return false;
    },
    async resolve(ctx: AdapterContext): Promise<AdapterOutput | null> {
      const endpoint = config.getEndpoint(ctx);
      if (!endpoint || !isSafePublicHttpsUrl(endpoint)) {
        return null;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };

      const token = config.getToken();
      if (token && token.trim()) {
        headers.Authorization = `Bearer ${token.trim()}`;
      }

      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            url: ctx.request.url,
            platform: ctx.request.platform,
            id: ctx.request.id,
            title: ctx.request.title,
            artist: ctx.request.artist,
            preferFormats: ctx.preferredFormats,
          }),
          signal: AbortSignal.timeout(config.timeoutMs),
          cache: 'no-store',
        });
      } catch (err) {
        const message =
          err instanceof Error && err.name === 'TimeoutError'
            ? `Upstream resolver (${config.name}) timed out after ${config.timeoutMs}ms.`
            : `Failed to reach upstream resolver (${config.name}).`;
        throw new UpstreamResolverError(message, 502);
      }

      if (response.status === 404) {
        return null;
      }

      if (!response.ok) {
        throw new UpstreamResolverError(
          `Upstream resolver (${config.name}) returned HTTP ${response.status}.`,
          502
        );
      }

      let data: unknown;
      try {
        data = await response.json();
      } catch {
        throw new UpstreamResolverError(
          `Upstream resolver (${config.name}) returned invalid JSON.`,
          502
        );
      }

      return parseUpstreamPayload(data, ctx, config.name);
    },
  };
}

export const platformRouterAdapter: ResolverAdapter = createHttpUpstreamAdapter({
  name: 'platform-router',
  description:
    'Routes requests by platform using CUSTOM_PLATFORM_RESOLVERS_JSON environment configuration.',
  getEndpoint: (ctx) => {
    const platform = ctx.request.platform?.trim().toLowerCase();
    if (!platform) return undefined;
    const map = parseCustomPlatformMap();
    return map[platform];
  },
  getToken: () => process.env.UPSTREAM_RESOLVER_TOKEN,
  timeoutMs: getTimeoutMs(),
});

export const primaryUpstreamAdapter: ResolverAdapter = createHttpUpstreamAdapter({
  name: 'upstream-resolver',
  description:
    'Forwards non-direct resolution requests to UPSTREAM_RESOLVER_URL when configured.',
  getEndpoint: () => {
    const url = process.env.UPSTREAM_RESOLVER_URL?.trim();
    return isSafePublicHttpsUrl(url) ? url : undefined;
  },
  getToken: () => process.env.UPSTREAM_RESOLVER_TOKEN,
  timeoutMs: getTimeoutMs(),
});

export const fallbackUpstreamAdapter: ResolverAdapter = createHttpUpstreamAdapter({
  name: 'fallback-resolver',
  description:
    'Secondary upstream endpoint via FALLBACK_RESOLVER_URL when primary adapters yield no audio stream.',
  getEndpoint: () => {
    const url = process.env.FALLBACK_RESOLVER_URL?.trim();
    return isSafePublicHttpsUrl(url) ? url : undefined;
  },
  getToken: () => process.env.FALLBACK_RESOLVER_TOKEN,
  timeoutMs: getTimeoutMs(),
});
