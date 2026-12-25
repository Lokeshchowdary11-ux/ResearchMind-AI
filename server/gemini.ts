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
  type RateLimitSource,
} from './rateControl.ts';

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

// Shared rate-control infrastructure for Gemini API
const geminiQueue = new AsyncQueueLimiter('gemini_interactions', 2, 450);
const embeddingQueue = new AsyncQueueLimiter('gemini_embeddings', 1, 300);
const audioQueue = new AsyncQueueLimiter('gemini_audio', 1, 600);
const interactionCache = new SingleflightCache<InteractionResult>('gemini_interactions', 10 * 60_000, 120);
const embeddingCache = new SingleflightCache<number[]>('gemini_embeddings', 60 * 60_000, 600);
const dailyQuotaBreaker = new QuotaCircuitBreaker();

export function getRateControlStatus() {
  return {
    queues: {
      geminiInteractions: geminiQueue.stats(),
      geminiEmbeddings: embeddingQueue.stats(),
      geminiAudio: audioQueue.stats(),
    },
    caches: {
      geminiInteractions: interactionCache.stats(),
      geminiEmbeddings: embeddingCache.stats(),
    },
    geminiDailyQuotaBreaker: dailyQuotaBreaker.stats(),
  };
}

export function resetGeminiDailyQuotaBreaker() {
  dailyQuotaBreaker.reset();
}

export function isGeminiDailyQuotaOpen(): boolean {
  return dailyQuotaBreaker.check().open;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

let cachedClient: GoogleGenAI | null = null;
let cachedAudioClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your key in AI Studio Settings > Secrets to enable AI generation.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export function getAudioGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your key in AI Studio Settings > Secrets to enable audio features.'
    );
  }
  if (!cachedAudioClient) {
    cachedAudioClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioClient;
}

export function resolveModel(requested?: string): string {
  const valid = ALLOWED_MODELS.some((m) => m.id === requested);
  return valid && requested ? requested : 'gemini-helium';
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
}

export function formatGeminiError(err: unknown): FormattedGeminiError {
  const info = classifyUpstreamError(err, 'gemini');
  return {
    status: info.status,
    message: info.message,
    source: info.source,
    code: info.code,
    retryable: info.retryable,
    isDailyQuota: info.isDailyQuota,
    retryAfterSeconds: info.retryAfterSeconds,
  };
}

function assertDailyQuotaAvailable() {
  const breaker = dailyQuotaBreaker.check();
  if (breaker.open) {
    throw new RateLimitError({
      source: 'gemini_daily_quota',
      status: 429,
      retryable: false,
      isDailyQuota: true,
      retryAfterMs: breaker.remainingSeconds * 1000,
      retryAfterSeconds: breaker.remainingSeconds,
      code: 'GEMINI_DAILY_QUOTA_COOLDOWN',
      message: `${breaker.reason || 'Gemini API daily quota is exhausted.'} Automatic retries are paused (${breaker.remainingSeconds}s cooldown remaining).`,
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
  assertDailyQuotaAvailable();

  const ai = getGeminiClient();
  const model = resolveModel(params.model);
  const thinkingLevel = sanitizeThinkingLevel(model, params.thinkingLevel);
  const maxRetries = Math.min(Math.max(params.maxRetries ?? 3, 0), 3);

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
      assertDailyQuotaAvailable();
      let lastErr: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (params.abortSignal?.aborted) throw createAbortError();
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

          // Successful response confirms quota is active again
          dailyQuotaBreaker.reset();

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
          const classified = classifyUpstreamError(err, 'gemini');
          lastErr = new RateLimitError(classified);

          // Daily / zero quota exhausted: trip circuit breaker & DO NOT retry
          if (classified.isDailyQuota) {
            dailyQuotaBreaker.trip(
              classified.message,
              classified.retryAfterMs ? Math.max(60_000, classified.retryAfterMs) : 10 * 60_000,
              'gemini_daily_quota'
            );
            throw lastErr;
          }

          if (!classified.retryable || attempt === maxRetries) {
            throw lastErr;
          }

          const waitMs = computeBackoffMs(attempt, {
            baseMs: classified.source === 'gemini_rate_limit' ? 1800 : 900,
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
    return res.value;
  }

  const res = await interactionCache.run(cacheKey, executeQueued, { skipCache: false });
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
  assertDailyQuotaAvailable();

  const audioAi = getAudioGeminiClient();
  const maxRetries = Math.min(Math.max(params.maxRetries ?? 2, 0), 3);

  return audioQueue.enqueue(async () => {
    assertDailyQuotaAvailable();
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (params.abortSignal?.aborted) throw createAbortError();
      try {
        const result = (await audioAi.interactions.create(
          params.requestBody as Parameters<typeof audioAi.interactions.create>[0]
        )) as { output_text?: string; output_audio?: { data?: string; mime_type?: string } };
        dailyQuotaBreaker.reset();
        return result;
      } catch (err) {
        if (isAbortError(err)) throw err;
        const classified = classifyUpstreamError(err, 'gemini');
        lastErr = new RateLimitError(classified);
        if (classified.isDailyQuota) {
          dailyQuotaBreaker.trip(classified.message, 10 * 60_000, 'gemini_daily_quota');
          throw lastErr;
        }
        if (!classified.retryable || attempt === maxRetries) throw lastErr;
        const waitMs = computeBackoffMs(attempt, {
          baseMs: 1800,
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
  assertDailyQuotaAvailable();

  const ai = getGeminiClient();
  const capped = texts.slice(0, 32).map((t) => compactPromptText(t, 4000));
  const embeddings: number[][] = [];

  for (const text of capped) {
    if (abortSignal?.aborted) throw createAbortError();
    const cacheKey = makeCacheKey('emb', { model: 'gemini-embedding-2', text });
    const { value } = await embeddingCache.run(cacheKey, async () => {
      return embeddingQueue.enqueue(async () => {
        assertDailyQuotaAvailable();
        let lastErr: unknown;
        for (let attempt = 0; attempt <= 2; attempt++) {
          if (abortSignal?.aborted) throw createAbortError();
          try {
            const res = (await ai.models.embedContent({
              model: 'gemini-embedding-2',
              contents: text,
            })) as { embeddings?: Array<{ values?: number[] }>; embedding?: { values?: number[] } };
            return res.embeddings?.[0]?.values ?? res.embedding?.values ?? [];
          } catch (err) {
            if (isAbortError(err)) throw err;
            const classified = classifyUpstreamError(err, 'gemini');
            lastErr = new RateLimitError(classified);
            if (classified.isDailyQuota) {
              dailyQuotaBreaker.trip(classified.message, 10 * 60_000, 'gemini_daily_quota');
              throw lastErr;
            }
            if (!classified.retryable || attempt === 2) throw lastErr;
            const waitMs = computeBackoffMs(attempt, {
              baseMs: 1200,
              maxMs: 12_000,
              retryAfterMs: classified.retryAfterMs,
            });
            await abortableSleep(waitMs, abortSignal);
          }
        }
        throw lastErr;
      }, abortSignal);
    });
    embeddings.push(value);
  }
  return embeddings;
}
