import { isProtectedResearchApiPath } from './researchApiPolicy.ts';

export type ClientRateLimitSource =
  | 'gemini_rate_limit'
  | 'gemini_daily_quota'
  | 'backend_rate_limit'
  | 'academic_rate_limit'
  | 'firebase_auth'
  | 'transient_upstream'
  | 'non_retryable';

export interface RateLimitNotification {
  id: string;
  source: ClientRateLimitSource;
  message: string;
  retryAfterSeconds?: number;
  expiresAt?: number;
  isDailyQuota: boolean;
  retryable: boolean;
  retrying?: boolean;
  attempt?: number;
  maxRetries?: number;
  timestamp: number;
  model?: string;
  project?: string;
  quotaType?: string;
  quotaId?: string;
  suggestedModel?: string;
  onRetry?: () => void;
}

type Listener = (note: RateLimitNotification | null) => void;

const listeners = new Set<Listener>();
let currentNotification: RateLimitNotification | null = null;
const activeControllers = new Set<AbortController>();
const inflightMap = new Map<string, Promise<Response>>();
const clientCache = new Map<string, { status: number; headers: [string, string][]; body: string; expiresAt: number }>();

let activeAiCalls = 0;
let lastAiStartMs = 0;
const aiWaitQueue: Array<() => void> = [];
let guardInstalled = false;

const CACHE_TTLS: Array<{ prefix: string; ttlMs: number }> = [
  { prefix: '/api/health', ttlMs: 30_000 },
  { prefix: '/api/settings/status', ttlMs: 120_000 },
  { prefix: '/api/academic/search', ttlMs: 10 * 60_000 },
  { prefix: '/api/citations/doi', ttlMs: 15 * 60_000 },
  { prefix: '/api/journals/search', ttlMs: 10 * 60_000 },
  { prefix: '/api/datasets/search', ttlMs: 10 * 60_000 },
];

const HEAVY_AI_PREFIXES = [
  '/api/academic/literature-review',
  '/api/nlp/analyze',
  '/api/rag/embed',
  '/api/rag/answer',
  '/api/data/ask',
  '/api/fact-check',
  '/api/translate',
  '/api/debate/run',
  '/api/graph/extract',
  '/api/slides/generate',
  '/api/study/generate',
  '/api/playground/compare',
  '/api/gaps/analyze',
  '/api/research-tool',
  '/api/voice/tts',
  '/api/voice/transcribe',
];

function emit() {
  for (const fn of listeners) fn(currentNotification);
}

export function subscribeRateLimitNotifications(listener: Listener): () => void {
  listeners.add(listener);
  listener(currentNotification);
  return () => listeners.delete(listener);
}

