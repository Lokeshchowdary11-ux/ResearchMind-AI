import crypto from 'crypto';

export type RateLimitSource =
  | 'gemini_rate_limit'
  | 'gemini_daily_quota'
  | 'backend_rate_limit'
  | 'academic_rate_limit'
  | 'firebase_auth'
  | 'transient_upstream'
  | 'non_retryable';

export type QuotaType = 'daily' | 'per_minute' | 'tokens_per_minute' | 'zero_tier_limit' | 'unknown';

export interface ClassifiedUpstreamError {
  source: RateLimitSource;
  status: number;
  retryable: boolean;
  isDailyQuota: boolean;
  retryAfterMs?: number;
  retryAfterSeconds?: number;
  code: string;
  message: string;
  model?: string;
  project?: string;
  quotaType?: QuotaType;
  quotaMetric?: string;
  quotaId?: string;
  quotaValue?: string;
  suggestedModel?: string;
}

export class RateLimitError extends Error {
  readonly source: RateLimitSource;
  readonly status: number;
  readonly retryable: boolean;
  readonly isDailyQuota: boolean;
  readonly retryAfterMs?: number;
  readonly retryAfterSeconds?: number;
  readonly code: string;
  readonly model?: string;
  readonly project?: string;
  readonly quotaType?: QuotaType;
  readonly quotaMetric?: string;
  readonly quotaId?: string;
  readonly quotaValue?: string;
  readonly suggestedModel?: string;

  constructor(info: ClassifiedUpstreamError) {
    super(info.message);
    this.name = 'RateLimitError';
    this.source = info.source;
    this.status = info.status;
    this.retryable = info.retryable;
    this.isDailyQuota = info.isDailyQuota;
    this.retryAfterMs = info.retryAfterMs;
    this.retryAfterSeconds = info.retryAfterSeconds;
    this.code = info.code;
    this.model = info.model;
    this.project = info.project;
    this.quotaType = info.quotaType;
    this.quotaMetric = info.quotaMetric;
    this.quotaId = info.quotaId;
    this.quotaValue = info.quotaValue;
    this.suggestedModel = info.suggestedModel;
  }
}

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof Error && err.name === 'AbortError') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes('aborted') || msg.toLowerCase().includes('cancelled');
}

export function createAbortError(message = 'Request cancelled by user.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function compactPromptText(text: string, maxChars: number): string {
  const compacted = text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return compacted.length > maxChars ? compacted.slice(0, maxChars) : compacted;
}

export function makeCacheKey(namespace: string, payload: unknown): string {
  const stable = stableStringify(payload);
  const hash = crypto.createHash('sha256').update(stable).digest('hex').slice(0, 32);
  return `${namespace}:${hash}`;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/**
 * Parse Retry-After header value (seconds integer or HTTP-date) or Gemini message hint.
 */
export function parseRetryAfterMs(
  headerValue?: string | null,
  errorMessage?: string
): number | undefined {
  if (headerValue) {
    const trimmed = headerValue.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const secs = Number(trimmed);
      if (Number.isFinite(secs) && secs > 0) {
        return Math.min(Math.round(secs * 1000), 120_000);
      }
    }
    const parsedDate = Date.parse(trimmed);
    if (Number.isFinite(parsedDate)) {
      const diff = parsedDate - Date.now();
      if (diff > 0) return Math.min(diff, 120_000);
    }
  }
  if (errorMessage) {
    // Gemini API messages often include: "Please retry in 18.42s" or '"retryDelay":"18s"'
    const retryInMatch = errorMessage.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(ms|s|m)/i);
    if (retryInMatch) {
      const num = Number(retryInMatch[1]);
      const unit = retryInMatch[2].toLowerCase();
      const ms = unit === 'ms' ? num : unit === 'm' ? num * 60_000 : num * 1000;
      if (Number.isFinite(ms) && ms > 0) return Math.min(Math.round(ms), 120_000);
    }
    const retryDelayMatch = errorMessage.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
    if (retryDelayMatch) {
      const ms = Number(retryDelayMatch[1]) * 1000;
      if (Number.isFinite(ms) && ms > 0) return Math.min(Math.round(ms), 120_000);
    }
  }
  return undefined;
}

/**
 * Exponential backoff with jitter (equal jitter ensures minimum spacing and avoids thundering herd).
 */
