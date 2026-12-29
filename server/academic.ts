import type { SourceItem } from '../src/types.ts';
import {
  AsyncQueueLimiter,
  SingleflightCache,
  abortableSleep,
  computeBackoffMs,
  makeCacheKey,
  parseRetryAfterMs,
} from './rateControl.ts';

const academicQueues: Record<string, AsyncQueueLimiter> = {
  arxiv: new AsyncQueueLimiter('arxiv', 1, 1500),
  openalex: new AsyncQueueLimiter('openalex', 2, 250),
  crossref: new AsyncQueueLimiter('crossref', 2, 250),
  pubmed: new AsyncQueueLimiter('pubmed', 1, 400),
  semantic_scholar: new AsyncQueueLimiter('semantic_scholar', 1, 1200),
};

const academicCache = new SingleflightCache<SourceItem[]>('academic_search', 15 * 60_000, 160);

export function getAcademicRateControlStatus() {
  return {
    cache: academicCache.stats(),
    queues: Object.fromEntries(Object.entries(academicQueues).map(([k, q]) => [k, q.stats()])),
  };
}

export const ACADEMIC_PROVIDERS = [
  {
    id: 'arxiv',
    name: 'arXiv',
    requiresKey: false,
    rateLimitNote: 'Public API — ~1 request / 3s recommended; preprints (CS, Physics, Math, Q-Bio).',
    baseUrl: 'https://export.arxiv.org/api/query',
  },
  {
    id: 'openalex',
    name: 'OpenAlex',
    requiresKey: false,
    rateLimitNote: 'Public polite pool — 100k req/day; 250M+ scholarly works with citation counts.',
    baseUrl: 'https://api.openalex.org/works',
  },
  {
    id: 'crossref',
    name: 'Crossref',
    requiresKey: false,
    rateLimitNote: 'Public REST API — DOI metadata, journals, publishers, and references.',
    baseUrl: 'https://api.crossref.org/works',
  },
  {
    id: 'pubmed',
    name: 'PubMed (NCBI E-utilities)',
    requiresKey: false,
    rateLimitNote: 'Public API — ~3 req/s without NCBI key; biomedical & clinical literature.',
    baseUrl: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils',
  },
  {
    id: 'semantic_scholar',
    name: 'Semantic Scholar',
    requiresKey: false,
    rateLimitNote: 'Optional server-side API key; unauthenticated requests share global quota.',
    baseUrl: 'https://api.semanticscholar.org/graph/v1/paper/search',
  },
];

async function fetchWithTimeout(
  url: string,
  timeoutMs = 10000,
  provider?: string,
  maxRetries = 2
): Promise<Response> {
  const queue = provider ? academicQueues[provider] : undefined;
  // Never send the optional key to any other provider or on a redirected request.
  const semanticKey = provider === 'semantic_scholar' &&
    new URL(url).origin === 'https://api.semanticscholar.org'
    ? process.env.SEMANTIC_SCHOLAR_API_KEY?.trim()
    : undefined;
  if (semanticKey && !/^[A-Za-z0-9_-]{16,256}$/.test(semanticKey)) {
    throw new Error('Semantic Scholar API key is malformed. Ask the administrator to update the server configuration.');
  }
  const doFetch = async (): Promise<Response> => {
    let lastRes: Response | null = null;
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          ...(semanticKey ? { redirect: 'error' as const } : {}),
          headers: {
            ...(semanticKey ? { 'x-api-key': semanticKey } : {}),
            'User-Agent': 'ResearchMind-AI/1.0 (mailto:researchmind-app@example.org)',
            Accept: 'application/json, application/atom+xml, text/xml;q=0.9',
          },
        });
        if (res.status === 429 || res.status === 503 || res.status === 502) {
          lastRes = res;
          if (attempt === maxRetries) return res;
          const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
          const waitMs = computeBackoffMs(attempt, {
            baseMs: 1200,
            maxMs: 12_000,
            retryAfterMs,
          });
          await abortableSleep(waitMs);
          continue;
        }
        return res;
      } catch (err) {
        lastErr = err;
        if (attempt === maxRetries) throw err;
        await abortableSleep(computeBackoffMs(attempt, { baseMs: 900, maxMs: 6000 }));
      } finally {
        clearTimeout(timer);
      }
    }
    if (lastRes) return lastRes;
    throw lastErr ?? new Error('Academic fetch failed');
  };
  return queue ? queue.enqueue(doFetch) : doFetch();
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractAbstractFromInvertedIndex(index?: Record<string, number[]>): string | undefined {
  if (!index) return undefined;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const pos of positions) {
      if (pos < 400) words[pos] = word;
    }
  }
  const text = words.filter(Boolean).join(' ').trim();
  return text || undefined;
}

