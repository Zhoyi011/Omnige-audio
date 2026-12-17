'use client';

import { useCallback, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Play,
  RefreshCw,
  Server,
  Terminal,
} from 'lucide-react';

export interface AdapterStatusItem {
  name: string;
  description: string;
  enabled: boolean;
}

interface HealthState {
  ok: boolean;
  service: string;
  timestamp: string;
  adapters: AdapterStatusItem[];
  httpStatus?: number;
}

interface CandidateItem {
  url: string;
  mimeType: string;
  bitrate?: number;
  headers: Record<string, string>;
}

interface ResolveResultState {
  httpStatus: number;
  latencyMs: number;
  body: Record<string, unknown>;
  ok: boolean;
}

interface ResolverConsoleProps {
  initialAdapters: AdapterStatusItem[];
}

const ALL_FORMATS = ['m4a', 'mp3', 'aac', 'ogg', 'opus'] as const;

const PRESETS = [
  {
    id: 'direct-m4a',
    label: 'Direct M4A',
    url: 'https://cdn.example.com/audio/sample-track.m4a?expire=1893456000',
    platform: 'direct',
    trackId: 'trk_1024',
    title: 'Midnight Horizon',
    artist: 'Studio Ensemble',
    preferFormats: ['m4a', 'mp3', 'aac', 'ogg', 'opus'],
    candidatesJson: '',
  },
  {
    id: 'multi-candidate',
    label: 'Rank Candidates',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    platform: 'youtube',
    trackId: 'dQw4w9WgXcQ',
    title: 'Ranked Stream Test',
    artist: 'Demo Artist',
    preferFormats: ['opus', 'm4a', 'mp3'],
    candidatesJson: JSON.stringify(
      [
        { url: 'http://insecure.example.com/drop-me.mp3', bitrate: 320 },
        { url: 'https://cdn.example.com/low-quality.m4a', bitrate: 96 },
        { url: 'https://cdn.example.com/preferred-stream.opus', bitrate: 160 },
      ],
      null,
      2
    ),
  },
  {
    id: 'unresolvable',
    label: 'Fallback 404 Case',
    url: 'https://www.youtube.com/watch?v=unconfigured',
    platform: 'youtube',
    trackId: 'unconfigured',
    title: 'WebView Fallback Track',
    artist: 'Unknown',
    preferFormats: ['m4a', 'mp3'],
    candidatesJson: '',
  },
];

