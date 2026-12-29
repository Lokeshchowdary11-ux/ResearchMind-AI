import { GoogleGenAI } from '@google/genai';
import {
  AsyncQueueLimiter,
  QuotaCircuitBreaker,
  RateLimitError,
  SingleflightCache,
  abortableSleep,
  classifyUpstreamError,
  compactPromptText,
  computeBackoffMs,
  createAbortError,
  isAbortError,
  makeCacheKey,
  type QuotaType,
  type RateLimitSource,
} from './rateControl.ts';

export const DEFAULT_MODEL = 'gemini-helium';
export const LIGHT_MODEL = 'gemini-3.5-flash-lite';
export const PAID_MODEL_IDS = new Set(['gemini-4-neon', 'gemini-4-carbon', 'gemini-4-argon']);

export const ALLOWED_MODELS = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (Fast / Default)',
    tier: 'standard' as const,
    purpose: 'General research, synthesis, structured JSON, grounding, and fast reasoning',
    supportedThinkingLevels: ['minimal', 'low', 'medium', 'high', 'xhigh'],
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (Lightweight)',
    tier: 'standard' as const,
    purpose: 'Low-latency classification, planning, quick extraction, and high-throughput steps',
    supportedThinkingLevels: ['minimal', 'low', 'medium', 'high'],
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Balanced Agentic)',
    tier: 'standard' as const,
    purpose: 'Multi-step reasoning and nuanced synthesis',
    supportedThinkingLevels: ['low', 'medium', 'high', 'xhigh'],
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon (Deep STEM — Paid Tier)',
    tier: 'paid' as const,
    purpose: 'Complex scientific analysis, math, and technical synthesis (requires paid key)',
    supportedThinkingLevels: ['low', 'medium', 'high', 'xhigh'],
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (Deepest Reasoning — Paid Tier)',
    tier: 'paid' as const,
    purpose: 'Hardest architectural reasoning and verification (requires paid key)',
    supportedThinkingLevels: ['low', 'medium', 'high'],
  },
];

// Shared rate-control infrastructure for Gemini API (bounded concurrency + spacing)
const geminiQueue = new AsyncQueueLimiter('gemini_interactions', 1, 650);
const embeddingQueue = new AsyncQueueLimiter('gemini_embeddings', 1, 400);
const audioQueue = new AsyncQueueLimiter('gemini_audio', 1, 800);
const interactionCache = new SingleflightCache<InteractionResult>('gemini_interactions', 15 * 60_000, 180);
const embeddingCache = new SingleflightCache<number[]>('gemini_embeddings', 60 * 60_000, 800);

// Per-model circuit breakers so hitting zero/daily quota on one model (e.g., a paid model)
// never disables unrelated standard Flash models that still have quota.
const modelBreakers = new Map<string, QuotaCircuitBreaker>();

function getBreaker(model: string): QuotaCircuitBreaker {
  const key = model || DEFAULT_MODEL;
  let b = modelBreakers.get(key);
  if (!b) {
    b = new QuotaCircuitBreaker();
    modelBreakers.set(key, b);
  }
  return b;
}

export interface ModelUsageEntry {
  model: string;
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
  lastUsedAt: string | null;
  lastError: {
    code: string;
    quotaType?: QuotaType;
    quotaId?: string;
    quotaMetric?: string;
    quotaValue?: string;
    project?: string;
    message: string;
    at: string;
  } | null;
}

const usageByModel = new Map<string, ModelUsageEntry>();
const trackerStartedAt = new Date().toISOString();

function getUsageEntry(model: string): ModelUsageEntry {
  const key = model || DEFAULT_MODEL;
  let entry = usageByModel.get(key);
  if (!entry) {
    entry = {
      model: key,
      requests: 0,
      successes: 0,
      cacheHits: 0,
      coalesced: 0,
      retries: 0,
      errors: 0,
      rateLimits429: 0,
      dailyQuotaTrips: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      lastUsedAt: null,
      lastError: null,
    };
    usageByModel.set(key, entry);
  }
  return entry;
}

