import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { BRANDING } from '../config/branding';
import {
  formatCitation,
  parseBibTeX,
  toBibTeX,
  toRIS,
  type CitationEntry,
} from '../lib/citationFormats';
import {
  extractAuthErrorCode,
  formatFirebaseAuthError,
  getAuthDebugLog,
  isRecoverableGoogleAuthError,
  logAuthDebugEvent,
  validateFirebaseConfig,
} from '../lib/firebase';
import { chunkText, expandQuery, retrieveChunks } from '../lib/rag';
import {
  chiSquareGoodnessOfFit,
  computeDescriptiveStats,
  correlationAndRegression,
  estimateSampleSize,
  oneSampleTTest,
  oneWayAnova,
  parseNumberList,
  welchTTest,
} from '../lib/stats';

describe('Scientific Statistics Library (src/lib/stats.ts)', () => {
  it('parses numbers and counts missing tokens', () => {
    const res = parseNumberList('10, 20; NA\n30 n/a 40');
    expect(res.values).toEqual([10, 20, 30, 40]);
    expect(res.missingCount).toBe(2);
  });

  it('computes accurate descriptive stats & CI95', () => {
    const d = computeDescriptiveStats([2, 4, 4, 4, 5, 5, 7, 9], 1);
    expect(d).not.toBeNull();
    expect(d!.count).toBe(8);
    expect(d!.missingCount).toBe(1);
    expect(d!.mean).toBeCloseTo(5, 6);
    expect(d!.median).toBeCloseTo(4.5, 6);
    expect(d!.min).toBe(2);
    expect(d!.max).toBe(9);
    expect(d!.ci95[0]).toBeLessThan(d!.mean);
    expect(d!.ci95[1]).toBeGreaterThan(d!.mean);
  });

  it('computes Welch t-test and detects strong separation', () => {
    const res = welchTTest([10, 11, 12, 10.5, 11.5], [20, 21, 19.5, 20.5, 22]);
    expect(res).not.toBeNull();
    expect(res!.meanDiff).toBeCloseTo(-9.6, 4);
    expect(res!.pValue).toBeLessThan(0.001);
  });

  it('computes one-sample t-test, correlation, ANOVA, chi-square, and sample size', () => {
    const one = oneSampleTTest([10, 12, 11, 13, 14], 10);
    expect(one).not.toBeNull();
    expect(one!.tStat).toBeGreaterThan(0);

    const corr = correlationAndRegression([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
    expect(corr).not.toBeNull();
    expect(corr!.pearsonR).toBeCloseTo(1, 6);
    expect(corr!.slope).toBeCloseTo(2, 6);
    expect(corr!.r2).toBeCloseTo(1, 6);

    const anova = oneWayAnova([[1, 2, 1.5], [5, 6, 5.5], [10, 11, 10.5]]);
    expect(anova).not.toBeNull();
    expect(anova!.pValue).toBeLessThan(0.001);

    const chi = chiSquareGoodnessOfFit([50, 50], [50, 50]);
    expect(chi).not.toBeNull();
    expect(chi!.chiSq).toBeCloseTo(0, 6);
    expect(chi!.pValue).toBeCloseTo(1, 4);

    const n = estimateSampleSize(0.5, 0.05, 0.8);
    expect(n).toBeGreaterThan(50);
    expect(n).toBeLessThan(80);
  });
});

describe('Citation Formatter & BibTeX/RIS (src/lib/citationFormats.ts)', () => {
  const sample: CitationEntry = {
    id: 'cit_1',
    title: 'Highly accurate protein structure prediction with AlphaFold',
    authors: ['John Jumper', 'Richard Evans', 'Demis Hassabis'],
    year: 2021,
    venue: 'Nature',
    volume: '596',
    pages: '583-589',
    doi: '10.1038/s41586-021-03819-2',
    type: 'journal',
  };

  it('formats all 6 citation styles accurately', () => {
    expect(formatCitation(sample, 'APA')).toContain('Jumper, J.');
    expect(formatCitation(sample, 'APA')).toContain('https://doi.org/10.1038/s41586-021-03819-2');
    expect(formatCitation(sample, 'IEEE', 3)).toMatch(/^\[3\]/);
    expect(formatCitation(sample, 'MLA')).toContain('et al.');
    expect(formatCitation(sample, 'Harvard')).toContain('Available at:');
    expect(formatCitation(sample, 'Chicago')).toContain('(2021)');
    expect(formatCitation(sample, 'Vancouver', 2)).toMatch(/^2\./);
  });

  it('round-trips BibTeX and generates valid RIS', () => {
    const bib = toBibTeX(sample);
    expect(bib).toContain('@article{Jumper2021');
    const parsed = parseBibTeX(bib);
    expect(parsed.length).toBe(1);
    expect(parsed[0].title).toBe(sample.title);
    expect(parsed[0].year).toBe(2021);
    expect(parsed[0].doi).toBe(sample.doi);

    const ris = toRIS(sample);
    expect(ris).toContain('TY  - JOUR');
    expect(ris).toContain('ER  -');
  });
});

describe('Hybrid RAG Utilities (src/lib/rag.ts)', () => {
  it('chunks long text with overlap and expands domain queries', () => {
    const text = 'AlphaFold transformed protein folding research. '.repeat(35);
    const pieces = chunkText(text, { chunkSize: 300, overlap: 60 });
    expect(pieces.length).toBeGreaterThan(2);
    expect(chunkText('Short text.')).toEqual(['Short text.']);

    const exp = expandQuery('RAG evaluation accuracy');
    expect(exp.addedTerms.length).toBeGreaterThan(0);
  });

  it('ranks relevant chunks above unrelated chunks in hybrid mode', () => {
    const chunks = [
      {
        id: 'c1',
        collectionId: 'col1',
        documentId: 'd1',
        documentTitle: 'Hybrid RAG Retrieval',
        sourceType: 'paper' as const,
        text: 'Reciprocal Rank Fusion combines BM25 keyword scores with dense vector cosine similarity.',
        chunkIndex: 0,
        metadata: { year: 2024 },
        createdAt: '2024-01-01T00:00:00Z',
      },
      {
        id: 'c2',
        collectionId: 'col1',
        documentId: 'd2',
        documentTitle: 'Marine Coral Bleaching',
        sourceType: 'paper' as const,
        text: 'Rising ocean surface temperatures cause symbiotic algae expulsion in tropical reefs.',
        chunkIndex: 0,
        metadata: { year: 2023 },
        createdAt: '2023-01-01T00:00:00Z',
      },
    ];
    const res = retrieveChunks({
      query: 'Reciprocal Rank Fusion BM25',
      chunks,
      strategy: 'hybrid',
      useQueryExpansion: true,
      topK: 2,
    });
    expect(res.hits[0].chunk.id).toBe('c1');
    expect(res.hits[0].score).toBeGreaterThan(res.hits[1].score);
  });
});

describe('Firebase Auth Error Mapping & Diagnostics (src/lib/firebase.ts)', () => {
  const EXPECTED_CODES = [
    'auth/internal-error',
    'auth/unauthorized-domain',
    'auth/popup-blocked',
    'auth/popup-closed-by-user',
    'auth/cancelled-popup-request',
    'auth/operation-not-allowed',
    'auth/invalid-api-key',
    'auth/app-not-authorized',
    'auth/network-request-failed',
    'auth/account-exists-with-different-credential',
    'auth/invalid-credential',
    'auth/wrong-password',
    'auth/user-not-found',
    'auth/email-already-in-use',
    'auth/weak-password',
    'auth/invalid-email',
    'auth/too-many-requests',
    'auth/requires-recent-login',
    'auth/user-disabled',
    'auth/expired-action-code',
    'auth/invalid-action-code',
  ];

  it('maps every required auth/* code to a helpful user-facing message (local unit test only, not live OAuth)', () => {
    for (const code of EXPECTED_CODES) {
      const msg = formatFirebaseAuthError({ code }, 'example.run.app');
      expect(msg.length).toBeGreaterThan(15);
      expect(msg).not.toContain('undefined');
    }
    expect(formatFirebaseAuthError({ code: 'auth/unauthorized-domain' }, 'test.example.com')).toContain('test.example.com');
    expect(formatFirebaseAuthError({ code: 'auth/internal-error' })).toContain('Standalone Tab');
    expect(extractAuthErrorCode({ code: 'auth/internal-error' })).toBe('auth/internal-error');
    expect(isRecoverableGoogleAuthError('auth/internal-error')).toBe(true);
    expect(isRecoverableGoogleAuthError('auth/wrong-password')).toBe(false);
  });

  it('validates Firebase config without exposing API keys and records sanitized debug events', () => {
    const status = validateFirebaseConfig();
    expect(status.ok).toBe(true);
    expect(status.missingKeys).toEqual([]);
    expect(status.projectId).toBe('gentle-casing-1m2sj');
    expect(status.hasApiKey).toBe(true);
    expect('apiKey' in status).toBe(false);

    logAuthDebugEvent('unit_test_event', 'auth/internal-error', 'sanitized note');
    const logs = getAuthDebugLog();
    expect(logs[0].event).toBe('unit_test_event');
    expect(logs[0].code).toBe('auth/internal-error');
  });
});

describe('Branding & PWA Icon Assets Suite', () => {
  const root = path.resolve(import.meta.dirname, '..', '..');
  const requiredAssets = [
    'public/favicon.svg',
    'public/favicon.ico',
    'public/icon.svg',
    'public/apple-touch-icon.png',
    'public/pwa-192x192.png',
    'public/pwa-512x512.png',
    'public/pwa-maskable-512x512.png',
    'public/branding/logo-full.svg',
    'public/branding/logo-monogram.svg',
    'public/branding/logo-monochrome.svg',
    'public/branding/logo-maskable.svg',
    'public/branding/icon-16x16.png',
    'public/branding/icon-32x32.png',
    'public/branding/icon-48x48.png',
    'public/branding/icon-64x64.png',
    'public/branding/icon-128x128.png',
    'public/branding/icon-180x180.png',
    'public/branding/icon-192x192.png',
    'public/branding/icon-512x512.png',
    'public/branding/icon-1024x1024.png',
  ];

  it('has every required non-empty SVG, PNG, and ICO branding asset', () => {
    for (const rel of requiredAssets) {
      const full = path.join(root, rel);
      expect(fs.existsSync(full), `Missing asset: ${rel}`).toBe(true);
      const stat = fs.statSync(full);
      expect(stat.size, `Empty asset: ${rel}`).toBeGreaterThan(200);
    }
  });
});

describe('Turn-5 Official Branding, 3D Logo & Mandatory Auth Gate', () => {
  const root = path.resolve(import.meta.dirname, '..', '..');

  it('enforces exact immutable official project identity and dynamic copyright', () => {
    expect(BRANDING.appName).toBe('ResearchMind AI');
    expect(BRANDING.projectTitle).toBe(
      'Multi-Agent Intelligent Research Operating System Using NLP, RAG and Generative AI'
    );
    expect(BRANDING.tagline).toBe('Discover. Analyze. Innovate.');
    expect(BRANDING.developerName).toBe('LOKESH CHANNAMALLU');
    expect(BRANDING.developerCredit).toBe('Powered by LOKESH CHANNAMALLU');
    expect(BRANDING.copyrightYear()).toBe(new Date().getFullYear());
    expect(BRANDING.copyrightLine()).toBe(
      `© ${new Date().getFullYear()} ResearchMind AI. All rights reserved.`
    );
    expect(Object.isFrozen(BRANDING)).toBe(true);
  });

  it('ships BrandLogo3D, DeveloperCredit, AppFooter, and LegalModals components', () => {
    for (const rel of [
      'src/config/branding.ts',
      'src/components/BrandLogo3D.tsx',
      'src/components/DeveloperCredit.tsx',
      'src/components/AppFooter.tsx',
      'src/components/LegalModals.tsx',
    ]) {
      const full = path.join(root, rel);
      expect(fs.existsSync(full), `Missing file: ${rel}`).toBe(true);
      expect(fs.statSync(full).size, `Empty file: ${rel}`).toBeGreaterThan(500);
    }
  });

  it('removes guest access from AuthViews, App startup, SecurityPanel, and server /api/auth/guest', () => {
    const authViews = fs.readFileSync(path.join(root, 'src/components/AuthViews.tsx'), 'utf8');
    expect(authViews).not.toContain('onContinueAsGuest');
    expect(authViews).not.toContain('Continue in Guest Demo');
    expect(authViews).toContain('BrandLogoMark');
    expect(authViews).toContain('#155E75');

    const appTsx = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
    expect(appTsx).not.toContain('createGuestSession');
    expect(appTsx).not.toContain('onContinueAsGuest');
    expect(appTsx).toContain('LabBackground');
    expect(appTsx).toContain('/verify-email');
    expect(appTsx).toContain('/login');
    expect(appTsx).toContain('/dashboard');

    const securityPanel = fs.readFileSync(path.join(root, 'src/components/SecurityPanel.tsx'), 'utf8');
    expect(securityPanel).not.toContain('New Guest Session');
    expect(securityPanel).not.toContain('onCreateGuestSession');

    const serverTs = fs.readFileSync(path.join(root, 'server.ts'), 'utf8');
    expect(serverTs).toContain("app.post('/api/auth/guest'");
    expect(serverTs).toContain('403');
    expect(serverTs).toContain('Guest access is disabled');
  });
});

describe('Rate Control, Backoff, Queue, Cache & Quota Circuit Breaker (server/rateControl.ts)', () => {
  it('distinguishes retryable 429 bursts from exhausted daily quotas and parses Retry-After', async () => {
    const {
      classifyUpstreamError,
      parseRetryAfterMs,
      computeBackoffMs,
      AsyncQueueLimiter,
      SingleflightCache,
      QuotaCircuitBreaker,
      compactPromptText,
    } = await import('../../server/rateControl');

    const burst = classifyUpstreamError(new Error('429 RESOURCE_EXHAUSTED: Please retry in 7.5s'), 'gemini');
    expect(burst.status).toBe(429);
    expect(burst.source).toBe('gemini_rate_limit');
    expect(burst.retryable).toBe(true);
    expect(burst.isDailyQuota).toBe(false);
    expect(burst.retryAfterSeconds).toBe(8);

    const daily = classifyUpstreamError(
      new Error('429 RESOURCE_EXHAUSTED: GenerateRequestsPerDayPerProjectPerModel limit: 0'),
      'gemini'
    );
    expect(daily.status).toBe(429);
    expect(daily.source).toBe('gemini_daily_quota');
    expect(daily.retryable).toBe(false);
    expect(daily.isDailyQuota).toBe(true);

    expect(parseRetryAfterMs('12')).toBe(12000);
    expect(parseRetryAfterMs(null, '"retryDelay":"5s"')).toBe(5000);
    expect(computeBackoffMs(1, { baseMs: 1000, maxMs: 10000, random: () => 0.5 })).toBe(1500);
    expect(computeBackoffMs(0, { retryAfterMs: 4000, random: () => 0 })).toBe(4000);

    // Queue concurrency limit
    const q = new AsyncQueueLimiter('test_q', 1, 0);
    let running = 0;
    let maxRunning = 0;
    await Promise.all(
      [1, 2, 3].map(() =>
        q.enqueue(async () => {
          running++;
          maxRunning = Math.max(maxRunning, running);
          await new Promise((r) => setTimeout(r, 15));
          running--;
        })
      )
    );
    expect(maxRunning).toBe(1);

    // Singleflight duplicate coalescing & caching
    const cache = new SingleflightCache<string>('test_cache', 5000, 10);
    let calls = 0;
    const [a, b] = await Promise.all([
      cache.run('k1', async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 15));
        return 'ok';
      }),
      cache.run('k1', async () => {
        calls++;
        return 'ok';
      }),
    ]);
    expect(calls).toBe(1);
    expect(a.value).toBe('ok');
    expect(b.coalesced).toBe(true);
    const c = await cache.run('k1', async () => {
      calls++;
      return 'should_not_run';
    });
    expect(calls).toBe(1);
    expect(c.fromCache).toBe(true);

    // Circuit breaker trips and resets cleanly
    const cb = new QuotaCircuitBreaker();
    expect(cb.check().open).toBe(false);
    cb.trip('daily exhausted', 60_000, 'gemini_daily_quota');
    expect(cb.check().open).toBe(true);
    cb.reset();
    expect(cb.check().open).toBe(false);

    // Token compaction trims redundant whitespace
    expect(compactPromptText('hello    world\n\n\n\nline2', 100)).toBe('hello world\n\nline2');
  });
});