export async function searchArxiv(query: string, limit = 6): Promise<SourceItem[]> {
  const encoded = encodeURIComponent(query);
  const url = `https://export.arxiv.org/api/query?search_query=all:${encoded}&start=0&max_results=${Math.min(limit, 20)}&sortBy=relevance`;
  const res = await fetchWithTimeout(url, 10000, 'arxiv');
  if (res.status === 429) {
    const secs = Math.max(1, Math.ceil((parseRetryAfterMs(res.headers.get('retry-after')) ?? 10_000) / 1000));
    throw new Error(`arXiv rate limit reached (HTTP 429). Retry after ${secs}s.`);
  }
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  const now = new Date().toISOString();

  return entries.map((entry, idx) => {
    const title = decodeXmlEntities(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? 'Untitled');
    const summary = decodeXmlEntities(entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ?? '');
    const idUrl = (entry.match(/<id>([\s\S]*?)<\/id>/)?.[1] ?? '').trim();
    const published = (entry.match(/<published>([\s\S]*?)<\/published>/)?.[1] ?? '').trim();
    const year = published ? parseInt(published.slice(0, 4), 10) : undefined;
    const authorMatches = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) =>
      decodeXmlEntities(m[1])
    );
    const doiMatch = entry.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/);
    const doi = doiMatch ? doiMatch[1].trim() : undefined;

    return {
      id: `arxiv_${idx}_${Date.now()}`,
      title,
      url: idUrl || undefined,
      doi,
      authors: authorMatches.slice(0, 8),
      year: Number.isFinite(year) ? year : undefined,
      venue: 'arXiv Preprint',
      publishedDate: published ? published.slice(0, 10) : undefined,
      abstract: summary.slice(0, 1400),
      snippet: summary.slice(0, 320),
      origin: 'arxiv' as const,
      retrievedAt: now,
    };
  });
}