function recordError(model: string, classified: FormattedGeminiError) {
  const entry = getUsageEntry(model);
  entry.errors++;
  entry.lastUsedAt = new Date().toISOString();
  if (classified.status === 429) entry.rateLimits429++;
  if (classified.isDailyQuota) entry.dailyQuotaTrips++;
  entry.lastError = {
    code: classified.code,
    quotaType: classified.quotaType,
    quotaId: classified.quotaId,
    quotaMetric: classified.quotaMetric,
    quotaValue: classified.quotaValue,
    project: classified.project,
    message: classified.message.slice(0, 320),
    at: entry.lastUsedAt,
  };
}

export function getRateControlStatus() {
  const byModel = Array.from(usageByModel.values()).sort((a, b) => b.requests - a.requests);
  const totals = byModel.reduce(
    (acc, m) => ({
      requests: acc.requests + m.requests,
      successes: acc.successes + m.successes,
      cacheHits: acc.cacheHits + m.cacheHits,
      coalesced: acc.coalesced + m.coalesced,
      retries: acc.retries + m.retries,
      errors: acc.errors + m.errors,
      rateLimits429: acc.rateLimits429 + m.rateLimits429,
      dailyQuotaTrips: acc.dailyQuotaTrips + m.dailyQuotaTrips,
      inputTokens: acc.inputTokens + m.inputTokens,
      outputTokens: acc.outputTokens + m.outputTokens,
      totalTokens: acc.totalTokens + m.totalTokens,
    }),
    {
      requests: 0,
      successes: 0,
      cacheHits: 0,
      coalesced: 0,
      retries: 0,
      errors: 0,
      rateLimits429: 0,
      dailyQuotaTrips: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    }
  );

  const activeBreakers: Record<string, ReturnType<QuotaCircuitBreaker['stats']>> = {};
  let anyOpen = false;
  for (const [m, b] of modelBreakers.entries()) {
    const st = b.stats();
    if (st.open || st.trips > 0) {
      activeBreakers[m] = st;
      if (st.open) anyOpen = true;
    }
  }

  const standardExhausted =
    getBreaker(DEFAULT_MODEL).check().open && getBreaker(LIGHT_MODEL).check().open;
  const primaryBreaker = standardExhausted
    ? getBreaker(DEFAULT_MODEL).stats()
    : anyOpen
      ? Object.values(activeBreakers).find((b) => b.open) ?? getBreaker(DEFAULT_MODEL).stats()
      : getBreaker(DEFAULT_MODEL).stats();

  return {
    defaultModel: DEFAULT_MODEL,
    recommendedLightModel: LIGHT_MODEL,
    paidModels: Array.from(PAID_MODEL_IDS),
    queues: {
      geminiInteractions: geminiQueue.stats(),
      geminiEmbeddings: embeddingQueue.stats(),
      geminiAudio: audioQueue.stats(),
    },
    caches: {
      geminiInteractions: interactionCache.stats(),
      geminiEmbeddings: embeddingCache.stats(),
    },
    geminiDailyQuotaBreaker: primaryBreaker,
    modelBreakers: activeBreakers,
    usage: {
      trackingSince: trackerStartedAt,
      totals,
      byModel,
    },
  };
}

export function resetGeminiDailyQuotaBreaker(model?: string) {
  if (model) {
    modelBreakers.get(model)?.reset();
    return;
  }
  for (const b of modelBreakers.values()) b.reset();
}

export function isGeminiModelQuotaOpen(model: string): boolean {
  return getBreaker(model).check().open;
}

export function isGeminiDailyQuotaOpen(model?: string): boolean {
  if (model) return getBreaker(model).check().open;
  // Backward-compatible global check: only report globally exhausted when both standard models are tripped.
  return getBreaker(DEFAULT_MODEL).check().open && getBreaker(LIGHT_MODEL).check().open;
}

