import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  Image as ImageIcon,
  Loader2,
  MonitorCheck,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  getAuthDebugLog,
  isEmbeddedInIframe,
  testFirestoreConnection,
  validateFirebaseConfig,
  type AuthDebugEntry,
} from '../lib/firebase';
import { BrandLogo } from './BrandLogo';
import { useOnlineStatus } from './PWAInstallButton';

interface SystemDiagnosticsProps {
  user: User | null;
  reportsCount: number;
  chunksCount: number;
  notesCount: number;
}

interface HealthState {
  ok: boolean;
  geminiConfigured?: boolean;
  time?: string;
  error?: string;
}

interface SecurityState {
  ok: boolean;
  rateLimitPerMin?: number;
  ssrfGuardEnabled?: boolean;
  cspEnabled?: boolean;
  geminiKeyServerOnly?: boolean;
  googleSignInConfigured?: boolean;
  error?: string;
}

interface FileCheckResult {
  ok: boolean;
  sanitizedFilename?: string;
  extension?: string;
  mimeType?: string;
  sizeBytes?: number;
  signatureCheck?: string;
  error?: string;
}

interface AssetCheck {
  path: string;
  ok: boolean;
  status: number;
}

interface GeminiUsageSnapshot {
  defaultModel?: string;
  recommendedLightModel?: string;
  modelBreakers?: Record<string, { open: boolean; remainingSeconds: number; reason: string | null; trips: number }>;
  caches?: {
    geminiInteractions?: { size: number; hits: number; misses: number; coalesced: number };
    geminiEmbeddings?: { size: number; hits: number; misses: number; coalesced: number };
  };
  usage?: {
    trackingSince?: string;
    totals?: {
      requests: number;
      successes: number;
      cacheHits: number;
      coalesced: number;
      retries: number;
      errors: number;
      rateLimits429: number;
      dailyQuotaTrips: number;
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
    };
    byModel?: Array<{
      model: string;
      requests: number;
      successes: number;
      cacheHits: number;
      rateLimits429: number;
      totalTokens: number;
      lastError?: { code: string; quotaType?: string; quotaId?: string; message: string; at: string } | null;
    }>;
  };
}

const BRAND_ASSETS = [
  '/favicon.svg',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/branding/logo-full.svg',
];

function detectWebGL(): { available: boolean; detail: string } {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return { available: false, detail: 'WebGL unavailable (2D canvas fallback active)' };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'WebGL context active';
    const isSoftware = /swiftshader|llvmpipe|software/i.test(renderer);
    return {
      available: true,
      detail: `${renderer.slice(0, 72)}${isSoftware ? ' (Software GL)' : ''}`,
    };
  } catch {
    return { available: false, detail: 'WebGL probe failed (2D fallback active)' };
  }
}

