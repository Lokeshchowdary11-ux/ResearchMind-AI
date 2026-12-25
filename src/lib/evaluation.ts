import type { EvaluationMetrics, EvaluationQueryDetail, KnowledgeChunk, ResearchReport } from '../types';
import { retrieveChunks } from './rag';

export interface BenchmarkDataset {
  id: string;
  name: string;
  description: string;
  documents: KnowledgeChunk[];
  queries: Array<{ id: string; query: string; relevantDocIds: string[] }>;
}

const makeDoc = (id: string, title: string, text: string, year: number): KnowledgeChunk => ({
  id: `chunk_${id}`,
  collectionId: 'benchmark',
  documentId: id,
  documentTitle: title,
  sourceType: 'paper',
  text,
  chunkIndex: 0,
  metadata: { year },
  createdAt: '2026-01-01T00:00:00.000Z',
});

export const BENCHMARK_DATASETS: BenchmarkDataset[] = [
  {
    id: 'ai_rag_nlp_v1',
    name: 'AI, RAG & Information Retrieval Corpus (12 docs · 6 labeled queries)',
    description: 'Curated labeled evaluation benchmark covering hybrid retrieval, citation grounding, hallucination mitigation, and Telugu-English code-mixed NLP.',
    documents: [
      makeDoc('d1', 'Retrieval-Augmented Generation for Knowledge-Intensive NLP', 'Retrieval-augmented generation combines parametric language models with non-parametric dense retrieval indices to improve factual grounding and reduce hallucination on open-domain QA.', 2020),
      makeDoc('d2', 'Hybrid BM25 and Dense Vector Search with Reciprocal Rank Fusion', 'Reciprocal Rank Fusion merges lexical BM25 rankings with dense semantic vector rankings without score normalization, consistently improving Recall@K and Mean Reciprocal Rank across BEIR benchmarks.', 2023),
      makeDoc('d3', 'Evaluating Citation Faithfulness in Long-Form Synthesis', 'Citation coverage measures the fraction of generated claims carrying a source pointer, while evidence support rate checks whether the cited passage actually entails the claim text.', 2024),
      makeDoc('d4', 'Mitigating LLM Hallucinations via Multi-Agent Fact Verification', 'Separating claim extraction from evidence retrieval and contradiction checking reduces unsupported factual assertions compared with single-pass generation.', 2025),
      makeDoc('d5', 'Telugu-English Code-Mixed Sentiment Analysis Benchmarks', 'Code-mixing between Dravidian Telugu script, Romanized Tenglish tokens, and English vocabulary challenges monolingual tokenizers; Code-Mixing Index quantifies lexical alternation density.', 2023),
      makeDoc('d6', 'Query Expansion Using Domain Ontologies and Synonyms', 'Expanding short user queries with domain synonyms raises recall for sparse lexical retrievers like TF-IDF and BM25 when phrasing differs from source abstracts.', 2021),
      makeDoc('d7', 'TF-IDF Term Weighting in Scientific Literature Search', 'Term frequency inverse document frequency weights rare technical terms highly, providing fast deterministic lexical baselines with sub-millisecond retrieval latency.', 2019),
      makeDoc('d8', 'Biomedical Named Entity Recognition with PubMed Corpora', 'PubMed abstracts support clinical entity extraction across genes, diseases, drugs, and randomized controlled trial outcomes using standardized identifiers.', 2022),
      makeDoc('d9', 'Overlapping Document Chunking Strategies for RAG', 'Fixed-size character chunking with 15 percent overlap preserves cross-sentence context across boundary splits better than non-overlapping segments during multi-document QA.', 2024),
      makeDoc('d10', 'Source Credibility Assessment Using Scholarly Metadata', 'Persistent DOIs, peer-reviewed venue indexing, citation counts, and cross-source deduplication provide transparent signals for ranking academic evidence.', 2023),
      makeDoc('d11', 'Measuring Semantic Similarity with Cosine Vector Metrics', 'Cosine similarity measures angular closeness between high-dimensional term or embedding vectors, invariant to document length variations.', 2020),
      makeDoc('d12', 'Prompt Injection Defense for External Web Retrieval', 'Untrusted scraped web pages must be isolated in delimiter blocks and sanitized to prevent embedded instructions from overriding agent system prompts.', 2025),
    ],
    queries: [
      { id: 'q1', query: 'How does hybrid BM25 and dense vector fusion improve Recall@K and MRR?', relevantDocIds: ['d2', 'd7', 'd11'] },
      { id: 'q2', query: 'How do you measure citation coverage and evidence support in RAG reports?', relevantDocIds: ['d3', 'd1', 'd4'] },
      { id: 'q3', query: 'What challenges arise in Telugu-English Tenglish code-mixed sentiment analysis?', relevantDocIds: ['d5'] },
      { id: 'q4', query: 'How can hallucinations be reduced with multi-agent fact verification and grounding?', relevantDocIds: ['d4', 'd1', 'd3'] },
      { id: 'q5', query: 'Why use overlapping document chunking and query expansion in RAG?', relevantDocIds: ['d9', 'd6', 'd1'] },
      { id: 'q6', query: 'How to defend external web retrieval against prompt injection attacks?', relevantDocIds: ['d12', 'd10'] },
    ],
  },
];