export function isValidGeminiApiKey(value: string | undefined): boolean {
  // Reject pasted dotenv blocks and invalid HTTP header characters before SDK use.
  return typeof value === 'string' && /^[A-Za-z0-9_-]{20,256}$/.test(value.trim());
}

export function isGeminiConfigured(): boolean {
  return isValidGeminiApiKey(process.env.GEMINI_API_KEY);
}

function geminiConfigurationError(): RateLimitError {
  return new RateLimitError({
    source: 'non_retryable', status: 503, retryable: false, isDailyQuota: false,
    code: 'GEMINI_CONFIGURATION_REQUIRED',
    message: 'Gemini is not configured correctly. The administrator must save only the Gemini API key in GEMINI_API_KEY and redeploy. Academic search remains available.',
  });
}

let cachedClient: GoogleGenAI | null = null;
let cachedAudioClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw geminiConfigurationError();
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY?.trim(),
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export function getAudioGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw geminiConfigurationError();
  }
  if (!cachedAudioClient) {
    cachedAudioClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY?.trim(),
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioClient;
}

export function resolveModel(requested?: string): string {
  const valid = ALLOWED_MODELS.some((m) => m.id === requested);
  return valid && requested ? requested : DEFAULT_MODEL;
}

/**
 * Route lightweight tasks (planning, extraction, translation, Q&A, study notes, slides, graph)
 * to Gemini 3.5 Flash-Lite unless the caller explicitly requested a specific non-default model.
 */
export function resolveLightModel(requested?: string): string {
  if (requested && requested !== DEFAULT_MODEL && ALLOWED_MODELS.some((m) => m.id === requested)) {
    return requested;
  }
  return LIGHT_MODEL;
}

export function sanitizeThinkingLevel(
  model: string,
  requested?: string
): 'minimal' | 'low' | 'medium' | 'high' | undefined {
  if (!requested) return undefined;
  // Cap at "high" for broad SDK compatibility (xhigh requires SDK >= 3.1.0)
  const normalized = requested === 'xhigh' ? 'high' : requested;
  if (model === 'gemini-4-hydrogen' || model === 'gemini-4-neon' || model === 'gemini-4-carbon') {
    if (normalized === 'minimal') return 'low';
  }
  if (normalized === 'minimal' || normalized === 'low' || normalized === 'medium' || normalized === 'high') {
    return normalized;
  }
  return undefined;
}

export interface InteractionResult {
  text: string;
  citations: Array<{ url: string; title?: string }>;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  model: string;
  fromCache?: boolean;
}

export interface FormattedGeminiError {
  status: number;
  message: string;
  source: RateLimitSource;
  code: string;
  retryable: boolean;
  isDailyQuota: boolean;
  retryAfterSeconds?: number;
  model?: string;
  project?: string;
  quotaType?: QuotaType;
  quotaMetric?: string;
  quotaId?: string;
  quotaValue?: string;
  suggestedModel?: string;
}

export function formatGeminiError(err: unknown, model?: string): FormattedGeminiError {
  const info = classifyUpstreamError(err, 'gemini', model ? { model } : undefined);
  return {
    status: info.status,
    message: info.message,
    source: info.source,
    code: info.code,
    retryable: info.retryable,
    isDailyQuota: info.isDailyQuota,
    retryAfterSeconds: info.retryAfterSeconds,
    model: info.model,
    project: info.project,
    quotaType: info.quotaType,
    quotaMetric: info.quotaMetric,
    quotaId: info.quotaId,
    quotaValue: info.quotaValue,
    suggestedModel: info.suggestedModel,
  };
}