export const SystemDiagnostics: React.FC<SystemDiagnosticsProps> = ({
  user,
  reportsCount,
  chunksCount,
  notesCount,
}) => {
  const online = useOnlineStatus();
  const [checking, setChecking] = useState(false);
  const [health, setHealth] = useState<HealthState | null>(null);
  const [firestoreOk, setFirestoreOk] = useState<boolean | null>(null);
  const [firestoreNote, setFirestoreNote] = useState('');
  const [sec, setSec] = useState<SecurityState | null>(null);
  const [assets, setAssets] = useState<AssetCheck[]>([]);
  const [geminiUsage, setGeminiUsage] = useState<GeminiUsageSnapshot | null>(null);
  const [authLogs, setAuthLogs] = useState<AuthDebugEntry[]>([]);
  const [fileBusy, setFileBusy] = useState(false);
  const [fileResult, setFileResult] = useState<FileCheckResult | null>(null);

  const fbConfig = useMemo(() => validateFirebaseConfig(), []);
  const webgl = useMemo(() => (typeof window !== 'undefined' ? detectWebGL() : { available: false, detail: 'SSR' }), []);
  const embedded = useMemo(() => isEmbeddedInIframe(), []);
  const currentHref = typeof window !== 'undefined' ? window.location.href : '/';

  const runDiagnostics = useCallback(async () => {
    setChecking(true);
    try {
      const [healthRes, secRes, fsRes, quotaRes, assetResults] = await Promise.allSettled([
        fetch('/api/health').then((r) => r.json()),
        fetch('/api/security/status').then((r) => r.json()),
        testFirestoreConnection(),
        fetch('/api/rate-limit/status').then((r) => r.json()),
        Promise.all(
          BRAND_ASSETS.map(async (path) => {
            try {
              const r = await fetch(path, { method: 'HEAD' });
              return { path, ok: r.ok, status: r.status };
            } catch {
              return { path, ok: false, status: 0 };
            }
          })
        ),
      ]);

      if (healthRes.status === 'fulfilled') {
        setHealth({ ok: Boolean(healthRes.value.ok), ...healthRes.value });
      } else {
        setHealth({ ok: false, error: 'Health endpoint unreachable.' });
      }

      if (secRes.status === 'fulfilled') {
        const d = secRes.value;
        setSec({
          ok: true,
          rateLimitPerMin: typeof d.rateLimitPerMin === 'number' ? d.rateLimitPerMin : undefined,
          ssrfGuardEnabled: Boolean(d.ssrfGuardEnabled),
          cspEnabled: Boolean(d.cspEnabled),
          geminiKeyServerOnly: Boolean(d.geminiKeyServerOnly),
          googleSignInConfigured: Boolean(d.googleSignInConfigured),
        });
      } else {
        setSec({ ok: false, error: 'Security status unreachable.' });
      }

      if (fsRes.status === 'fulfilled') {
        setFirestoreOk(fsRes.value.status === 'connected');
        setFirestoreNote(fsRes.value.detail);
      } else {
        setFirestoreOk(false);
        setFirestoreNote('Connection check failed.');
      }

      if (quotaRes.status === 'fulfilled' && quotaRes.value?.gemini) {
        setGeminiUsage(quotaRes.value.gemini as GeminiUsageSnapshot);
      }

      if (assetResults.status === 'fulfilled') {
        setAssets(assetResults.value);
      }

      setAuthLogs(getAuthDebugLog());
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runDiagnostics();
  }, [runDiagnostics]);

  const handleValidateFile = async (file: File | undefined) => {
    if (!file) return;
    setFileBusy(true);
    setFileResult(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/security/validate-file', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      setFileResult({
        ok: Boolean(data.ok),
        sanitizedFilename: data.sanitizedFilename,
        extension: data.extension,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
        signatureCheck: data.signatureCheck,
        error: data.error,
      });
    } catch {
      setFileResult({ ok: false, error: 'Failed to contact file validation endpoint.' });
    } finally {
      setFileBusy(false);
    }
  };

  const StatusBadge = ({ ok }: { ok: boolean | null }) => {
    if (ok === null) return <span className="text-xs text-slate-400">Checking...</span>;
    return ok ? (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5" /> OK
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
        <XCircle className="w-3.5 h-3.5" /> Issue
      </span>
    );
  };

  const assetsAllOk = assets.length > 0 && assets.every((a) => a.ok);

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Activity className="w-5 h-5 text-cyan-500" />
              System Diagnostics &amp; Health Checks
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Live server, Firestore, Firebase Auth readiness, WebGL 3D support, branding asset verification, and magic-byte file validation.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runDiagnostics()}
            disabled={checking}
            className="btn-aurora inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium disabled:opacity-60"
          >
            {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Re-run Checks
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium">Network Status</span>
              {online ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                  <Wifi className="w-3.5 h-3.5" /> Online
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                  <WifiOff className="w-3.5 h-3.5" /> Offline
                </span>
              )}
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              {online ? 'Live API calls and cloud sync are available.' : 'Using local IndexedDB cache.'}
            </p>
          </div>

          <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium">Express API Server</span>
              <StatusBadge ok={health ? health.ok : null} />
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              {health?.ok
                ? `Gemini proxy: ${health.geminiConfigured ? 'Configured' : 'Not set'}`
                : health?.error || 'Checking /api/health...'}
            </p>
          </div>

          <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium">Firestore Database</span>
              <StatusBadge ok={firestoreOk} />
            </div>
            <p className="text-slate-500 dark:text-slate-400 truncate" title={firestoreNote}>
              {firestoreNote || 'Testing connection...'}
            </p>
          </div>

          <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium">Firebase Initialization</span>
              <StatusBadge ok={fbConfig.ok} />
            </div>
            <p className="text-slate-500 dark:text-slate-400 truncate" title={fbConfig.authDomain}>
              Project: {fbConfig.projectId} · OAuth client: {fbConfig.hasOAuthClientId ? 'Yes' : 'No'}
            </p>
            <p className="text-[11px] font-mono text-slate-400 truncate">
              {embedded ? 'Context: Embedded iframe' : 'Context: Standalone tab'}
            </p>
          </div>

          <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium">Authentication State</span>
              <span className="font-mono text-[11px] text-cyan-700 dark:text-cyan-400">
                {user ? (user.emailVerified ? 'Verified' : 'Unverified') : 'Guest'}
              </span>
            </div>
            <p className="text-slate-500 dark:text-slate-400 truncate">
              {user ? user.email || user.uid : 'Isolated local guest mode active.'}
            </p>
            {embedded && (
              <a
                href={currentHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-cyan-600 dark:text-cyan-400 hover:underline"
              >
                <ExternalLink className="w-3 h-3" /> Test Google Sign-In in standalone tab
              </a>
            )}
          </div>

          <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium">Security Middleware</span>
              <StatusBadge ok={sec ? sec.ok : null} />
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              {sec?.ok
                ? `${sec.rateLimitPerMin ?? 90} req/min/IP · SSRF: ${sec.ssrfGuardEnabled ? 'On' : 'Off'} · CSP: ${sec.cspEnabled ? 'On' : 'Off'}`
                : sec?.error || 'Checking...'}
            </p>
          </div>

          <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium inline-flex items-center gap-1.5">
                <MonitorCheck className="w-3.5 h-3.5 text-cyan-500" /> WebGL 3D Engine
              </span>
              <StatusBadge ok={webgl.available} />
            </div>
            <p className="text-slate-500 dark:text-slate-400 truncate" title={webgl.detail}>
              {webgl.detail}
            </p>
          </div>

          <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-violet-500" /> Brand Logo Assets
              </span>
              <StatusBadge ok={assets.length ? assetsAllOk : null} />
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              {assets.length
                ? `${assets.filter((a) => a.ok).length}/${assets.length} icons & SVGs returned HTTP 200`
                : 'Verifying assets...'}
            </p>
          </div>

          <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium">Local Workspace</span>
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">IndexedDB</span>
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              {reportsCount} reports · {chunksCount} chunks · {notesCount} notes
            </p>
          </div>
        </div>
      </section>

      {geminiUsage?.usage?.totals && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Gemini API Consumption &amp; Quota Status
              </h2>
              <p className="text-slate-500 dark:text-slate-400">
                Real server-side counts since restart (lightweight tasks route to{' '}
                <span className="font-mono">{geminiUsage.recommendedLightModel || 'gemini-3.5-flash-lite'}</span>;
                default synthesis uses <span className="font-mono">{geminiUsage.defaultModel || 'gemini-helium'}</span>).
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {geminiUsage.usage.totals.totalTokens.toLocaleString()} tokens
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              ['Upstream Calls', geminiUsage.usage.totals.requests],
              ['Cache Hits', geminiUsage.usage.totals.cacheHits],
              ['Coalesced', geminiUsage.usage.totals.coalesced],
              ['Retries', geminiUsage.usage.totals.retries],
              ['HTTP 429s', geminiUsage.usage.totals.rateLimits429],
              ['Quota Trips', geminiUsage.usage.totals.dailyQuotaTrips],
            ].map(([label, val]) => (
              <div key={String(label)} className="p-3 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
                <div className="text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {Number(val).toLocaleString()}
                </div>
              </div>
            ))}
          </div>

          {geminiUsage.modelBreakers && Object.keys(geminiUsage.modelBreakers).length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold text-amber-700 dark:text-amber-300">Model Circuit Breakers</div>
              {Object.entries(geminiUsage.modelBreakers).map(([m, b]) => (
                <div
                  key={m}
                  className="px-3 py-2 rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200 flex flex-wrap justify-between gap-2"
                >
                  <span className="font-mono font-semibold">{m}</span>
                  <span>
                    {b.open ? `Paused (${b.remainingSeconds}s remaining)` : `Recovered (${b.trips} prior trip)`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {geminiUsage.usage.byModel && geminiUsage.usage.byModel.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/60 dark:border-slate-700/50 text-slate-500 dark:text-slate-400">
                    <th className="py-1.5 pr-3 font-medium">Model</th>
                    <th className="py-1.5 pr-3 font-medium text-right">Calls</th>
                    <th className="py-1.5 pr-3 font-medium text-right">Cache</th>
                    <th className="py-1.5 pr-3 font-medium text-right">429s</th>
                    <th className="py-1.5 pr-3 font-medium text-right">Tokens</th>
                    <th className="py-1.5 font-medium">Last Issue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/40 dark:divide-slate-800/60 font-mono text-[11px]">
                  {geminiUsage.usage.byModel.map((m) => (
                    <tr key={m.model}>
                      <td className="py-1.5 pr-3 text-slate-800 dark:text-slate-200">{m.model}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{m.requests}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{m.cacheHits}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{m.rateLimits429}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{m.totalTokens.toLocaleString()}</td>
                      <td className="py-1.5 text-slate-500 dark:text-slate-400 truncate max-w-[260px]" title={m.lastError?.message || ''}>
                        {m.lastError ? `${m.lastError.code}${m.lastError.quotaId ? ` (${m.lastError.quotaId})` : ''}` : 'None'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <div className="grid lg:grid-cols-2 gap-5">
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Brand Assets &amp; Preview</h2>
            <BrandLogo variant="horizontal" size={26} />
          </div>
          <div className="space-y-1.5 font-mono text-[11px]">
            {assets.map((a) => (
              <div key={a.path} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg glass-subtle">
                <span className="truncate">{a.path}</span>
                <span className={a.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                  HTTP {a.status}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sanitized Auth Event Log</h2>
          <p className="text-slate-500 dark:text-slate-400">
            Logs event types and Firebase error codes only — never emails, passwords, tokens, or API keys.
          </p>
          {authLogs.length === 0 ? (
            <div className="p-4 rounded-xl glass-subtle text-slate-500">No auth events recorded yet in this session.</div>
          ) : (
            <div className="max-h-48 overflow-y-auto space-y-1.5 font-mono text-[10.5px]">
              {authLogs.map((entry, idx) => (
                <div key={`${entry.timestamp}-${idx}`} className="px-3 py-1.5 rounded-lg glass-subtle flex flex-wrap justify-between gap-1">
                  <span className="font-semibold text-cyan-700 dark:text-cyan-400">{entry.event}</span>
                  <span className="text-slate-500">
                    {entry.code ? `${entry.code} · ` : ''}
                    {entry.note || ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <FileSearch className="w-5 h-5 text-violet-500" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Magic-Byte File Signature Validator</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Uploads a temporary buffer for header signature verification (PDF, DOCX/XLSX ZIP, PNG, JPEG, and allowlisted text/media). No file payload is stored.
            </p>
          </div>
        </div>

        <label className="flex items-center justify-center gap-2 px-4 py-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 glass-subtle cursor-pointer hover:border-cyan-500/60 transition-colors text-xs text-slate-600 dark:text-slate-300">
          {fileBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 text-cyan-500" />}
          <span>{fileBusy ? 'Validating header bytes...' : 'Select a local file to verify its true signature'}</span>
          <input
            type="file"
            className="hidden"
            onChange={(e) => {
              void handleValidateFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>

        {fileResult && (
          <div
            className={`p-3.5 rounded-xl border text-xs space-y-1 ${
              fileResult.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200'
            }`}
          >
            <div className="font-semibold">
              {fileResult.ok ? 'File signature passed validation.' : 'File rejected by validator.'}
            </div>
            {(fileResult.signatureCheck || fileResult.error) && (
              <div>{fileResult.signatureCheck || fileResult.error}</div>
            )}
            <div className="font-mono text-[11px] opacity-85">
              {fileResult.sanitizedFilename ? `Name: ${fileResult.sanitizedFilename}` : ''}
              {fileResult.mimeType ? ` · MIME: ${fileResult.mimeType}` : ''}
              {typeof fileResult.sizeBytes === 'number' ? ` · Size: ${(fileResult.sizeBytes / 1024).toFixed(1)} KB` : ''}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
