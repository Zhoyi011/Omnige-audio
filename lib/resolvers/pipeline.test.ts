import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildResolveRequestFromSearchParams,
  resolveAudio,
} from './pipeline';
import { ResolverAdapter } from './types';
import { UpstreamResolverError } from './upstream-adapter';
import {
  extractExpiresAtFromUrl,
  isSafePublicHttpsUrl,
  normalizeAudioCandidate,
} from './validation';

const FIXED_NOW_MS = 1_750_000_000_000;

test('isSafePublicHttpsUrl blocks non-https, credentials, and private/metadata hosts', () => {
  assert.equal(isSafePublicHttpsUrl('https://cdn.example.com/track.m4a'), true);
  assert.equal(isSafePublicHttpsUrl('http://cdn.example.com/track.m4a'), false);
  assert.equal(isSafePublicHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafePublicHttpsUrl('https://user:pass@example.com/a.mp3'), false);
  assert.equal(isSafePublicHttpsUrl('https://localhost/a.mp3'), false);
  assert.equal(isSafePublicHttpsUrl('https://127.0.0.1/a.mp3'), false);
  assert.equal(isSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePublicHttpsUrl('https://10.0.0.5/a.mp3'), false);
  assert.equal(isSafePublicHttpsUrl('https://192.168.1.10/a.mp3'), false);
  assert.equal(isSafePublicHttpsUrl('https://172.16.0.1/a.mp3'), false);
  assert.equal(isSafePublicHttpsUrl('https://[::1]/a.mp3'), false);
});

test('extractExpiresAtFromUrl normalizes epoch seconds to milliseconds', () => {
  const url = 'https://cdn.example.com/audio.m4a?expire=1760000000&sig=abc';
  assert.equal(extractExpiresAtFromUrl(url), 1_760_000_000_000);
});

test('normalizeAudioCandidate rejects expired streams and non-audio URLs', () => {
  const expired = normalizeAudioCandidate(
    {
      url: 'https://cdn.example.com/stream.m4a',
      expiresAt: FIXED_NOW_MS - 1000,
    },
    FIXED_NOW_MS
  );
  assert.equal(expired, null);

  const valid = normalizeAudioCandidate(
    {
      url: 'https://cdn.example.com/stream.opus',
      bitrate: 160,
      expiresAt: FIXED_NOW_MS + 60_000,
    },
    FIXED_NOW_MS
  );
  assert.ok(valid);
  assert.equal(valid.mimeType, 'audio/opus');
  assert.equal(valid.bitrate, 160);
});

test('resolveAudio resolves direct HTTPS audio URLs immediately', async () => {
  const outcome = await resolveAudio(
    {
      url: 'https://media.example.com/tracks/demo.m4a?expire=1760000000',
      platform: 'direct',
      title: 'Demo Track',
      preferFormats: ['m4a', 'mp3'],
    },
    { nowMs: FIXED_NOW_MS }
  );

  assert.equal(outcome.ok, true);
  assert.equal(outcome.status, 200);
  if ('audioUrl' in outcome.body) {
    assert.equal(
      outcome.body.audioUrl,
      'https://media.example.com/tracks/demo.m4a?expire=1760000000'
    );
    assert.equal(outcome.body.mimeType, 'audio/mp4');
    assert.equal(outcome.body.expiresAt, 1_760_000_000_000);
    assert.deepEqual(outcome.body.headers, {});
    assert.equal(outcome.body.candidates.length, 1);
  }
});

test('resolveAudio filters invalid candidates and ranks by preferFormats and bitrate', async () => {
  const outcome = await resolveAudio(
    {
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      preferFormats: ['opus', 'm4a', 'mp3'],
      candidates: [
        { url: 'http://insecure.example.com/song.opus', bitrate: 320 },
        {
          url: 'https://cdn.example.com/expired.opus',
          bitrate: 256,
          expiresAt: FIXED_NOW_MS - 5000,
        },
        { url: 'https://cdn.example.com/low.m4a', bitrate: 96 },
        { url: 'https://cdn.example.com/high.opus', bitrate: 160 },
        { url: 'https://cdn.example.com/low.opus', bitrate: 96 },
      ],
    },
    { nowMs: FIXED_NOW_MS }
  );

  assert.equal(outcome.ok, true);
  assert.equal(outcome.status, 200);
  if ('audioUrl' in outcome.body) {
    assert.equal(outcome.body.audioUrl, 'https://cdn.example.com/high.opus');
    assert.equal(outcome.body.mimeType, 'audio/opus');
    assert.equal(outcome.body.candidates.length, 3);
    assert.equal(outcome.body.candidates[0].url, 'https://cdn.example.com/high.opus');
    assert.equal(outcome.body.candidates[1].url, 'https://cdn.example.com/low.opus');
    assert.equal(outcome.body.candidates[2].url, 'https://cdn.example.com/low.m4a');
  }
});

