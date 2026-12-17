import { AudioCandidate, AudioFormat, RawCandidateInput } from './types';

export const SUPPORTED_AUDIO_FORMATS: readonly AudioFormat[] = [
  'm4a',
  'mp3',
  'aac',
  'ogg',
  'opus',
  'wav',
  'flac',
] as const;

export const DEFAULT_PREFERRED_FORMATS: readonly AudioFormat[] = [
  'm4a',
  'mp3',
  'aac',
  'ogg',
  'opus',
] as const;

const EXTENSION_TO_MIME: Record<AudioFormat, string> = {
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
  flac: 'audio/flac',
};

const MIME_TO_FORMAT: Record<string, AudioFormat> = {
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/aac': 'aac',
  'audio/x-aac': 'aac',
  'audio/ogg': 'ogg',
  'application/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/webm; codecs="opus"': 'opus',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
};

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
]);

function isPrivateOrReservedIpv4(hostname: string): boolean {
  const parts = hostname.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;

  const [a, b] = nums;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  return false;
}

function isPrivateOrReservedIpv6(hostname: string): boolean {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!normalized.includes(':')) return false;
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('fe80:')) return true; // link-local
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // unique local
  if (normalized.startsWith('::ffff:')) {
    const mappedV4 = normalized.slice('::ffff:'.length);
    if (isPrivateOrReservedIpv4(mappedV4)) return true;
  }
  return false;
}

/**
 * Validates that a string is a safe, public HTTPS URL (blocks HTTP, data:, javascript:,
 * embedded credentials, loopback, private networks, and cloud metadata IPs).
 */
export function isSafePublicHttpsUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase();
  if (!host) return false;
  if (BLOCKED_HOSTNAMES.has(host)) return false;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return false;
  }
  if (isPrivateOrReservedIpv4(host) || isPrivateOrReservedIpv6(host)) {
    return false;
  }

  return true;
}

export function normalizePreferredFormats(input?: unknown): AudioFormat[] {
  if (!Array.isArray(input)) {
    return [...DEFAULT_PREFERRED_FORMATS];
  }
  const normalized: AudioFormat[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const fmt = item.trim().toLowerCase().replace(/^\./, '') as AudioFormat;
    if (SUPPORTED_AUDIO_FORMATS.includes(fmt) && !normalized.includes(fmt)) {
      normalized.push(fmt);
    }
  }
  return normalized.length > 0 ? normalized : [...DEFAULT_PREFERRED_FORMATS];
}

export function detectAudioFormatFromUrl(urlString: string): AudioFormat | undefined {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return undefined;
  }

  const pathname = parsed.pathname.toLowerCase();
  for (const fmt of SUPPORTED_AUDIO_FORMATS) {
    if (pathname.endsWith(`.${fmt}`)) {
      return fmt;
    }
  }

  // Check common query hints used by signed media CDNs (e.g. ?mime=audio/mp4 or ?format=m4a)
  const mimeParam = parsed.searchParams.get('mime')?.toLowerCase().split(';')[0].trim();
  if (mimeParam && MIME_TO_FORMAT[mimeParam]) {
    return MIME_TO_FORMAT[mimeParam];
  }

  const formatParam = parsed.searchParams.get('format')?.toLowerCase().trim();
  if (formatParam && SUPPORTED_AUDIO_FORMATS.includes(formatParam as AudioFormat)) {
    return formatParam as AudioFormat;
  }

  return undefined;
}

export function formatToMimeType(format?: AudioFormat, fallbackMime?: string): string {
  if (format && EXTENSION_TO_MIME[format]) {
    return EXTENSION_TO_MIME[format];
  }
  if (fallbackMime) {
    const clean = fallbackMime.trim().toLowerCase();
    if (clean.startsWith('audio/')) {
      return clean;
    }
  }
  return 'audio/mp4';
}

export function mimeTypeToFormat(mimeType?: string): AudioFormat | undefined {
  if (!mimeType) return undefined;
  const full = mimeType.trim().toLowerCase();
  if (MIME_TO_FORMAT[full]) return MIME_TO_FORMAT[full];
  const base = full.split(';')[0].trim();
  return MIME_TO_FORMAT[base];
}

export function normalizeTimestampMs(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  // Treat 10-digit epoch seconds (< 1e12) as seconds and convert to milliseconds
  return num < 1_000_000_000_000 ? Math.round(num * 1000) : Math.round(num);
}