function assertModelQuotaAvailable(model: string) {
  const breaker = getBreaker(model).check();
  if (breaker.open) {
    throw new RateLimitError({
      source: 'gemini_daily_quota',
      status: 429,
      retryable: false,
      isDailyQuota: true,
      retryAfterMs: breaker.remainingSeconds * 1000,
      retryAfterSeconds: breaker.remainingSeconds,
      code: 'GEMINI_DAILY_QUOTA_COOLDOWN',
      model,
      quotaType: PAID_MODEL_IDS.has(model) ? 'zero_tier_limit' : 'daily',
      suggestedModel: model !== LIGHT_MODEL ? LIGHT_MODEL : undefined,
      message: `${breaker.reason || `Gemini quota exhausted for ${model}.`} Automatic retries are paused (${breaker.remainingSeconds}s cooldown remaining).`,
    });
  }
}

export async function runInteraction(params: {
  model?: string;
  input: unknown;
  systemInstruction?: string;
  thinkingLevel?: string;
  tools?: Array<Record<string, unknown>>;
  responseSchema?: Record<string, unknown>;
  maxRetries?: number;
  skipCache?: boolean;
  abortSignal?: AbortSignal;
  onRetry?: (info: { attempt: number; maxRetries: number; waitMs: number; source: RateLimitSource; message: string }) => void;
}): Promise<InteractionResult> {
  if (params.abortSignal?.aborted) throw createAbortError();
  const model = resolveModel(params.model);
  assertModelQuotaAvailable(model);

  const ai = getGeminiClient();
  const thinkingLevel = sanitizeThinkingLevel(model, params.thinkingLevel);
  // Cap server retries strictly at 2 to prevent quota amplification under 429 pressure.
  const maxRetries = Math.min(Math.max(params.maxRetries ?? 2, 0), 2);

  // Token optimization: compact redundant whitespace in string inputs & system instructions
  const optimizedInput =
    typeof params.input === 'string' ? compactPromptText(params.input, 45_000) : params.input;
  const optimizedSystem = params.systemInstruction
    ? compactPromptText(params.systemInstruction, 4_000)
    : undefined;

  const requestBody: Record<string, unknown> = {
    model,
    input: optimizedInput,
    store: false,
  };
  if (optimizedSystem) {
    requestBody.system_instruction = optimizedSystem;
  }
  if (thinkingLevel) {
    requestBody.generation_config = { thinking_level: thinkingLevel };
  }
  if (params.tools && params.tools.length > 0) {
    requestBody.tools = params.tools;
  }
  if (params.responseSchema) {
    requestBody.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: params.responseSchema,
    };
  }

  // Skip response caching only when explicitly requested or when live web search grounding is enabled
  const hasWebSearch = Boolean(params.tools?.some((t) => t.type === 'google_search'));
  const cacheKey = makeCacheKey('gemini', {
    model,
    system: optimizedSystem,
    input: optimizedInput,
    thinkingLevel,
    responseSchema: params.responseSchema,
  });

  const executeQueued = async (): Promise<InteractionResult> => {
    return geminiQueue.enqueue(async () => {
      assertModelQuotaAvailable(model);
      let lastErr: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (params.abortSignal?.aborted) throw createAbortError();
        const entry = getUsageEntry(model);
        entry.requests++;
        entry.lastUsedAt = new Date().toISOString();
        if (attempt > 0) entry.retries++;

        try {
          const interaction = (await ai.interactions.create(
            requestBody as Parameters<typeof ai.interactions.create>[0]
          )) as {
            output_text?: string;
            usage?: {
              total_input_tokens?: number;
              total_output_tokens?: number;
              total_tokens?: number;
              input_tokens?: number;
              output_tokens?: number;
            };
            steps?: Array<{
              type?: string;
              content?: Array<{
                type?: string;
                text?: string;
                annotations?: Array<{ type?: string; url?: string; title?: string }>;
              }>;
            }>;
          };

          // Successful response confirms quota is active for this specific model
          getBreaker(model).reset();

          const citations: Array<{ url: string; title?: string }> = [];
          const seenUrls = new Set<string>();
          for (const step of interaction.steps ?? []) {
            if (step.type === 'model_output') {
              for (const block of step.content ?? []) {
                if (block.type === 'text') {
                  for (const ann of block.annotations ?? []) {
                    if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                      seenUrls.add(ann.url);
                      citations.push({ url: ann.url, title: ann.title });
                    }
                  }
                }
              }
            }
          }

          const usage = interaction.usage ?? {};
          const inputTokens = usage.total_input_tokens ?? usage.input_tokens ?? 0;
          const outputTokens = usage.total_output_tokens ?? usage.output_tokens ?? 0;
          const totalTokens = usage.total_tokens ?? inputTokens + outputTokens;

          entry.successes++;
          entry.inputTokens += inputTokens;
          entry.outputTokens += outputTokens;
          entry.totalTokens += totalTokens;

          return {
            text: interaction.output_text ?? '',
            citations,
            inputTokens,
            outputTokens,
            totalTokens,
            model,
          };
        } catch (err) {
          if (isAbortError(err)) throw err;
          const classified = classifyUpstreamError(err, 'gemini', { model });
          lastErr = new RateLimitError(classified);
          recordError(model, classified);

          // Daily / zero-tier quota exhausted: trip ONLY this model's circuit breaker & DO NOT retry
          if (classified.isDailyQuota) {
            const cooldownMs =
              classified.quotaType === 'zero_tier_limit'
                ? 30 * 60_000
                : classified.retryAfterMs
                  ? Math.max(60_000, classified.retryAfterMs)
                  : 15 * 60_000;
            getBreaker(model).trip(classified.message, cooldownMs, 'gemini_daily_quota');
            throw lastErr;
          }

          if (!classified.retryable || attempt === maxRetries) {
            throw lastErr;
          }

          const waitMs = computeBackoffMs(attempt, {
            baseMs: classified.source === 'gemini_rate_limit' ? 2000 : 1000,
            maxMs: 20_000,
            retryAfterMs: classified.retryAfterMs,
          });
          params.onRetry?.({
            attempt: attempt + 1,
            maxRetries,
            waitMs,
            source: classified.source,
            message: classified.message,
          });
          await abortableSleep(waitMs, params.abortSignal);
        }
      }
      throw lastErr;
    }, params.abortSignal);
  };

  if (params.skipCache || hasWebSearch) {
    // Still coalesce identical concurrent live-search calls to avoid burning quota on double clicks
    const res = await interactionCache.run(cacheKey, executeQueued, { skipCache: true });
    if (res.coalesced) getUsageEntry(model).coalesced++;
    return res.value;
  }

  const res = await interactionCache.run(cacheKey, executeQueued, { skipCache: false });
  if (res.fromCache) getUsageEntry(model).cacheHits++;
  if (res.coalesced) getUsageEntry(model).coalesced++;
  return { ...res.value, fromCache: res.fromCache };
}

