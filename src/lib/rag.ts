import type { KnowledgeChunk } from '../types';
import { cosineSimilarityStrings, cosineSimilarityVectors, lemmatize, removeStopwords, tokenize } from './nlp';

const SYNONYM_EXPANSIONS: Record<string, string[]> = {
  ai: ['artificial intelligence', 'machine learning', 'neural'],
  llm: ['large language model', 'transformer', 'generative'],
  rag: ['retrieval augmented generation', 'vector search', 'grounding'],
  nlp: ['natural language processing', 'text analysis', 'linguistics'],
  eval: ['evaluation', 'benchmark', 'metric', 'precision', 'recall'],
  accuracy: ['precision', 'performance', 'score'],
  citation: ['reference', 'source', 'grounding', 'doi'],
  bias: ['fairness', 'hallucination', 'limitation', 'error'],
  telugu: ['dravidian', 'indic', 'code-mixed', 'tenglish'],
  health: ['medical', 'clinical', 'biomedical', 'patient'],
};

export function chunkText(
  text: string,
  opts: { chunkSize?: number; overlap?: number } = {}
): string[] {
  const chunkSize = opts.chunkSize ?? 850;
  const overlap = opts.overlap ?? 140;
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= chunkSize) return [normalized];

  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + chunkSize, normalized.length);
    if (end < normalized.length) {
      const lastPeriod = normalized.lastIndexOf('. ', end);
      const lastNewline = normalized.lastIndexOf('\n', end);
      const breakAt = Math.max(lastPeriod + 1, lastNewline);
      if (breakAt > start + chunkSize * 0.45) {
        end = breakAt;
      }
    }
    const piece = normalized.slice(start, end).trim();
    if (piece.length > 0) chunks.push(piece);
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

export function expandQuery(query: string): { original: string; expanded: string; addedTerms: string[] } {
  const tokens = tokenize(query).map((t) => t.toLowerCase());
  const added = new Set<string>();
  for (const t of tokens) {
    const syns = SYNONYM_EXPANSIONS[t];
    if (syns) syns.forEach((s) => added.add(s));
  }
  const addedTerms = Array.from(added);
  return {
    original: query,
    expanded: addedTerms.length > 0 ? `${query} ${addedTerms.join(' ')}` : query,
    addedTerms,
  };
}

function bm25Score(queryTokens: string[], docTokens: string[], avgLen: number, df: Map<string, number>, N: number): number {
  const k1 = 1.5;
  const b = 0.75;
  const tf = new Map<string, number>();
  for (const t of docTokens) tf.set(t, (tf.get(t) ?? 0) + 1);

  let score = 0;
  for (const qt of queryTokens) {
    const f = tf.get(qt) ?? 0;
    if (f === 0) continue;
    const nq = df.get(qt) ?? 0;
    const idf = Math.log((N - nq + 0.5) / (nq + 0.5) + 1);
    const num = f * (k1 + 1);
    const denom = f + k1 * (1 - b + b * (docTokens.length / Math.max(avgLen, 1)));
    score += idf * (num / denom);
  }
  return score;
}

export interface RetrievalHit {
  chunk: KnowledgeChunk;
  score: number;
  keywordScore: number;
  semanticScore: number;
  rerankBoost: number;
  strategyUsed: 'keyword' | 'semantic' | 'hybrid';
}