export function extractExpiresAtFromUrl(urlString: string): number | undefined {
  try {
    const parsed = new URL(urlString);
    for (const key of ['expiresAt', 'expires_at', 'expire', 'expires', 'exp']) {
      const val = parsed.searchParams.get(key);
      if (val) {
        const ms = normalizeTimestampMs(val);
        if (ms) return ms;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function sanitizeHeaders(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && typeof v === 'string') {
      const trimmedKey = k.trim();
      if (trimmedKey && !trimmedKey.includes('\n') && !trimmedKey.includes('\r')) {
        result[trimmedKey] = v.replace(/[\r\n]+/g, ' ').trim();
      }
    }
  }
  return result;
}

export function parsePositiveNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val;
  }
  if (typeof val === 'string' && val.trim()) {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return undefined;
}

/**
 * Validates and normalizes a raw candidate object or direct audio URL.
 * Returns null if the URL is not a valid public HTTPS audio link or is already expired.
 */
export function normalizeAudioCandidate(
  input: RawCandidateInput | string,
  nowMs: number = Date.now(),
  requireAudioIndicator: boolean = false
): AudioCandidate | null {
  const rawObj: RawCandidateInput =
    typeof input === 'string' ? { url: input } : input;

  if (!isSafePublicHttpsUrl(rawObj.url)) {
    return null;
  }

  const cleanUrl = rawObj.url.trim();
  const detectedFormat = detectAudioFormatFromUrl(cleanUrl);
  const rawMime = typeof rawObj.mimeType === 'string' ? rawObj.mimeType.trim() : undefined;
  const formatFromMime = mimeTypeToFormat(rawMime);
  const resolvedFormat = detectedFormat ?? formatFromMime;

  if (requireAudioIndicator && !detectedFormat && !(rawMime && rawMime.toLowerCase().startsWith('audio/'))) {
    return null;
  }

  // If neither URL extension nor MIME indicates an audio format, reject when checking direct URLs
  if (!resolvedFormat && !(rawMime && rawMime.toLowerCase().startsWith('audio/'))) {
    return null;
  }

  const expiresAt =
    normalizeTimestampMs(rawObj.expiresAt) ?? extractExpiresAtFromUrl(cleanUrl);
  if (expiresAt !== undefined && expiresAt <= nowMs) {
    return null;
  }

  const mimeType = formatToMimeType(resolvedFormat, rawMime);
  const bitrate = parsePositiveNumber(rawObj.bitrate);
  const durationSeconds = parsePositiveNumber(rawObj.durationSeconds);

  return {
    url: cleanUrl,
    mimeType,
    bitrate,
    headers: sanitizeHeaders(rawObj.headers),
    durationSeconds,
    expiresAt,
    format: resolvedFormat,
  };
}

/**
 * Deduplicates and ranks candidates by preferred format order first, then highest bitrate.
 */
export function rankAndDedupeCandidates(
  candidates: AudioCandidate[],
  preferredFormats: AudioFormat[],
  nowMs: number = Date.now()
): AudioCandidate[] {
  const seen = new Map<string, AudioCandidate>();
  for (const c of candidates) {
    if (!isSafePublicHttpsUrl(c.url)) continue;
    if (c.expiresAt !== undefined && c.expiresAt <= nowMs) continue;

    const existing = seen.get(c.url);
    if (!existing) {
      seen.set(c.url, c);
    } else if ((c.bitrate ?? 0) > (existing.bitrate ?? 0)) {
      seen.set(c.url, c);
    }
  }

  const list = Array.from(seen.values());
  list.sort((a, b) => {
    const aFmt = a.format ?? mimeTypeToFormat(a.mimeType);
    const bFmt = b.format ?? mimeTypeToFormat(b.mimeType);
    const aIdx = aFmt ? preferredFormats.indexOf(aFmt) : -1;
    const bIdx = bFmt ? preferredFormats.indexOf(bFmt) : -1;

    const aRank = aIdx === -1 ? Number.MAX_SAFE_INTEGER : aIdx;
    const bRank = bIdx === -1 ? Number.MAX_SAFE_INTEGER : bIdx;

    if (aRank !== bRank) return aRank - bRank;
    return (b.bitrate ?? 0) - (a.bitrate ?? 0);
  });

  return list;
}