export function notifyRateLimit(input: Omit<RateLimitNotification, 'id' | 'timestamp'>) {
  const now = Date.now();
  currentNotification = {
    ...input,
    id: `rl_${now}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    expiresAt:
      input.retryAfterSeconds && input.retryAfterSeconds > 0
        ? now + input.retryAfterSeconds * 1000
        : currentNotification?.expiresAt,
  };
  emit();
}

export function dismissRateLimitNotification() {
  currentNotification = null;
  emit();
}

export function cancelAllActiveApiRequests() {
  for (const ctrl of Array.from(activeControllers)) {
    try {
      ctrl.abort();
    } catch {
      // ignore
    }
  }
  activeControllers.clear();
  while (aiWaitQueue.length > 0) {
    const next = aiWaitQueue.shift();
    next?.();
  }
  dismissRateLimitNotification();
}

function getCacheTtl(pathname: string): number {
  const hit = CACHE_TTLS.find((c) => pathname === c.prefix);
  return hit ? hit.ttlMs : 0;
}

function isHeavyAiEndpoint(pathname: string): boolean {
  return HEAVY_AI_PREFIXES.some((p) => pathname.startsWith(p));
}

function parseRetryAfterHeader(res: Response): number | undefined {
  const raw = res.headers.get('Retry-After');
  if (!raw) return undefined;
  if (/^\d+(\.\d+)?$/.test(raw.trim())) {
    const s = Number(raw.trim());
    return Number.isFinite(s) && s > 0 ? Math.min(120, Math.ceil(s)) : undefined;
  }
  const dt = Date.parse(raw);
  if (Number.isFinite(dt)) {
    const s = Math.ceil((dt - Date.now()) / 1000);
    return s > 0 ? Math.min(120, s) : undefined;
  }
  return undefined;
}

function computeClientBackoffMs(attempt: number, retryAfterSeconds?: number): number {
  const jitter = Math.random() * 500;
  if (retryAfterSeconds && retryAfterSeconds > 0) {
    return Math.min(30_000, Math.round(retryAfterSeconds * 1000 + jitter));
  }
  const exp = Math.min(16_000, 1400 * Math.pow(2, attempt));
  return Math.round(exp * (0.5 + Math.random() * 0.5));
}

function sleepAbortable(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(Object.assign(new Error('Request cancelled'), { name: 'AbortError' }));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(Object.assign(new Error('Request cancelled'), { name: 'AbortError' }));
    };
    const cleanup = () => signal?.removeEventListener('abort', onAbort);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function acquireAiSlot(signal?: AbortSignal | null): Promise<() => void> {
  const maxConcurrent = 1;
  const minSpacingMs = 500;
  if (activeAiCalls >= maxConcurrent) {
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(Object.assign(new Error('Request cancelled'), { name: 'AbortError' }));
        return;
      }
      const wake = () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      const onAbort = () => {
        const idx = aiWaitQueue.indexOf(wake);
        if (idx !== -1) aiWaitQueue.splice(idx, 1);
        reject(Object.assign(new Error('Request cancelled'), { name: 'AbortError' }));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      aiWaitQueue.push(wake);
    });
  }
  const elapsed = Date.now() - lastAiStartMs;
  if (elapsed < minSpacingMs) {
    await sleepAbortable(minSpacingMs - elapsed, signal);
  }
  activeAiCalls++;
  lastAiStartMs = Date.now();
  return () => {
    activeAiCalls = Math.max(0, activeAiCalls - 1);
    const next = aiWaitQueue.shift();
    next?.();
  };
}

function buildResponseFromCache(entry: { status: number; headers: [string, string][]; body: string }): Response {
  const headers = new Headers(entry.headers);
  headers.set('X-Client-Cache', 'HIT');
  return new Response(entry.body, { status: entry.status, headers });
}

function isSameOriginApiPath(input: RequestInfo | URL): string | null {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (raw.startsWith('/api/')) return raw.split('?')[0];
    if (typeof window !== 'undefined') {
      const parsed = new URL(raw, window.location.origin);
      if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
        return parsed.pathname;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function installRateLimitFetchGuard() {
  if (guardInstalled || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  guardInstalled = true;
  const nativeFetch = window.fetch.bind(window);

  const wrappedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const apiPath = isSameOriginApiPath(input);
    if (!apiPath) return nativeFetch(input, init);

    // Lazily load Firebase only when a signed-in user requests a protected API.
    // Never send credentials to a different origin, or put raw tokens in cache keys.
    let identityScope = 'public';
    const protectedRequest = isProtectedResearchApiPath(apiPath);
    if (protectedRequest) {
      try {
        const { auth } = await import('./firebase');
        const user = auth?.currentUser;
        if (!user || !user.emailVerified) {
          return new Response(JSON.stringify({ error: 'Sign in with a verified email to use research tools.', code: 'AUTH_REQUIRED' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
        }
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        headers.set('Authorization', 'Bearer ' + await user.getIdToken());
        identityScope = user.uid;
        init = { ...init, headers, redirect: 'error' };
      } catch {
        return new Response(JSON.stringify({ error: 'Could not verify your session. Sign in again.', code: 'AUTH_REQUIRED' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      }
    }

    // Do not intercept SSE stream, auth endpoints, or lightweight startup health check for retry/cache/toast
    if (
      apiPath.startsWith('/api/research/stream') ||
      apiPath.startsWith('/api/auth/') ||
      apiPath === '/api/health'
    ) {
      return nativeFetch(input, init);
    }

    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
    const bodyKey = typeof init?.body === 'string' ? init.body : '';
    const exactUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const requestKey = `${identityScope}:${method}:${exactUrl}:${bodyKey}`;
    const cacheTtl = !isFormData ? getCacheTtl(apiPath) : 0;

    // 1. Return client-cached idempotent response when fresh
    if (cacheTtl > 0) {
      const cached = clientCache.get(requestKey);
      if (cached && Date.now() < cached.expiresAt) {
        return buildResponseFromCache(cached);
      }
    }

    // 2. Deduplicate identical concurrent in-flight requests (singleflight)
    const canDedupe = !isFormData && cacheTtl > 0 && (method === 'GET' || method === 'POST') && !init?.signal;
    if (canDedupe) {
      const existing = inflightMap.get(requestKey);
      if (existing) {
        const res = await existing;
        return res.clone();
      }
    }

    const executeWithRetry = async (): Promise<Response> => {
      // Server already performs bounded backoff retries for Gemini RPM 429s;
      // cap client retry strictly to 1 attempt (for transient 503 only) to prevent retry storms.
      const maxRetries = 1;
      const controller = new AbortController();
      activeControllers.add(controller);

      // Link caller signal into internal controller so Cancel works from either place
      const callerSignal = init?.signal;
      const onCallerAbort = () => controller.abort();
      if (callerSignal) {
        if (callerSignal.aborted) controller.abort();
        else callerSignal.addEventListener('abort', onCallerAbort, { once: true });
      }

      const releaseSlot = isHeavyAiEndpoint(apiPath)
        ? await acquireAiSlot(controller.signal).catch((err) => {
            activeControllers.delete(controller);
            callerSignal?.removeEventListener('abort', onCallerAbort);
            throw err;
          })
        : null;

      try {
        for (let attempt = 0; attempt <= maxRetries; attempt++) {
          const res = await nativeFetch(input, { ...init, signal: controller.signal });

          // Success: store in short TTL cache if eligible
          if (res.ok && cacheTtl > 0) {
            const clone = res.clone();
            clone.text().then((body) => {
              if (clientCache.size > 100) {
                const oldest = clientCache.keys().next().value;
                if (oldest) clientCache.delete(oldest);
              }
              clientCache.set(requestKey, {
                status: res.status,
                headers: Array.from(res.headers.entries()),
                body,
                expiresAt: Date.now() + cacheTtl,
              });
            }).catch(() => {});
          }

          if (res.status !== 429 && res.status !== 503) {
            // Clear retry notification on successful recovery
            if (res.ok && currentNotification?.retrying) {
              dismissRateLimitNotification();
            }
            return res;
          }

          // Inspect structured rate-limit payload without consuming caller's Response body
          const headerRetrySecs = parseRetryAfterHeader(res);
          let payload: {
            error?: string;
            source?: ClientRateLimitSource;
            retryable?: boolean;
            isDailyQuota?: boolean;
            retryAfterSeconds?: number;
            model?: string;
            project?: string;
            quotaType?: string;
            quotaId?: string;
            suggestedModel?: string;
          } = {};
          try {
            payload = await res.clone().json();
          } catch {
            // non-JSON 429/503
          }

          const source: ClientRateLimitSource =
            payload.source ?? (res.status === 503 ? 'transient_upstream' : 'gemini_rate_limit');
          const isDailyQuota = Boolean(payload.isDailyQuota || source === 'gemini_daily_quota');
          const isServerRetriedGemini429 = source === 'gemini_rate_limit';
          const retryable = !isDailyQuota && !isServerRetriedGemini429 && (payload.retryable ?? true);
          const retryAfterSeconds = payload.retryAfterSeconds ?? headerRetrySecs;
          const message =
            payload.error ||
            (isDailyQuota
              ? 'Gemini API daily quota is exhausted. Automatic retries are paused.'
              : 'Rate limit reached. Please wait briefly before retrying.');

          // NEVER retry exhausted daily quotas or Gemini 429s already retried server-side
          if (!retryable || isDailyQuota || isServerRetriedGemini429 || attempt === maxRetries) {
            notifyRateLimit({
              source,
              message,
              retryAfterSeconds,
              isDailyQuota,
              retryable: !isDailyQuota,
              retrying: false,
              model: payload.model,
              project: payload.project,
              quotaType: payload.quotaType,
              quotaId: payload.quotaId,
              suggestedModel: payload.suggestedModel,
              onRetry: !isDailyQuota
                ? () => {
                    dismissRateLimitNotification();
                    void wrappedFetch(input, init);
                  }
                : undefined,
            });
            return res;
          }

          const waitMs = computeClientBackoffMs(attempt, retryAfterSeconds);
          notifyRateLimit({
            source,
            message: `${message} Retrying automatically (${attempt + 1}/${maxRetries})...`,
            retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
            isDailyQuota: false,
            retryable: true,
            retrying: true,
            attempt: attempt + 1,
            maxRetries,
          });
          await sleepAbortable(waitMs, controller.signal);
        }
        return nativeFetch(input, { ...init, signal: controller.signal });
      } finally {
        releaseSlot?.();
        activeControllers.delete(controller);
        callerSignal?.removeEventListener('abort', onCallerAbort);
      }
    };

    const promise = executeWithRetry();
    if (canDedupe) {
      inflightMap.set(
        requestKey,
        promise.finally(() => {
          inflightMap.delete(requestKey);
        })
      );
      const res = await inflightMap.get(requestKey)!;
      return res.clone();
    }
    return promise;
  };

  // Safely override window.fetch only if writable/configurable (some sandboxed iframes expose a getter-only fetch)
  try {
    const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    const proto = Object.getPrototypeOf(window);
    const protoDesc = proto ? Object.getOwnPropertyDescriptor(proto, 'fetch') : undefined;
    const desc = ownDesc ?? protoDesc;
    if (!desc || desc.writable || typeof desc.set === 'function') {
      window.fetch = wrappedFetch;
    } else if (ownDesc ? ownDesc.configurable : true) {
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        writable: true,
        configurable: true,
        enumerable: desc.enumerable ?? true,
      });
    }
    // If strictly locked (non-configurable getter-only), skip client monkey-patching gracefully;
    // server-side rate-control queues, backoff, caching, and circuit breakers remain active.
  } catch {
    // Never block app startup if host environment locks window.fetch
  }
}