export async function searchOpenAlex(query: string, limit = 8, dateFrom?: string, dateTo?: string): Promise<SourceItem[]> {
  const filters: string[] = [];
  if (dateFrom) filters.push(`from_publication_date:${dateFrom}`);
  if (dateTo) filters.push(`to_publication_date:${dateTo}`);
  const filterParam = filters.length ? `&filter=${encodeURIComponent(filters.join(','))}` : '';
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${Math.min(limit, 25)}${filterParam}`;
  const res = await fetchWithTimeout(url, 10000, 'openalex');
  if (res.status === 429) {
    const secs = Math.max(1, Math.ceil((parseRetryAfterMs(res.headers.get('retry-after')) ?? 5000) / 1000));
    throw new Error(`OpenAlex rate limit reached (HTTP 429). Retry after ${secs}s.`);
  }
  if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      doi?: string;
      title?: string;
      publication_year?: number;
      publication_date?: string;
      cited_by_count?: number;
      authorships?: Array<{ author?: { display_name?: string } }>;
      primary_location?: { landing_page_url?: string; source?: { display_name?: string } };
      abstract_inverted_index?: Record<string, number[]>;
    }>;
  };
  const now = new Date().toISOString();

  return (data.results ?? []).map((w, idx) => {
    const cleanDoi = w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//i, '') : undefined;
    const abstract = extractAbstractFromInvertedIndex(w.abstract_inverted_index);
    return {
      id: `oa_${idx}_${Date.now()}`,
      title: w.title || 'Untitled Work',
      url: w.primary_location?.landing_page_url || w.doi || w.id,
      doi: cleanDoi,
      authors: (w.authorships ?? [])
        .map((a) => a.author?.display_name)
        .filter((x): x is string => Boolean(x))
        .slice(0, 8),
      year: w.publication_year,
      venue: w.primary_location?.source?.display_name || 'OpenAlex Indexed',
      publishedDate: w.publication_date,
      abstract: abstract?.slice(0, 1400),
      snippet: abstract?.slice(0, 320),
      origin: 'openalex' as const,
      citationCount: w.cited_by_count,
      retrievedAt: now,
    };
  });
}

export async function searchCrossref(query: string, limit = 6): Promise<SourceItem[]> {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${Math.min(limit, 20)}`;
  const res = await fetchWithTimeout(url, 10000, 'crossref');
  if (res.status === 429) {
    const secs = Math.max(1, Math.ceil((parseRetryAfterMs(res.headers.get('retry-after')) ?? 5000) / 1000));
    throw new Error(`Crossref rate limit reached (HTTP 429). Retry after ${secs}s.`);
  }
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  const data = (await res.json()) as {
    message?: {
      items?: Array<{
        DOI?: string;
        URL?: string;
        title?: string[];
        author?: Array<{ given?: string; family?: string }>;
        issued?: { 'date-parts'?: number[][] };
        'container-title'?: string[];
        'is-referenced-by-count'?: number;
        abstract?: string;
      }>;
    };
  };
  const now = new Date().toISOString();

  return (data.message?.items ?? []).map((item, idx) => {
    const year = item.issued?.['date-parts']?.[0]?.[0];
    const cleanAbstract = item.abstract
      ? item.abstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      : undefined;
    return {
      id: `cr_${idx}_${Date.now()}`,
      title: item.title?.[0] || 'Untitled Publication',
      url: item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : undefined),
      doi: item.DOI,
      authors: (item.author ?? [])
        .map((a) => [a.given, a.family].filter(Boolean).join(' '))
        .filter(Boolean)
        .slice(0, 8),
      year: typeof year === 'number' ? year : undefined,
      venue: item['container-title']?.[0] || 'Crossref Registered',
      publishedDate: year ? `${year}` : undefined,
      abstract: cleanAbstract?.slice(0, 1400),
      snippet: cleanAbstract?.slice(0, 320),
      origin: 'crossref' as const,
      citationCount: item['is-referenced-by-count'],
      retrievedAt: now,
    };
  });
}

export async function searchPubMed(query: string, limit = 6): Promise<SourceItem[]> {
  const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}&retmode=json&retmax=${Math.min(limit, 15)}`;
  const searchRes = await fetchWithTimeout(searchUrl, 10000, 'pubmed');
  if (searchRes.status === 429) throw new Error('PubMed rate limit reached (HTTP 429). Retry after 3s.');
  if (!searchRes.ok) throw new Error(`PubMed esearch HTTP ${searchRes.status}`);
  const searchJson = (await searchRes.json()) as {
    esearchresult?: { idlist?: string[] };
  };
  const ids = searchJson.esearchresult?.idlist ?? [];
  if (ids.length === 0) return [];

  const summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`;
  const sumRes = await fetchWithTimeout(summaryUrl, 10000, 'pubmed');
  if (sumRes.status === 429) throw new Error('PubMed rate limit reached (HTTP 429). Retry after 3s.');
  if (!sumRes.ok) throw new Error(`PubMed esummary HTTP ${sumRes.status}`);
  const sumJson = (await sumRes.json()) as {
    result?: Record<
      string,
      {
        uid?: string;
        title?: string;
        authors?: Array<{ name?: string }>;
        pubdate?: string;
        fulljournalname?: string;
        source?: string;
        articleids?: Array<{ idtype?: string; value?: string }>;
      }
    >;
  };

  const now = new Date().toISOString();
  return ids
    .map((id, idx) => {
      const rec = sumJson.result?.[id];
      if (!rec) return null;
      const yearMatch = rec.pubdate?.match(/\b(19|20)\d{2}\b/);
      const doi = rec.articleids?.find((a) => a.idtype === 'doi')?.value;
      return {
        id: `pm_${idx}_${id}`,
        title: (rec.title || 'Untitled PubMed Article').replace(/\.$/, ''),
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
        doi,
        authors: (rec.authors ?? []).map((a) => a.name || '').filter(Boolean).slice(0, 8),
        year: yearMatch ? parseInt(yearMatch[0], 10) : undefined,
        venue: rec.fulljournalname || rec.source || 'PubMed Indexed',
        publishedDate: rec.pubdate,
        snippet: `PubMed ID: ${id} — indexed in ${rec.fulljournalname || rec.source || 'MEDLINE'}.`,
        origin: 'pubmed' as const,
        retrievedAt: now,
      } as SourceItem;
    })
    .filter((x): x is SourceItem => x !== null);
}