export function retrieveChunks(params: {
  query: string;
  chunks: KnowledgeChunk[];
  queryEmbedding?: number[];
  strategy: 'keyword' | 'semantic' | 'hybrid';
  useQueryExpansion?: boolean;
  topK?: number;
  sourceTypeFilter?: string;
  yearFromFilter?: number;
}): {
  hits: RetrievalHit[];
  expandedTerms: string[];
  latencyMs: number;
} {
  const started = performance.now();
  const topK = params.topK ?? 6;
  const expansion = params.useQueryExpansion ? expandQuery(params.query) : { original: params.query, expanded: params.query, addedTerms: [] };

  let pool = params.chunks;
  if (params.sourceTypeFilter && params.sourceTypeFilter !== 'all') {
    pool = pool.filter((c) => c.sourceType === params.sourceTypeFilter);
  }
  if (params.yearFromFilter) {
    pool = pool.filter((c) => !c.metadata.year || c.metadata.year >= params.yearFromFilter!);
  }
  if (pool.length === 0) {
    return { hits: [], expandedTerms: expansion.addedTerms, latencyMs: Math.round(performance.now() - started) };
  }

  const qTokens = removeStopwords(tokenize(expansion.expanded).map((t) => lemmatize(t))).kept;
  const origQueryTokens = new Set(removeStopwords(tokenize(params.query).map((t) => t.toLowerCase())).kept);

  // Build BM25 corpus stats
  const docTokenLists = pool.map((c) => removeStopwords(tokenize(`${c.documentTitle} ${c.text}`).map((t) => lemmatize(t))).kept);
  const df = new Map<string, number>();
  let totalLen = 0;
  for (const list of docTokenLists) {
    totalLen += list.length;
    for (const unique of new Set(list)) df.set(unique, (df.get(unique) ?? 0) + 1);
  }
  const avgLen = totalLen / pool.length;
  const N = pool.length;

  const rawScored = pool.map((chunk, idx) => {
    const kw = bm25Score(qTokens, docTokenLists[idx], avgLen, df, N);
    let sem = 0;
    if (params.queryEmbedding?.length && chunk.embedding?.length && params.queryEmbedding.length === chunk.embedding.length) {
      sem = Math.max(0, cosineSimilarityVectors(params.queryEmbedding, chunk.embedding));
    } else {
      sem = cosineSimilarityStrings(expansion.expanded, `${chunk.documentTitle} ${chunk.text}`).similarity;
    }

    // Rerank boost for exact phrase / title matches
    const lowerText = chunk.text.toLowerCase();
    const lowerTitle = chunk.documentTitle.toLowerCase();
    let rerankBoost = 0;
    if (lowerText.includes(params.query.toLowerCase())) rerankBoost += 0.15;
    if (lowerTitle.includes(params.query.toLowerCase())) rerankBoost += 0.12;
    for (const ot of origQueryTokens) {
      if (lowerTitle.includes(ot)) rerankBoost += 0.03;
    }

    return { chunk, kw, sem, rerankBoost };
  });

  // Reciprocal Rank Fusion (RRF) for hybrid mode
  const kwRank = [...rawScored].sort((a, b) => b.kw - a.kw);
  const semRank = [...rawScored].sort((a, b) => b.sem - a.sem);
  const kwRankMap = new Map(kwRank.map((item, i) => [item.chunk.id, i + 1]));
  const semRankMap = new Map(semRank.map((item, i) => [item.chunk.id, i + 1]));
  const maxKw = Math.max(...rawScored.map((r) => r.kw), 1e-6);

  const hits: RetrievalHit[] = rawScored
    .map((r) => {
      const kNorm = r.kw / maxKw;
      let score = 0;
      if (params.strategy === 'keyword') {
        score = kNorm + r.rerankBoost * 0.4;
      } else if (params.strategy === 'semantic') {
        score = r.sem + r.rerankBoost * 0.4;
      } else {
        const kR = kwRankMap.get(r.chunk.id) ?? pool.length;
        const sR = semRankMap.get(r.chunk.id) ?? pool.length;
        const rrf = (1 / (60 + kR) + 1 / (60 + sR)) * 31; // scaled ~[0..1]
        score = 0.55 * rrf + 0.25 * kNorm + 0.2 * r.sem + r.rerankBoost * 0.35;
      }

      return {
        chunk: r.chunk,
        score: Number(score.toFixed(4)),
        keywordScore: Number(kNorm.toFixed(4)),
        semanticScore: Number(r.sem.toFixed(4)),
        rerankBoost: Number(r.rerankBoost.toFixed(3)),
        strategyUsed: params.strategy,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return {
    hits,
    expandedTerms: expansion.addedTerms,
    latencyMs: Number((performance.now() - started).toFixed(2)),
  };
}