export function computeBackoffMs(
  attempt: number,
  options?: {
    baseMs?: number;
    maxMs?: number;
    retryAfterMs?: number;
    random?: () => number;
  }
): number {
  const baseMs = options?.baseMs ?? 1000;
  const maxMs = options?.maxMs ?? 20_000;
  const rng = options?.random ?? Math.random;
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt)));
  // Equal jitter: [0.5 * exp, 1.0 * exp]
  const jittered = Math.round(exp * (0.5 + rng() * 0.5));
  if (typeof options?.retryAfterMs === 'number' && options.retryAfterMs > 0) {
    // Respect server-specified Retry-After plus slight positive jitter (0..500ms)
    return Math.min(60_000, Math.round(options.retryAfterMs + rng() * 500));
  }
  return Math.min(maxMs, Math.max(250, jittered));
}

export async function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw createAbortError();
  if (ms <= 0) return;
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(createAbortError());
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function extractHeadersFromError(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as Record<string, unknown>;
  const resp = e.response as Record<string, unknown> | undefined;
  const headers = (e.headers ?? resp?.headers) as
    | { get?: (k: string) => string | null }
    | Record<string, string>
    | undefined;
  if (!headers) return null;
  if (typeof headers.get === 'function') {
    return headers.get('retry-after') ?? headers.get('Retry-After');
  }
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === 'retry-after' && typeof v === 'string') return v;
  }
  return null;
}

function extractStatusFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as Record<string, unknown>;
  if (typeof e.status === 'number') return e.status;
  if (typeof e.statusCode === 'number') return e.statusCode;
  const resp = e.response as Record<string, unknown> | undefined;
  if (typeof resp?.status === 'number') return resp.status;
  return undefined;
}

function extractQuotaDetails(raw: string, fallbackModel?: string): {
  model?: string;
  project?: string;
  quotaMetric?: string;
  quotaId?: string;
  quotaValue?: string;
  quotaType: QuotaType;
} {
  const lower = raw.toLowerCase();
  const metricMatch = raw.match(/"quotaMetric"\s*:\s*"([^"]+)"/i) || raw.match(/metric:\s*([a-z0-9._/-]+)/i);
  const idMatch = raw.match(/"quotaId"\s*:\s*"([^"]+)"/i) || raw.match(/quota_id:\s*([a-z0-9._-]+)/i);
  const valueMatch = raw.match(/"quotaValue"\s*:\s*"(\d+)"/i) || raw.match(/limit:\s*(\d+)/i);
  const modelMatch =
    raw.match(/"model"\s*:\s*"([^"]+)"/i) ||
    raw.match(/model:\s*([a-z0-9._-]+)/i);
  const consumerMatch =
    raw.match(/"consumer"\s*:\s*"(projects\/[^"]+)"/i) ||
    raw.match(/\b(projects\/\d+)\b/i);

  const quotaMetric = metricMatch?.[1]?.replace(/[.,;:]+$/, '');
  const quotaId = idMatch?.[1]?.replace(/[.,;:]+$/, '');
  const quotaValue = valueMatch?.[1];
  const model = (modelMatch?.[1]?.replace(/[.,;:]+$/, '')) || fallbackModel;
  const project = consumerMatch?.[1]?.replace(/[.,;:]+$/, '');

  let quotaType: QuotaType = 'unknown';
  if (
    quotaValue === '0' ||
    lower.includes('limit: 0') ||
    lower.includes('limit": 0') ||
    lower.includes('limit":0') ||
    (lower.includes('free_tier') && lower.includes(' 0'))
  ) {
    quotaType = 'zero_tier_limit';
  } else if (
    lower.includes('perday') ||
    lower.includes('per day') ||
    lower.includes('daily') ||
    lower.includes('generaterequestsperday') ||
    lower.includes('generatecontentinputtokensperday')
  ) {
    quotaType = 'daily';
  } else if (
    lower.includes('tokensperminute') ||
    lower.includes('input_token_count') ||
    lower.includes('tokens per minute')
  ) {
    quotaType = 'tokens_per_minute';
  } else if (
    lower.includes('perminute') ||
    lower.includes('per minute') ||
    lower.includes('requestsperminute') ||
    lower.includes('rate limit')
  ) {
    quotaType = 'per_minute';
  }

  return { model, project, quotaMetric, quotaId, quotaValue, quotaType };
}