export async function searchSemanticScholar(query: string, limit = 6): Promise<SourceItem[]> {
  const fields = 'title,abstract,authors,year,venue,citationCount,externalIds,url,publicationDate';
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${Math.min(limit, 15)}&fields=${fields}`;
  const res = await fetchWithTimeout(url, 10000, 'semantic_scholar', 1);
  if (res.status === 429) {
    const secs = Math.max(1, Math.ceil((parseRetryAfterMs(res.headers.get('retry-after')) ?? 10_000) / 1000));
    throw new Error(`Semantic Scholar rate limit reached (HTTP 429). Other academic sources remain available. Retry after ${secs}s.`);
  }
  if (res.status === 401 || res.status === 403) throw new Error('Semantic Scholar access was denied. Check the server API key or try other sources.');
  if (!res.ok) throw new Error(`Semantic Scholar HTTP ${res.status}`);
  const data = (await res.json()) as {
    data?: Array<{
      paperId?: string;
      title?: string;
      abstract?: string;
      authors?: Array<{ name?: string }>;
      year?: number;
      venue?: string;
      citationCount?: number;
      externalIds?: { DOI?: string; ArXiv?: string };
      url?: string;
      publicationDate?: string;
    }>;
  };
  const now = new Date().toISOString();

  return (data.data ?? []).map((p, idx) => ({
    id: `ss_${idx}_${p.paperId ?? Date.now()}`,
    title: p.title || 'Untitled Paper',
    url: p.url || (p.externalIds?.DOI ? `https://doi.org/${p.externalIds.DOI}` : undefined),
    doi: p.externalIds?.DOI,
    authors: (p.authors ?? []).map((a) => a.name || '').filter(Boolean).slice(0, 8),
    year: p.year,
    venue: p.venue || 'Semantic Scholar',
    publishedDate: p.publicationDate,
    abstract: p.abstract?.slice(0, 1400),
    snippet: p.abstract?.slice(0, 320),
    origin: 'semantic_scholar' as const,
    citationCount: p.citationCount,
    retrievedAt: now,
  }));
}

export function scoreSourceCredibility(source: SourceItem): {
  score: number;
  basis: string[];
} {
  let score = 45;
  const basis: string[] = [];

  if (source.origin === 'pubmed') {
    score += 25;
    basis.push('Indexed in PubMed/MEDLINE biomedical database (+25)');
  } else if (source.origin === 'crossref') {
    score += 20;
    basis.push('Registered via Crossref publisher metadata (+20)');
  } else if (source.origin === 'openalex') {
    score += 18;
    basis.push('Indexed in OpenAlex scholarly graph (+18)');
  } else if (source.origin === 'semantic_scholar') {
    score += 18;
    basis.push('Indexed in Semantic Scholar corpus (+18)');
  } else if (source.origin === 'arxiv') {
    score += 14;
    basis.push('arXiv preprint server — not yet formally peer-reviewed (+14)');
  } else if (source.origin === 'web') {
    const urlLower = (source.url || '').toLowerCase();
    if (urlLower.includes('.gov') || urlLower.includes('.edu') || urlLower.includes('.ac.')) {
      score += 28;
      basis.push('Government or academic domain (.gov/.edu/.ac) (+28)');
    } else if (
      urlLower.includes('nature.com') ||
      urlLower.includes('science.org') ||
      urlLower.includes('ieee.org') ||
      urlLower.includes('acm.org') ||
      urlLower.includes('springer.com') ||
      urlLower.includes('nih.gov') ||
      urlLower.includes('who.int')
    ) {
      score += 24;
      basis.push('Established scientific or institutional publisher domain (+24)');
    } else if (urlLower.startsWith('https://')) {
      score += 6;
      basis.push('HTTPS web source — verify editorial authority independently (+6)');
    }
  } else if (source.origin === 'upload' || source.origin === 'rag') {
    score += 15;
    basis.push('User-provided document in local knowledge base (+15)');
  }

  if (source.doi) {
    score += 10;
    basis.push('Has persistent DOI identifier (+10)');
  }
  if (source.authors && source.authors.length > 0) {
    score += 5;
    basis.push(`Attributed to ${source.authors.length} author(s) (+5)`);
  }
  if (typeof source.citationCount === 'number' && source.citationCount >= 50) {
    score += 10;
    basis.push(`High scholarly citation count (${source.citationCount}) (+10)`);
  } else if (typeof source.citationCount === 'number' && source.citationCount >= 10) {
    score += 5;
    basis.push(`Moderate scholarly citation count (${source.citationCount}) (+5)`);
  }
  const currentYear = new Date().getFullYear();
  if (source.year && currentYear - source.year <= 4) {
    score += 5;
    basis.push(`Recent publication year (${source.year}) (+5)`);
  }

  if (source.isDuplicate) {
    score -= 10;
    basis.push('Duplicate metadata detected across sources (-10)');
  }

  return {
    score: Math.max(10, Math.min(100, score)),
    basis,
  };
}

