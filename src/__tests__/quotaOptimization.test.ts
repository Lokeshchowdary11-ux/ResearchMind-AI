import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL,
  LIGHT_MODEL,
  getRateControlStatus,
  isGeminiDailyQuotaOpen,
  isValidGeminiApiKey,
  isGeminiModelQuotaOpen,
  resetGeminiDailyQuotaBreaker,
  resolveLightModel,
} from '../../server/gemini.ts';
import { classifyUpstreamError } from '../../server/rateControl.ts';

describe('Gemini quota classification & optimization', () => {
  it('identifies zero-tier paid model RESOURCE_EXHAUSTED with model, quotaId, project and stops retries', () => {
    const raw = JSON.stringify({
      error: {
        code: 429,
        status: 'RESOURCE_EXHAUSTED',
        message: 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-4-neon',
        details: [
          {
            violations: [
              {
                quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests',
                quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
                quotaValue: '0',
                quotaDimensions: { model: 'gemini-4-neon', location: 'global' },
              },
            ],
          },
          { metadata: { consumer: 'projects/123456789' } },
        ],
      },
    });
    const info = classifyUpstreamError(new Error(raw), 'gemini', { model: 'gemini-4-neon' });
    expect(info.status).toBe(429);
    expect(info.isDailyQuota).toBe(true);
    expect(info.retryable).toBe(false);
    expect(info.quotaType).toBe('zero_tier_limit');
    expect(info.model).toBe('gemini-4-neon');
    expect(info.quotaId).toBe('GenerateRequestsPerDayPerProjectPerModel-FreeTier');
    expect(info.quotaValue).toBe('0');
    expect(info.project).toBe('projects/123456789');
    expect(info.suggestedModel).toBe('gemini-3.5-flash-lite');
  });

  it('stops retries on daily quota exhaustion and parses retry hint', () => {
    const err = new Error(
      '429 RESOURCE_EXHAUSTED: GenerateRequestsPerDayPerProjectPerModel-FreeTier exceeded for model: gemini-helium. Please retry in 42s.'
    );
    const info = classifyUpstreamError(err, 'gemini', { model: 'gemini-helium' });
    expect(info.isDailyQuota).toBe(true);
    expect(info.retryable).toBe(false);
    expect(info.quotaType).toBe('daily');
    expect(info.model).toBe('gemini-helium');
    expect(info.retryAfterSeconds).toBe(42);
  });

  it('classifies per-minute 429 as retryable per_minute limit with retryAfterSeconds', () => {
    const err = new Error(
      '429 RESOURCE_EXHAUSTED: GenerateRequestsPerMinutePerProjectPerModel-FreeTier limit: 15 model: gemini-3.5-flash-lite. Please retry in 12.5s.'
    );
    const info = classifyUpstreamError(err, 'gemini', { model: 'gemini-3.5-flash-lite' });
    expect(info.isDailyQuota).toBe(false);
    expect(info.retryable).toBe(true);
    expect(info.quotaType).toBe('per_minute');
    expect(info.retryAfterSeconds).toBe(13);
    expect(info.suggestedModel).toBeUndefined();
  });

  it('routes lightweight tasks to gemini-3.5-flash-lite unless caller explicitly picks a non-default model', () => {
    expect(resolveLightModel(undefined)).toBe(LIGHT_MODEL);
    expect(resolveLightModel('')).toBe(LIGHT_MODEL);
    expect(resolveLightModel(DEFAULT_MODEL)).toBe(LIGHT_MODEL);
    expect(resolveLightModel('gemini-4-hydrogen')).toBe('gemini-4-hydrogen');
    expect(resolveLightModel('unknown-model')).toBe(LIGHT_MODEL);
  });

  it('exposes per-model usage tracking and breaker state without leaking secrets', () => {
    resetGeminiDailyQuotaBreaker();
    const status = getRateControlStatus();
    expect(status.defaultModel).toBe('gemini-helium');
    expect(status.recommendedLightModel).toBe('gemini-3.5-flash-lite');
    expect(status.paidModels).toContain('gemini-4-neon');
    expect(status.usage.totals.requests).toBeGreaterThanOrEqual(0);
    expect(isGeminiModelQuotaOpen('gemini-3.5-flash-lite')).toBe(false);
    expect(isGeminiDailyQuotaOpen()).toBe(false);
  });
});


describe('Gemini configuration safety', () => {
  it('rejects pasted dotenv blocks, whitespace and missing keys', () => {
    expect(isValidGeminiApiKey(undefined)).toBe(false);
    expect(isValidGeminiApiKey('NODE_OPTIONS=--experimental-require-module\nAPP_URL=https://example.test')).toBe(false);
    expect(isValidGeminiApiKey('a'.repeat(20) + '\n' + 'b'.repeat(20))).toBe(false);
    expect(isValidGeminiApiKey('a'.repeat(39))).toBe(true);
  });
  it('never echoes invalid HTTP header values to the client', () => {
    const diagnostic = 'private-placeholder-value';
    const classified = classifyUpstreamError(new TypeError(`Headers.append: "${diagnostic}" is an invalid header value`), 'gemini');
    expect(classified.code).toBe('UPSTREAM_CONFIGURATION_ERROR');
    expect(classified.retryable).toBe(false);
    expect(classified.message).not.toContain(diagnostic);
  });
});
