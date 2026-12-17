import { AdapterContext, AdapterOutput, AudioCandidate, ResolverAdapter } from './types';
import { normalizeAudioCandidate, rankAndDedupeCandidates } from './validation';

/**
 * Direct-URL & Pre-supplied Candidates Adapter.
 * Checks whether the incoming `url` or `candidates` already contain valid,
 * non-expired HTTPS direct audio streams (.m4a, .mp3, .aac, .ogg, .opus, .wav, .flac).
 */
export const directAdapter: ResolverAdapter = {
  name: 'direct-stream',
  description: 'Validates and normalizes direct HTTPS audio URLs and pre-supplied candidates.',
  isEnabled: () => true,
  async resolve(ctx: AdapterContext): Promise<AdapterOutput | null> {
    const collected: AudioCandidate[] = [];

    if (ctx.request.url) {
      const directCandidate = normalizeAudioCandidate(
        { url: ctx.request.url },
        ctx.nowMs,
        true
      );
      if (directCandidate) {
        collected.push(directCandidate);
      }
    }

    if (Array.isArray(ctx.request.candidates)) {
      for (const raw of ctx.request.candidates) {
        if (!raw || typeof raw !== 'object') continue;
        const normalized = normalizeAudioCandidate(raw, ctx.nowMs, false);
        if (normalized) {
          collected.push(normalized);
        }
      }
    }

    const ranked = rankAndDedupeCandidates(collected, ctx.preferredFormats, ctx.nowMs);
    if (ranked.length === 0) {
      return null;
    }

    const primary = ranked[0];
    return {
      candidates: ranked,
      durationSeconds: primary.durationSeconds,
      expiresAt: primary.expiresAt,
      source: 'direct-stream',
    };
  },
};