test('resolveAudio returns structured 400 and 404 JSON errors cleanly', async () => {
  const emptyOutcome = await resolveAudio({}, { nowMs: FIXED_NOW_MS });
  assert.equal(emptyOutcome.ok, false);
  assert.equal(emptyOutcome.status, 400);
  if ('error' in emptyOutcome.body) {
    assert.equal(emptyOutcome.body.error, 'invalid_request');
  }

  const badUrlOutcome = await resolveAudio(
    { url: 'http://example.com/song.mp3' },
    { nowMs: FIXED_NOW_MS }
  );
  assert.equal(badUrlOutcome.ok, false);
  assert.equal(badUrlOutcome.status, 400);
  if ('error' in badUrlOutcome.body) {
    assert.equal(badUrlOutcome.body.error, 'invalid_url');
  }

  const noStreamOutcome = await resolveAudio(
    {
      url: 'https://youtube.com/watch?v=abc123',
      platform: 'youtube',
    },
    { nowMs: FIXED_NOW_MS, adapters: [] }
  );
  assert.equal(noStreamOutcome.ok, false);
  assert.equal(noStreamOutcome.status, 404);
  if ('error' in noStreamOutcome.body) {
    assert.equal(noStreamOutcome.body.error, 'no_audio_stream');
  }
});

test('resolveAudio falls back cleanly to secondary adapter when primary throws', async () => {
  const failingPrimary: ResolverAdapter = {
    name: 'failing-primary',
    description: 'Fails',
    isEnabled: () => true,
    async resolve() {
      throw new UpstreamResolverError('Primary timed out', 502);
    },
  };

  const healthyFallback: ResolverAdapter = {
    name: 'healthy-fallback',
    description: 'Succeeds',
    isEnabled: () => true,
    async resolve() {
      return {
        source: 'healthy-fallback',
        durationSeconds: 215,
        expiresAt: FIXED_NOW_MS + 3600_000,
        candidates: [
          {
            url: 'https://fallback.example.com/audio.aac',
            mimeType: 'audio/aac',
            bitrate: 128,
            headers: { 'X-Stream-Source': 'fallback' },
          },
        ],
      };
    },
  };

  const outcome = await resolveAudio(
    { url: 'https://youtube.com/watch?v=abc123', platform: 'youtube' },
    { adapters: [failingPrimary, healthyFallback], nowMs: FIXED_NOW_MS }
  );

  assert.equal(outcome.ok, true);
  assert.equal(outcome.status, 200);
  if ('audioUrl' in outcome.body) {
    assert.equal(outcome.body.audioUrl, 'https://fallback.example.com/audio.aac');
    assert.equal(outcome.body.durationSeconds, 215);
    assert.equal(outcome.body.headers['X-Stream-Source'], 'fallback');
  }
});

test('buildResolveRequestFromSearchParams parses GET query parameters', () => {
  const params = new URLSearchParams(
    'url=https%3A%2F%2Fexample.com%2Fsong.mp3&platform=youtube&id=123&title=Song&artist=Artist&preferFormats=m4a,opus'
  );
  const parsed = buildResolveRequestFromSearchParams(params);
  assert.equal(parsed.url, 'https://example.com/song.mp3');
  assert.equal(parsed.platform, 'youtube');
  assert.equal(parsed.id, '123');
  assert.equal(parsed.title, 'Song');
  assert.equal(parsed.artist, 'Artist');
  assert.deepEqual(parsed.preferFormats, ['m4a', 'opus']);
});