export default function ResolverConsole({
  initialAdapters,
}: ResolverConsoleProps) {
  const [method, setMethod] = useState<'POST' | 'GET'>('POST');
  const [url, setUrl] = useState(PRESETS[0].url);
  const [platform, setPlatform] = useState(PRESETS[0].platform);
  const [trackId, setTrackId] = useState(PRESETS[0].trackId);
  const [title, setTitle] = useState(PRESETS[0].title);
  const [artist, setArtist] = useState(PRESETS[0].artist);
  const [preferFormats, setPreferFormats] = useState<string[]>(
    PRESETS[0].preferFormats
  );
  const [candidatesJson, setCandidatesJson] = useState('');

  const [isResolving, setIsResolving] = useState(false);
  const [result, setResult] = useState<ResolveResultState | null>(null);

  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [health, setHealth] = useState<HealthState>({
    ok: true,
    service: 'audio-resolver',
    timestamp: '',
    adapters: initialAdapters,
  });

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }, []);

  const applyPreset = (presetId: string) => {
    const found = PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setUrl(found.url);
    setPlatform(found.platform);
    setTrackId(found.trackId);
    setTitle(found.title);
    setArtist(found.artist);
    setPreferFormats([...found.preferFormats]);
    setCandidatesJson(found.candidatesJson);
    if (found.candidatesJson && method === 'GET') {
      setMethod('POST');
    }
  };

  const toggleFormat = (fmt: string) => {
    setPreferFormats((prev) =>
      prev.includes(fmt) ? prev.filter((item) => item !== fmt) : [...prev, fmt]
    );
  };

  const checkHealth = async () => {
    setIsCheckingHealth(true);
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const data = await res.json();
      setHealth({
        ok: Boolean(data.ok),
        service: String(data.service ?? 'audio-resolver'),
        timestamp: String(data.timestamp ?? ''),
        adapters: Array.isArray(data.adapters) ? data.adapters : initialAdapters,
        httpStatus: res.status,
      });
    } catch {
      setHealth((prev) => ({
        ...prev,
        ok: false,
        httpStatus: 500,
      }));
    } finally {
      setIsCheckingHealth(false);
    }
  };

  const getQueryPath = useMemo(() => {
    const params = new URLSearchParams();
    if (url.trim()) params.set('url', url.trim());
    if (platform.trim()) params.set('platform', platform.trim());
    if (trackId.trim()) params.set('id', trackId.trim());
    if (title.trim()) params.set('title', title.trim());
    if (artist.trim()) params.set('artist', artist.trim());
    if (preferFormats.length > 0) {
      params.set('preferFormats', preferFormats.join(','));
    }
    const qs = params.toString();
    return qs ? `/api/resolve?${qs}` : '/api/resolve';
  }, [url, platform, trackId, title, artist, preferFormats]);

  const requestBodyPayload = useMemo(() => {
    const payload: Record<string, unknown> = {};
    if (url.trim()) payload.url = url.trim();
    if (platform.trim()) payload.platform = platform.trim();
    if (trackId.trim()) payload.id = trackId.trim();
    if (title.trim()) payload.title = title.trim();
    if (artist.trim()) payload.artist = artist.trim();
    if (preferFormats.length > 0) payload.preferFormats = preferFormats;
    if (candidatesJson.trim()) {
      try {
        const parsed = JSON.parse(candidatesJson);
        if (Array.isArray(parsed)) {
          payload.candidates = parsed;
        }
      } catch {
        // Handled cleanly on submit
      }
    }
    return payload;
  }, [url, platform, trackId, title, artist, preferFormats, candidatesJson]);

  const curlSnippet = useMemo(() => {
    if (method === 'GET') {
      return `curl -i "http://localhost:3000${getQueryPath}"`;
    }
    const jsonString = JSON.stringify(requestBodyPayload, null, 2);
    return `curl -i -X POST http://localhost:3000/api/resolve \\\n  -H "Content-Type: application/json" \\\n  -d '${jsonString}'`;
  }, [method, getQueryPath, requestBodyPayload]);

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsResolving(true);

    const startedAt = performance.now();

    try {
      let res: Response;
      if (method === 'GET') {
        res = await fetch(getQueryPath, {
          method: 'GET',
          cache: 'no-store',
        });
      } else {
        let bodyToSend: Record<string, unknown> = { ...requestBodyPayload };
        if (candidatesJson.trim()) {
          try {
            const parsed = JSON.parse(candidatesJson);
            bodyToSend.candidates = parsed;
          } catch {
            setResult({
              httpStatus: 400,
              latencyMs: Math.round(performance.now() - startedAt),
              ok: false,
              body: {
                error: 'invalid_json',
                message: 'Candidates field must be a valid JSON array.',
              },
            });
            setIsResolving(false);
            return;
          }
        }

        res = await fetch('/api/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyToSend),
          cache: 'no-store',
        });
      }

      const data = await res.json();
      setResult({
        httpStatus: res.status,
        latencyMs: Math.round(performance.now() - startedAt),
        ok: res.ok,
        body: data,
      });
    } catch {
      setResult({
        httpStatus: 502,
        latencyMs: Math.round(performance.now() - startedAt),
        ok: false,
        body: {
          error: 'network_error',
          message: 'Failed to reach /api/resolve endpoint.',
        },
      });
    } finally {
      setIsResolving(false);
    }
  };

  const resolvedCandidates: CandidateItem[] =
    result && Array.isArray(result.body.candidates)
      ? (result.body.candidates as CandidateItem[])
      : [];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar: 3-zone contract */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1200px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Audio Resolver
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#console"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Console
            </a>
            <a
              href="#adapters"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Adapters
            </a>
            <a
              href="#contract"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              API Contract
            </a>
            <a
              href="#render"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Render Setup
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={checkHealth}
              disabled={isCheckingHealth}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isCheckingHealth ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isCheckingHealth ? 'Checking...' : 'Check Health'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-6 py-10 space-y-12">
        {/* Hero Overview & Live Health Summary */}
        <section className="space-y-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium text-slate-500">
              Next.js App Router Service · /api/resolve · Render Ready
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
              Direct Audio Stream Resolver Backend
            </h1>
            <p className="text-base text-slate-600 leading-relaxed">
              Validates HTTPS audio streams, ranks candidate bitrates by format
              preference, and routes non-direct track metadata through modular
              upstream adapters for mobile clients using{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                VITE_AUDIO_RESOLVER_ENDPOINT
              </code>
              .
            </p>
          </div>

          {/* 4-column summary strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">
                Health Endpoint
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                {health.ok ? (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-600 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className="w-4 h-4 text-red-600 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {health.ok ? '200 OK · healthy' : 'Error'}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono">
                GET /api/health
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">
                Resolve Methods
              </div>
              <div className="mt-1.5 font-mono text-sm font-semibold text-slate-900">
                GET · POST · OPTIONS
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono">
                /api/resolve
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">
                Active Adapters
              </div>
              <div className="mt-1.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {health.adapters.filter((a) => a.enabled).length} /{' '}
                {health.adapters.length} Enabled
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Direct stream always active
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">
                CORS Policy
              </div>
              <div className="mt-1.5 font-mono text-sm font-semibold text-slate-900">
                Cross-Origin Enabled
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Preflight 204 &amp; no-store
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Console */}
        <section id="console" className="space-y-4 scroll-mt-20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                01. Interactive Resolution Console
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Send real requests to <code className="font-mono text-xs">/api/resolve</code> and inspect the exact JSON contract.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Request Form */}
            <form
              onSubmit={handleResolveSubmit}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">
                    Request Builder
                  </span>
                  <div
                    role="group"
                    aria-label="HTTP Method"
                    className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
                  >
                    <button
                      type="button"
                      onClick={() => setMethod('POST')}
                      className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        method === 'POST'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      POST
                    </button>
                    <button
                      type="button"
                      onClick={() => setMethod('GET')}
                      className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        method === 'GET'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      GET
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="resolve-url"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Track or Stream URL (https://)
                  </label>
                  <input
                    id="resolve-url"
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://cdn.example.com/track.m4a"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="resolve-platform"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Platform
                    </label>
                    <input
                      id="resolve-platform"
                      type="text"
                      value={platform}
                      onChange={(e) => setPlatform(e.target.value)}
                      placeholder="youtube"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="resolve-id"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Track ID
                    </label>
                    <input
                      id="resolve-id"
                      type="text"
                      value={trackId}
                      onChange={(e) => setTrackId(e.target.value)}
                      placeholder="xxx"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="resolve-title"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Title
                    </label>
                    <input
                      id="resolve-title"
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Song Title"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="resolve-artist"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Artist
                    </label>
                    <input
                      id="resolve-artist"
                      type="text"
                      value={artist}
                      onChange={(e) => setArtist(e.target.value)}
                      placeholder="Artist Name"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-700 mb-1.5">
                    Preferred Formats (Priority Order)
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {ALL_FORMATS.map((fmt) => {
                      const active = preferFormats.includes(fmt);
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => toggleFormat(fmt)}
                          aria-pressed={active}
                          className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          .{fmt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {method === 'POST' && (
                  <div>
                    <label
                      htmlFor="resolve-candidates"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Optional Candidates JSON Array
                    </label>
                    <textarea
                      id="resolve-candidates"
                      rows={3}
                      value={candidatesJson}
                      onChange={(e) => setCandidatesJson(e.target.value)}
                      placeholder='[{"url": "https://cdn.example.com/a.mp3", "bitrate": 128}]'
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isResolving}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                {isResolving ? 'Resolving Stream...' : 'Resolve Audio'}
              </button>
            </form>

            {/* Right Response Inspector */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-slate-900">
                      Response Inspector
                    </span>
                    {result && (
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold tabular-nums ${
                          result.ok ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {result.ok ? (
                          <CheckCircle2
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertCircle
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                        )}
                        HTTP {result.httpStatus} · {result.latencyMs}ms
                      </span>
                    )}
                  </div>

                  {result && (
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'response-json',
                          JSON.stringify(result.body, null, 2)
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedKey === 'response-json' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {copiedKey === 'response-json' ? 'Copied' : 'Copy JSON'}
                    </button>
                  )}
                </div>

                {result ? (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-4"
                  >
                    <pre
                      data-testid="resolve-json-output"
                      className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-72 leading-relaxed"
                    >
                      {JSON.stringify(result.body, null, 2)}
                    </pre>

                    {resolvedCandidates.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-700">
                          Ranked Candidates ({resolvedCandidates.length})
                        </div>
                        <div className="border border-slate-200 rounded-lg overflow-hidden">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                              <tr>
                                <th className="px-3 py-2 font-medium">MIME</th>
                                <th className="px-3 py-2 font-medium">Stream URL</th>
                                <th className="px-3 py-2 font-medium text-right">
                                  Bitrate
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {resolvedCandidates.map((cand) => (
                                <tr key={cand.url} className="hover:bg-slate-50">
                                  <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">
                                    {cand.mimeType}
                                  </td>
                                  <td className="px-3 py-2 font-mono text-slate-600 truncate max-w-[260px]">
                                    {cand.url}
                                  </td>
                                  <td className="px-3 py-2 font-mono text-slate-700 text-right tabular-nums whitespace-nowrap">
                                    {cand.bitrate ? `${cand.bitrate} kbps` : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </motion.div>
                ) : (
                  <div className="py-12 px-4 border border-dashed border-slate-200 rounded-lg text-center space-y-2">
                    <Activity
                      className="w-6 h-6 text-slate-400 mx-auto"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium text-slate-700">
                      Ready to test /api/resolve
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Choose a preset or enter any track payload on the left and
                      click Resolve Audio to inspect the live response.
                    </p>
                  </div>
                )}
              </div>

              {/* Live cURL Snippet */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                    Equivalent cURL Request
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('curl-cmd', curlSnippet)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {copiedKey === 'curl-cmd' ? 'Copied' : 'Copy cURL'}
                  </button>
                </div>
                <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 overflow-x-auto max-h-40 overflow-y-auto">
                  {curlSnippet}
                </pre>
              </div>
            </div>
          </div>
        </section>

        {/* Adapter Architecture */}
        <section id="adapters" className="space-y-4 scroll-mt-20">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              02. Modular Resolver Pipeline
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Adapters execute sequentially under{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                lib/resolvers/
              </code>{' '}
              and return the first valid HTTPS audio stream.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[640px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Order</th>
                  <th className="px-5 py-3 font-medium">Adapter</th>
                  <th className="px-5 py-3 font-medium">Responsibility</th>
                  <th className="px-5 py-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {health.adapters.map((adapter, idx) => (
                  <tr key={adapter.name} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500 tabular-nums">
                      0{idx + 1}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {adapter.name}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 text-sm">
                      {adapter.description}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          adapter.enabled
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {adapter.enabled ? 'Enabled' : 'Standby (Env Unset)'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* API Contract Reference */}
        <section id="contract" className="space-y-4 scroll-mt-20">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              03. Strict API Contract
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Guaranteed response shape for mobile clients; failures return structured JSON so clients can fall back to embedded playback.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="text-xs font-semibold text-slate-900">
                HTTP 200 Success Response
              </div>
              <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`{
  "audioUrl": "https://example.com/stream.m4a",
  "mimeType": "audio/mp4",
  "durationSeconds": 240,
  "expiresAt": 1760000000000,
  "headers": {},
  "candidates": [
    {
      "url": "https://example.com/stream.m4a",
      "mimeType": "audio/mp4",
      "bitrate": 128,
      "headers": {}
    }
  ]
}`}
              </pre>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="text-xs font-semibold text-slate-900">
                HTTP 400 / 404 / 502 Error Response
              </div>
              <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`{
  "error": "no_audio_stream",
  "message": "No playable https:// direct audio stream could be resolved for the supplied input."
}`}
              </pre>
              <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`{
  "error": "invalid_url",
  "message": "The provided url must be a valid public https:// URL."
}`}
              </pre>
            </div>
          </div>
        </section>

        {/* Render Deployment Checklist */}
        <section id="render" className="space-y-4 scroll-mt-20">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              04. Render &amp; GitHub Secret Setup
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Deploy as a standard Node Web Service on Render and wire the live endpoint to your mobile build.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Render Build &amp; Start Commands
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Configure under Render Dashboard → Web Service → Settings
                </div>
              </div>
              <div className="font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                Build: npm install &amp;&amp; npm run build · Start: npm run start
              </div>
            </div>

            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Health Check Path
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Zero-downtime deployment verification on Render
                </div>
              </div>
              <div className="font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                /api/health
              </div>
            </div>

            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  GitHub Actions Secret
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Set in your mobile app repository Settings → Secrets and variables → Actions
                </div>
              </div>
              <div className="font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center gap-2 break-all">
                <Server className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                <span>VITE_AUDIO_RESOLVER_ENDPOINT=https://your-service.onrender.com/api/resolve</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Audio Stream Resolver · Next.js App Router Backend</span>
          <span className="font-mono">GET /api/health · POST /api/resolve</span>
        </div>
      </footer>
    </div>
  );
}