/**
 * Queue/backoff-protected wrapper for v1beta audio interactions (transcribe / TTS).
 */
export async function runAudioInteraction(params: {
  requestBody: Record<string, unknown>;
  maxRetries?: number;
  abortSignal?: AbortSignal;
}): Promise<{ output_text?: string; output_audio?: { data?: string; mime_type?: string } }> {
  if (params.abortSignal?.aborted) throw createAbortError();
  const model = typeof params.requestBody.model === 'string' ? params.requestBody.model : 'gemini-3.5-transcribe';
  assertModelQuotaAvailable(model);

  const audioAi = getAudioGeminiClient();
  const maxRetries = Math.min(Math.max(params.maxRetries ?? 1, 0), 2);

  return audioQueue.enqueue(async () => {
    assertModelQuotaAvailable(model);
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (params.abortSignal?.aborted) throw createAbortError();
      const entry = getUsageEntry(model);
      entry.requests++;
      entry.lastUsedAt = new Date().toISOString();
      if (attempt > 0) entry.retries++;

      try {
        const result = (await audioAi.interactions.create(
          params.requestBody as Parameters<typeof audioAi.interactions.create>[0]
        )) as { output_text?: string; output_audio?: { data?: string; mime_type?: string } };
        getBreaker(model).reset();
        entry.successes++;
        return result;
      } catch (err) {
        if (isAbortError(err)) throw err;
        const classified = classifyUpstreamError(err, 'gemini', { model });
        lastErr = new RateLimitError(classified);
        recordError(model, classified);
        if (classified.isDailyQuota) {
          getBreaker(model).trip(classified.message, 15 * 60_000, 'gemini_daily_quota');
          throw lastErr;
        }
        if (!classified.retryable || attempt === maxRetries) throw lastErr;
        const waitMs = computeBackoffMs(attempt, {
          baseMs: 2000,
          maxMs: 20_000,
          retryAfterMs: classified.retryAfterMs,
        });
        await abortableSleep(waitMs, params.abortSignal);
      }
    }
    throw lastErr;
  }, params.abortSignal);
}

