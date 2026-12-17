export type AudioFormat = 'm4a' | 'mp3' | 'aac' | 'ogg' | 'opus' | 'wav' | 'flac';

export interface AudioCandidate {
  url: string;
  mimeType: string;
  bitrate?: number;
  headers: Record<string, string>;
  durationSeconds?: number;
  expiresAt?: number;
  format?: AudioFormat;
}

export interface ResolveRequest {
  url?: string;
  platform?: string;
  id?: string;
  title?: string;
  artist?: string;
  preferFormats?: string[];
  candidates?: RawCandidateInput[];
}

export interface RawCandidateInput {
  url?: unknown;
  mimeType?: unknown;
  bitrate?: unknown;
  headers?: unknown;
  durationSeconds?: unknown;
  expiresAt?: unknown;
}

export interface ResolveSuccessResponse {
  audioUrl: string;
  mimeType: string;
  durationSeconds?: number;
  expiresAt?: number;
  headers: Record<string, string>;
  candidates: Array<{
    url: string;
    mimeType: string;
    bitrate?: number;
    headers: Record<string, string>;
  }>;
}

export interface ResolveErrorResponse {
  error:
    | 'invalid_request'
    | 'invalid_json'
    | 'invalid_url'
    | 'no_audio_stream'
    | 'upstream_error'
    | 'internal_error';
  message: string;
}

export interface AdapterContext {
  request: ResolveRequest;
  preferredFormats: AudioFormat[];
  nowMs: number;
}

export interface AdapterOutput {
  candidates: AudioCandidate[];
  durationSeconds?: number;
  expiresAt?: number;
  source: string;
}

export interface ResolverAdapter {
  name: string;
  description: string;
  isEnabled: () => boolean;
  resolve: (ctx: AdapterContext) => Promise<AdapterOutput | null>;
}