export function runRetrievalBenchmark(
  dataset: BenchmarkDataset,
  strategy: 'tfidf' | 'semantic' | 'hybrid',
  k = 3,
  useQueryExpansion = true
): { metrics: EvaluationMetrics; details: EvaluationQueryDetail[] } {
  const mappedStrategy = strategy === 'tfidf' ? 'keyword' : strategy;
  const details: EvaluationQueryDetail[] = [];

  let sumP = 0;
  let sumR = 0;
  let sumMrr = 0;
  let sumLatency = 0;
  let coveredQueries = 0;

  for (const q of dataset.queries) {
    const res = retrieveChunks({
      query: q.query,
      chunks: dataset.documents,
      strategy: mappedStrategy,
      useQueryExpansion: strategy === 'hybrid' ? useQueryExpansion : false,
      topK: k,
    });

    const retrievedDocIds = res.hits.map((h) => h.chunk.documentId);
    const relSet = new Set(q.relevantDocIds);
    const hitsAtK = retrievedDocIds.filter((id) => relSet.has(id)).length;
    const precisionAtK = hitsAtK / Math.max(k, 1);
    const recallAtK = hitsAtK / Math.max(relSet.size, 1);

    let rr = 0;
    for (let i = 0; i < retrievedDocIds.length; i++) {
      if (relSet.has(retrievedDocIds[i])) {
        rr = 1 / (i + 1);
        break;
      }
    }

    sumP += precisionAtK;
    sumR += recallAtK;
    sumMrr += rr;
    sumLatency += res.latencyMs;
    if (hitsAtK > 0) coveredQueries++;

    details.push({
      queryId: q.id,
      query: q.query,
      relevantIds: q.relevantDocIds,
      retrievedIds: retrievedDocIds,
      precisionAtK: Number(precisionAtK.toFixed(3)),
      recallAtK: Number(recallAtK.toFixed(3)),
      reciprocalRank: Number(rr.toFixed(3)),
      latencyMs: res.latencyMs,
    });
  }

  const n = Math.max(dataset.queries.length, 1);
  const avgP = sumP / n;
  const avgR = sumR / n;
  const f1 = avgP + avgR > 0 ? (2 * avgP * avgR) / (avgP + avgR) : 0;

  return {
    metrics: {
      strategy,
      precision: Number(avgP.toFixed(3)),
      recall: Number(avgR.toFixed(3)),
      f1: Number(f1.toFixed(3)),
      precisionAtK: Number(avgP.toFixed(3)),
      recallAtK: Number(avgR.toFixed(3)),
      mrr: Number((sumMrr / n).toFixed(3)),
      avgLatencyMs: Number((sumLatency / n).toFixed(2)),
      citationCoverage: Number((coveredQueries / n).toFixed(3)),
      evidenceSupportRate: Number((avgR).toFixed(3)),
      queryCount: n,
    },
    details,
  };
}

export function evaluateWorkspaceReports(reports: ResearchReport[]): {
  reportCount: number;
  avgCitationCoverage: number;
  avgEvidenceSupport: number;
  avgLatencySec: number;
  agentDurations: Array<{ agent: string; avgMs: number; runs: number }>;
} {
  if (reports.length === 0) {
    return { reportCount: 0, avgCitationCoverage: 0, avgEvidenceSupport: 0, avgLatencySec: 0, agentDurations: [] };
  }

  let citSum = 0;
  let evSum = 0;
  let latSum = 0;
  const agentMap = new Map<string, { sum: number; count: number }>();

  for (const r of reports) {
    citSum += r.dataMetrics?.verifiedCitationPct ?? 0;
    evSum += r.dataMetrics?.evidenceCoveragePct ?? 0;
    latSum += r.totalElapsedMs;
    for (const a of r.agents) {
      if (a.status === 'completed' && a.elapsedMs > 0) {
        const prev = agentMap.get(a.name) ?? { sum: 0, count: 0 };
        agentMap.set(a.name, { sum: prev.sum + a.elapsedMs, count: prev.count + 1 });
      }
    }
  }

  return {
    reportCount: reports.length,
    avgCitationCoverage: Number((citSum / reports.length).toFixed(1)),
    avgEvidenceSupport: Number((evSum / reports.length).toFixed(1)),
    avgLatencySec: Number((latSum / reports.length / 1000).toFixed(1)),
    agentDurations: Array.from(agentMap.entries()).map(([agent, v]) => ({
      agent: agent.replace(' Agent', ''),
      avgMs: Math.round(v.sum / v.count),
      runs: v.count,
    })),
  };
}