export function safeJsonParse<T>(raw: string, fallback: T): T {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startObj = cleaned.indexOf('{');
    const startArr = cleaned.indexOf('[');
    const start =
      startObj === -1 ? startArr : startArr === -1 ? startObj : Math.min(startObj, startArr);
    if (start !== -1) {
      const endObj = cleaned.lastIndexOf('}');
      const endArr = cleaned.lastIndexOf(']');
      const end = Math.max(endObj, endArr);
      if (end > start) {
        try {
          return JSON.parse(cleaned.slice(start, end + 1)) as T;
        } catch {
          return fallback;
        }
      }
    }
    return fallback;
  }
}

export async function embedTexts(
  texts: string[],
  abortSignal?: AbortSignal
): Promise<number[][]> {
  if (abortSignal?.aborted) throw createAbortError();
  const model = 'gemini-embedding-2';
  assertModelQuotaAvailable(model);

  const ai = getGeminiClient();
  // Cap per-call embedding fanout and deduplicate repeated texts to prevent RPM spikes
  const capped = texts.slice(0, 16).map((t) => compactPromptText(t, 4000));
  const embeddings: number[][] = [];

  for (const text of capped) {
    if (abortSignal?.aborted) throw createAbortError();
    const cacheKey = makeCacheKey('emb', { model, text });
    const { value, fromCache, coalesced } = await embeddingCache.run(cacheKey, async () => {
      return embeddingQueue.enqueue(async () => {
        assertModelQuotaAvailable(model);
        let lastErr: unknown;
        for (let attempt = 0; attempt <= 1; attempt++) {
          if (abortSignal?.aborted) throw createAbortError();
          const entry = getUsageEntry(model);
          entry.requests++;
          entry.lastUsedAt = new Date().toISOString();
          if (attempt > 0) entry.retries++;

          try {
            const res = (await ai.models.embedContent({
              model,
              contents: text,
            })) as { embeddings?: Array<{ values?: number[] }>; embedding?: { values?: number[] } };
            getBreaker(model).reset();
            entry.successes++;
            return res.embeddings?.[0]?.values ?? res.embedding?.values ?? [];
          } catch (err) {
            if (isAbortError(err)) throw err;
            const classified = classifyUpstreamError(err, 'gemini', { model });
            lastErr = new RateLimitError(classified);
            recordError(model, classified);
            if (classified.isDailyQuota) {
              getBreaker(model).trip(classified.message, 15 * 60_000, 'gemini_daily_quota');
              throw lastErr;
            }
            if (!classified.retryable || attempt === 1) throw lastErr;
            const waitMs = computeBackoffMs(attempt, {
              baseMs: 1400,
              maxMs: 12_000,
              retryAfterMs: classified.retryAfterMs,
            });
            await abortableSleep(waitMs, abortSignal);
          }
        }
        throw lastErr;
      }, abortSignal);
    });
    if (fromCache) getUsageEntry(model).cacheHits++;
    if (coalesced) getUsageEntry(model).coalesced++;
    embeddings.push(value);
  }
  return embeddings;
}