export function classifyUpstreamError(
  err: unknown,
  provider: 'gemini' | 'academic' = 'gemini',
  context?: { model?: string }
): ClassifiedUpstreamError {
  if (err instanceof RateLimitError) {
    return {
      source: err.source,
      status: err.status,
      retryable: err.retryable,
      isDailyQuota: err.isDailyQuota,
      retryAfterMs: err.retryAfterMs,
      retryAfterSeconds: err.retryAfterSeconds,
      code: err.code,
      message: err.message,
      model: err.model ?? context?.model,
      project: err.project,
      quotaType: err.quotaType,
      quotaMetric: err.quotaMetric,
      quotaId: err.quotaId,
      quotaValue: err.quotaValue,
      suggestedModel: err.suggestedModel,
    };
  }

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('invalid header value') || lower.includes('headers.append') || lower.includes('invalid character in header')) {
    return {
      source: 'non_retryable', status: 503, retryable: false, isDailyQuota: false,
      code: 'UPSTREAM_CONFIGURATION_ERROR', model: context?.model,
      message: 'The upstream service has an invalid server configuration. Contact the administrator. No credentials have been included in this error.',
    };
  }
  const statusHint = extractStatusFromError(err);
  const retryHeader = extractHeadersFromError(err);
  const retryAfterMs = parseRetryAfterMs(retryHeader, raw);
  const retryAfterSeconds = retryAfterMs ? Math.max(1, Math.ceil(retryAfterMs / 1000)) : undefined;

  if (
    provider === 'gemini' &&
    (lower.includes('api_key_invalid') ||
      lower.includes('permission_denied') ||
      statusHint === 403 ||
      raw.includes('403'))
  ) {
    return {
      source: 'non_retryable',
      status: 403,
      retryable: false,
      isDailyQuota: false,
      code: 'PERMISSION_DENIED',
      model: context?.model,
      message:
        'Gemini API key error (invalid or lacking permission). Check your key in Settings > Secrets.',
    };
  }

  const is429 =
    statusHint === 429 ||
    lower.includes('resource_exhausted') ||
    /\b429\b/.test(raw) ||
    lower.includes('rate limit') ||
    lower.includes('rate exceeded') ||
    lower.includes('too many requests') ||
    lower.includes('quota exceeded');

  if (is429) {
    if (provider === 'academic') {
      return {
        source: 'academic_rate_limit',
        status: 429,
        retryable: true,
        isDailyQuota: false,
        retryAfterMs: retryAfterMs ?? 5000,
        retryAfterSeconds: retryAfterSeconds ?? 5,
        code: 'ACADEMIC_RATE_LIMIT',
        message: `Academic provider rate limit reached (HTTP 429). Retry after ${retryAfterSeconds ?? 5}s.`,
      };
    }

    const q = extractQuotaDetails(raw, context?.model);
    const isZeroOrBilling =
      q.quotaType === 'zero_tier_limit' ||
      lower.includes('billing') ||
      lower.includes('paid tier');
    const isDaily = q.quotaType === 'daily' || lower.includes('exceeded your current quota');
    const isDailyOrZeroQuota = isDaily || isZeroOrBilling;
    const suggestedModel =
      q.model && q.model !== 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : undefined;

    const detailTag = [
      q.model ? `model=${q.model}` : null,
      q.quotaId ? `quota=${q.quotaId}` : q.quotaType !== 'unknown' ? `type=${q.quotaType}` : null,
      q.quotaValue ? `limit=${q.quotaValue}` : null,
      q.project ? `project=${q.project}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    if (isDailyOrZeroQuota) {
      const actionHint = isZeroOrBilling
        ? `This model has no available free-tier quota on the current key. Switch to a standard Flash model (such as ${suggestedModel ?? 'gemini-3.5-flash-lite'} or gemini-helium) or attach a billing-enabled API key in Settings > Secrets.`
        : 'Automatic retries are paused to protect your daily quota. Wait for the daily reset, use offline NLP / saved reports, or try gemini-3.5-flash-lite if quota remains.';
      return {
        source: 'gemini_daily_quota',
        status: 429,
        retryable: false,
        isDailyQuota: true,
        retryAfterMs,
        retryAfterSeconds,
        code: isZeroOrBilling ? 'GEMINI_ZERO_TIER_QUOTA' : 'GEMINI_DAILY_QUOTA_EXHAUSTED',
        model: q.model,
        project: q.project,
        quotaType: isZeroOrBilling ? 'zero_tier_limit' : 'daily',
        quotaMetric: q.quotaMetric,
        quotaId: q.quotaId,
        quotaValue: q.quotaValue,
        suggestedModel,
        message: `Gemini quota exhausted${detailTag ? ` (${detailTag})` : ''}. ${actionHint}`,
      };
    }

    return {
      source: 'gemini_rate_limit',
      status: 429,
      retryable: true,
      isDailyQuota: false,
      retryAfterMs,
      retryAfterSeconds,
      code: 'RESOURCE_EXHAUSTED',
      model: q.model,
      project: q.project,
      quotaType: q.quotaType === 'unknown' ? 'per_minute' : q.quotaType,
      quotaMetric: q.quotaMetric,
      quotaId: q.quotaId,
      quotaValue: q.quotaValue,
      suggestedModel,
      message: `Gemini API rate limit reached${detailTag ? ` (${detailTag})` : ''}.${
        retryAfterSeconds ? ` Suggested wait: ${retryAfterSeconds}s.` : ' Please wait a moment before retrying.'
      }`,
    };
  }

  if (
    provider === 'gemini' &&
    (lower.includes('not_found') || statusHint === 404 || /\b404\b/.test(raw))
  ) {
    return {
      source: 'non_retryable',
      status: 404,
      retryable: false,
      isDailyQuota: false,
      code: 'MODEL_NOT_FOUND',
      message: 'Requested Gemini model was not found or is unavailable for the configured key.',
    };
  }

  const isTransient =
    statusHint === 500 ||
    statusHint === 502 ||
    statusHint === 503 ||
    statusHint === 504 ||
    lower.includes('503') ||
    lower.includes('502') ||
    lower.includes('504') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('overloaded') ||
    lower.includes('unavailable') ||
    lower.includes('socket hang up');

  if (isTransient) {
    return {
      source: 'transient_upstream',
      status: statusHint && statusHint >= 500 ? statusHint : 503,
      retryable: true,
      isDailyQuota: false,
      retryAfterMs,
      retryAfterSeconds,
      code: 'UPSTREAM_TRANSIENT',
      message: 'Upstream service is temporarily busy. Please retry shortly.',
    };
  }

  return {
    source: 'non_retryable',
    status: statusHint && statusHint >= 400 && statusHint < 600 ? statusHint : 500,
    retryable: false,
    isDailyQuota: false,
    code: 'UPSTREAM_ERROR',
    message: provider === 'gemini' ? 'Gemini request failed. Check service configuration or try again later.' : 'Academic provider request failed. Try another provider or retry later.',
  };
}

interface QueueEntry {
  run: () => void;
  cancel: (err: Error) => void;
  signal?: AbortSignal;
}

/**
 * FIFO async request queue with concurrency limit & minimum spacing between task starts.
 */
export class AsyncQueueLimiter {
  readonly name: string;
  readonly maxConcurrent: number;
  readonly minSpacingMs: number;
  private active = 0;
  private lastStartMs = 0;
  private queue: QueueEntry[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  totalProcessed = 0;
  totalCancelled = 0;

  constructor(name: string, maxConcurrent = 1, minSpacingMs = 300) {
    this.name = name;
    this.maxConcurrent = Math.max(1, maxConcurrent);
    this.minSpacingMs = Math.max(0, minSpacingMs);
  }

  stats() {
    return {
      name: this.name,
      active: this.active,
      queued: this.queue.length,
      maxConcurrent: this.maxConcurrent,
      minSpacingMs: this.minSpacingMs,
      totalProcessed: this.totalProcessed,
      totalCancelled: this.totalCancelled,
    };
  }

  enqueue<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) {
      this.totalCancelled++;
      return Promise.reject(createAbortError());
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let onAbort: (() => void) | undefined;

      const cleanupAbort = () => {
        if (onAbort && signal) signal.removeEventListener('abort', onAbort);
      };

      const entry: QueueEntry = {
        signal,
        cancel: (err: Error) => {
          if (settled) return;
          settled = true;
          this.totalCancelled++;
          cleanupAbort();
          reject(err);
        },
        run: () => {
          if (settled) return;
          if (signal?.aborted) {
            settled = true;
            this.totalCancelled++;
            cleanupAbort();
            reject(createAbortError());
            this.scheduleNext();
            return;
          }
          this.active++;
          this.lastStartMs = Date.now();
          this.totalProcessed++;
          fn()
            .then((val) => {
              if (!settled) {
                settled = true;
                cleanupAbort();
                resolve(val);
              }
            })
            .catch((err) => {
              if (!settled) {
                settled = true;
                cleanupAbort();
                reject(err);
              }
            })
            .finally(() => {
              this.active = Math.max(0, this.active - 1);
              this.scheduleNext();
            });
        },
      };

      if (signal) {
        onAbort = () => {
          const idx = this.queue.indexOf(entry);
          if (idx !== -1) this.queue.splice(idx, 1);
          entry.cancel(createAbortError());
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }

      this.queue.push(entry);
      this.scheduleNext();
    });
  }

  private scheduleNext() {
    if (this.queue.length === 0 || this.active >= this.maxConcurrent) return;
    const elapsed = Date.now() - this.lastStartMs;
    const waitMs = Math.max(0, this.minSpacingMs - elapsed);

    if (waitMs === 0) {
      const next = this.queue.shift();
      next?.run();
      if (this.queue.length > 0 && this.active < this.maxConcurrent) {
        this.scheduleNext();
      }
      return;
    }

    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.scheduleNext();
    }, waitMs);
  }
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * In-memory TTL response cache + singleflight duplicate request coalescing.
 * Never caches rejected promises.
 */
export class SingleflightCache<T> {
  readonly name: string;
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private store = new Map<string, CacheEntry<T>>();
  private inflight = new Map<string, Promise<T>>();
  hits = 0;
  misses = 0;
  coalesced = 0;

  constructor(name: string, ttlMs: number, maxEntries = 120) {
    this.name = name;
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    this.hits++;
    return entry.value;
  }

  set(key: string, value: T, customTtlMs?: number): void {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + (customTtlMs ?? this.ttlMs),
    });
  }

  async run(
    key: string,
    loader: () => Promise<T>,
    options?: { skipCache?: boolean; customTtlMs?: number }
  ): Promise<{ value: T; fromCache: boolean; coalesced: boolean }> {
    if (!options?.skipCache) {
      const cached = this.get(key);
      if (cached !== undefined) {
        return { value: cached, fromCache: true, coalesced: false };
      }
    }

    const existing = this.inflight.get(key);
    if (existing) {
      this.coalesced++;
      const value = await existing;
      return { value, fromCache: false, coalesced: true };
    }

    this.misses++;
    const promise = loader()
      .then((val) => {
        if (!options?.skipCache) this.set(key, val, options?.customTtlMs);
        return val;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    const value = await promise;
    return { value, fromCache: false, coalesced: false };
  }

  clear() {
    this.store.clear();
  }

  stats() {
    return {
      name: this.name,
      size: this.store.size,
      maxEntries: this.maxEntries,
      inflight: this.inflight.size,
      hits: this.hits,
      misses: this.misses,
      coalesced: this.coalesced,
      ttlMs: this.ttlMs,
    };
  }
}

/**
 * Circuit breaker that pauses automatic retries when a daily/zero quota is exhausted.
 * Protects provider quotas — never attempts to bypass limits.
 */
export class QuotaCircuitBreaker {
  private cooldownUntil = 0;
  private reason = '';
  private source: RateLimitSource = 'gemini_daily_quota';
  private trips = 0;

  trip(reason: string, cooldownMs = 15 * 60_000, source: RateLimitSource = 'gemini_daily_quota') {
    this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + cooldownMs);
    this.reason = reason;
    this.source = source;
    this.trips++;
  }

  reset() {
    this.cooldownUntil = 0;
    this.reason = '';
  }

  check(): { open: boolean; remainingSeconds: number; reason: string; source: RateLimitSource } {
    const remainingMs = this.cooldownUntil - Date.now();
    if (remainingMs <= 0) {
      return { open: false, remainingSeconds: 0, reason: '', source: this.source };
    }
    return {
      open: true,
      remainingSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
      reason: this.reason,
      source: this.source,
    };
  }

  stats() {
    const state = this.check();
    return {
      open: state.open,
      remainingSeconds: state.remainingSeconds,
      reason: state.reason || null,
      source: state.open ? state.source : null,
      trips: this.trips,
    };
  }
}