export function deduplicateSources(sources: SourceItem[]): SourceItem[] {
  const seenDoi = new Set<string>();
  const seenTitle = new Set<string>();
  const seenUrl = new Set<string>();

  return sources.map((s) => {
    const normDoi = s.doi?.toLowerCase().trim();
    const normTitle = s.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
    const normUrl = s.url?.toLowerCase().replace(/\/+$/, '').trim();

    let isDuplicate = false;
    if (normDoi && seenDoi.has(normDoi)) isDuplicate = true;
    else if (normTitle.length > 12 && seenTitle.has(normTitle)) isDuplicate = true;
    else if (normUrl && seenUrl.has(normUrl)) isDuplicate = true;

    if (normDoi) seenDoi.add(normDoi);
    if (normTitle.length > 12) seenTitle.add(normTitle);
    if (normUrl) seenUrl.add(normUrl);

    const dupItem = { ...s, isDuplicate };
    const { score, basis } = scoreSourceCredibility(dupItem);
    return { ...dupItem, credibilityScore: score, credibilityBasis: basis };
  });
}

export async function searchAcademicMulti(params: {
  query: string;
  providers?: string[];
  limitPerProvider?: number;
  dateFrom?: string;
  dateTo?: string;
}): Promise<{
  papers: SourceItem[];
  providerStatus: Array<{
    provider: string;
    ok: boolean;
    count: number;
    error?: string;
    elapsedMs: number;
    cached?: boolean;
    rateLimited?: boolean;
  }>;
}> {
  const activeProviders =
    params.providers && params.providers.length > 0
      ? params.providers
      : ['arxiv', 'openalex', 'crossref', 'pubmed', 'semantic_scholar'];
  const limit = Math.min(Math.max(params.limitPerProvider ?? 5, 2), 15);
  const runLimit = new AsyncQueueLimiter('academic_multi_batch', 2, 150);

  const tasks = activeProviders.map((provider) =>
    runLimit.enqueue(async () => {
      const started = Date.now();
      const cacheKey = makeCacheKey('acad', {
        provider,
        query: params.query.trim().toLowerCase(),
        limit,
        dateFrom: params.dateFrom ?? '',
        dateTo: params.dateTo ?? '',
      });
      try {
        const { value: items, fromCache } = await academicCache.run(cacheKey, async () => {
          if (provider === 'arxiv') return searchArxiv(params.query, limit);
          if (provider === 'openalex') return searchOpenAlex(params.query, limit, params.dateFrom, params.dateTo);
          if (provider === 'crossref') return searchCrossref(params.query, limit);
          if (provider === 'pubmed') return searchPubMed(params.query, limit);
          if (provider === 'semantic_scholar') return searchSemanticScholar(params.query, limit);
          throw new Error(`Unknown provider: ${provider}`);
        });

        return {
          items,
          status: {
            provider,
            ok: true,
            count: items.length,
            elapsedMs: Date.now() - started,
            cached: fromCache,
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          items: [] as SourceItem[],
          status: {
            provider,
            ok: false,
            count: 0,
            error: msg,
            elapsedMs: Date.now() - started,
            rateLimited: msg.includes('429') || msg.toLowerCase().includes('rate limit'),
          },
        };
      }
    })
  );

  const results = await Promise.all(tasks);
  const all = results.flatMap((r) => r.items);
  const deduped = deduplicateSources(all);
  return {
    papers: deduped,
    providerStatus: results.map((r) => r.status),
  };
}

