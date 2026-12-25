import React, { useState } from 'react';
import { Download, Loader2, Play, Sparkles } from 'lucide-react';
import {
  analyzeSentimentLexicon,
  analyzeTeluguEnglishCodeMix,
  classifyEmotionsLexicon,
  classifyIntentHeuristic,
  computeTfIdf,
  cosineSimilarityStrings,
  detectLanguage,
  extractNerHeuristic,
  extractNgrams,
  extractiveSummarize,
  heuristicPosTag,
  lemmatize,
  porterStem,
  removeStopwords,
  segmentSentences,
  tokenize,
  topicModelCooccurrence,
} from '../lib/nlp';
import type { ModelSettings } from '../types';

type NlpAlgoId =
  | 'tokenize'
  | 'sentences'
  | 'stopwords'
  | 'stemming'
  | 'lemmatization'
  | 'pos'
  | 'ner'
  | 'sentiment'
  | 'emotion'
  | 'keywords'
  | 'tfidf'
  | 'ngrams'
  | 'topics'
  | 'similarity'
  | 'summarize'
  | 'language'
  | 'intent'
  | 'telugu_codemix';

const ALGOS: Array<{ id: NlpAlgoId; label: string; aiSupported: boolean; aiTask?: string }> = [
  { id: 'tokenize', label: 'Tokenization', aiSupported: false },
  { id: 'sentences', label: 'Sentence Segmentation', aiSupported: false },
  { id: 'stopwords', label: 'Stopword Removal', aiSupported: false },
  { id: 'stemming', label: 'Porter Stemming', aiSupported: false },
  { id: 'lemmatization', label: 'Lemmatization', aiSupported: false },
  { id: 'pos', label: 'POS Tagging', aiSupported: true, aiTask: 'pos' },
  { id: 'ner', label: 'Named Entity Recognition', aiSupported: true, aiTask: 'ner' },
  { id: 'sentiment', label: 'Sentiment Analysis', aiSupported: true, aiTask: 'sentiment' },
  { id: 'emotion', label: 'Emotion Classification', aiSupported: true, aiTask: 'emotion' },
  { id: 'keywords', label: 'Keyword Extraction', aiSupported: true, aiTask: 'keywords' },
  { id: 'tfidf', label: 'TF-IDF Matrix', aiSupported: false },
  { id: 'ngrams', label: 'N-Gram Analysis', aiSupported: false },
  { id: 'topics', label: 'Topic Modeling', aiSupported: true, aiTask: 'topics' },
  { id: 'similarity', label: 'Semantic Similarity', aiSupported: false },
  { id: 'summarize', label: 'Text Summarization', aiSupported: true, aiTask: 'summary' },
  { id: 'language', label: 'Language Detection', aiSupported: false },
  { id: 'intent', label: 'Intent Classification', aiSupported: true, aiTask: 'intent' },
  { id: 'telugu_codemix', label: 'Telugu-English Code-Mixed', aiSupported: true, aiTask: 'telugu_codemix' },
];

const SAMPLE_EN =
  'Hybrid BM25 and dense vector retrieval improves Recall@K significantly in Retrieval-Augmented Generation systems. However, hallucination risks remain when citations are not strictly verified against primary sources from PubMed or arXiv in 2025. ResearchMind AI evaluates precision, evidence coverage, and latency transparently.';
const SAMPLE_TE_MIX =
  'ఈ paper chala bagundi! Hybrid RAG retrieval accuracy 88% vachindi, kani latency koncham slow undi. Please summarize the main limitations and compare it with BM25 baseline.';

export const NlpLab: React.FC<{ settings: ModelSettings }> = ({ settings }) => {
  const [algo, setAlgo] = useState<NlpAlgoId>('telugu_codemix');
  const [text, setText] = useState(SAMPLE_TE_MIX);
  const [textB, setTextB] = useState(SAMPLE_EN);
  const [ngramN, setNgramN] = useState(2);
  const [summarySents, setSummarySents] = useState(2);
  const [resultSource, setResultSource] = useState<'deterministic' | 'model' | null>(null);
  const [output, setOutput] = useState<unknown>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const activeMeta = ALGOS.find((a) => a.id === algo)!;

  const runDeterministic = () => {
    setError('');
    setResultSource('deterministic');
    const tokens = tokenize(text);
    const sents = segmentSentences(text);
    const sw = removeStopwords(tokens);

    switch (algo) {
      case 'tokenize':
        setSteps([`Input length: ${text.length} chars`, `Regex Unicode tokenizer matched ${tokens.length} tokens.`]);
        setOutput({ count: tokens.length, tokens });
        break;
      case 'sentences':
        setSteps([`Split on sentence-ending punctuation (. ! ? ।).`, `Detected ${sents.length} sentence(s).`]);
        setOutput({ count: sents.length, sentences: sents });
        break;
      case 'stopwords':
        setSteps([`Started with ${tokens.length} tokens.`, `Removed ${sw.removed.length} English stopwords.`, `Kept ${sw.kept.length} content tokens.`]);
        setOutput(sw);
        break;
      case 'stemming': {
        const mapped = tokens.map((t) => ({ original: t, stem: porterStem(t) }));
        setSteps([`Tokenized ${tokens.length} tokens.`, 'Applied suffix-stripping Porter-style rules (preserving Telugu Unicode).']);
        setOutput(mapped);
        break;
      }
      case 'lemmatization': {
        const mapped = tokens.map((t) => ({ original: t, lemma: lemmatize(t) }));
        setSteps([`Tokenized ${tokens.length} tokens.`, 'Mapped irregulars via lookup dictionary + suffix rules.']);
        setOutput(mapped);
        break;
      }
      case 'pos':
        setSteps([`Tokenized ${tokens.length} tokens.`, 'Assigned Penn-style heuristic POS tags using closed-class lists & suffixes.']);
        setOutput(heuristicPosTag(tokens));
        break;
      case 'ner':
        setSteps(['Scanned dates, percentages, DOIs, URLs, acronyms, and capitalized phrases.']);
        setOutput(extractNerHeuristic(text));
        break;
      case 'sentiment':
        setSteps(['Tokenized text.', 'Scored against AFINN-inspired + Romanized Telugu lexicon with negation handling.']);
        setOutput(analyzeSentimentLexicon(text));
        break;
      case 'emotion':
        setSteps(['Counted emotion lexicon hits across 7 categories (joy, trust, anticipation, surprise, fear, sadness, anger).']);
        setOutput(classifyEmotionsLexicon(text));
        break;
      case 'keywords':
      case 'tfidf': {
        const rows = computeTfIdf(text);
        setSteps([`Segmented into ${sents.length} sentence-documents.`, 'Computed normalized TF, smoothed IDF = log((N+1)/(df+1))+1, and TF×IDF.']);
        setOutput(rows);
        break;
      }
      case 'ngrams': {
        const rows = extractNgrams(text, ngramN, 20);
        setSteps([`Generated sliding window ${ngramN}-grams over ${tokens.length} tokens.`, 'Filtered stopword-only n-grams.']);
        setOutput(rows);
        break;
      }
      case 'topics':
        setSteps(['Extracted top TF-IDF terms.', 'Seeded topic clusters and assigned remaining keywords by sentence co-occurrence.']);
        setOutput(topicModelCooccurrence(text, 4));
        break;
      case 'similarity':
        setSteps(['Tokenized & lemmatized Text A and Text B.', 'Computed bag-of-words cosine similarity and Jaccard overlap.']);
        setOutput(cosineSimilarityStrings(text, textB));
        break;
      case 'summarize':
        setSteps([`Segmented ${sents.length} sentences.`, `Ranked sentences by normalized TF-IDF salience and picked top ${summarySents}.`]);
        setOutput(extractiveSummarize(text, summarySents));
        break;
      case 'language':
        setSteps(['Counted Unicode code points (Telugu U+0C00–U+0C7F, Devanagari, Latin).', 'Checked Romanized Telugu lexicon hits.']);
        setOutput(detectLanguage(text));
        break;
      case 'intent':
        setSteps(['Matched interrogative, comparative, argumentative, instructional, reporting, and request cues.']);
        setOutput(classifyIntentHeuristic(text));
        break;
      case 'telugu_codemix':
        setSteps([
          `Tokenized ${tokens.length} mixed-script tokens.`,
          'Classified Telugu Unicode script (TE-SCRIPT), Romanized Telugu lexicon (TE-ROMAN), and English (EN).',
          'Computed Code-Mixing Index (CMI = 1 − maxLangShare) and intra-sentential switch count.',
        ]);
        setOutput(analyzeTeluguEnglishCodeMix(text));
        break;
    }
  };

  const runAiModel = async () => {
    if (!activeMeta.aiTask) return;
    setLoading(true);
    setError('');
    setResultSource('model');
    try {
      const res = await fetch('/api/nlp/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.trim(),
          task: activeMeta.aiTask,
          model: settings.defaultModel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'AI NLP analysis failed.');
      setSteps([
        `Dispatched to server route /api/nlp/analyze (${json.model}).`,
        `Tokens reported: ${json.tokensUsed || 'n/a'}.`,
        'Output is model-generated (probabilistic prediction, not deterministic rule output).',
      ]);
      setOutput(json.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Model prediction failed.');
    } finally {
      setLoading(false);
    }
  };

  const exportJson = () => {
    if (!output) return;
    const payload = { algorithm: algo, mode: resultSource, intermediateSteps: steps, result: output };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nlp-${algo}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto grid lg:grid-cols-12 gap-5 items-start">
      <aside className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1">
        <div className="px-2 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100">NLP Algorithms (18)</div>
        {ALGOS.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => {
              setAlgo(a.id);
              setOutput(null);
              setSteps([]);
              setError('');
            }}
            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
              algo === a.id
                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className="truncate">{a.label}</span>
            {a.aiSupported && <span className="text-[10px] font-mono text-slate-400">AI</span>}
          </button>
        ))}
      </aside>

      <div className="lg:col-span-9 space-y-4">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{activeMeta.label}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compare exact deterministic algorithms against optional Gemini model predictions.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setText(SAMPLE_EN)}
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Sample English
              </button>
              <button
                type="button"
                onClick={() => setText(SAMPLE_TE_MIX)}
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Sample Telugu-English
              </button>
            </div>
          </div>

          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Enter custom text (English, Telugu, or Telugu-English code-mixed)..."
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
          />

          {algo === 'similarity' && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Comparison Text B</label>
              <textarea
                rows={3}
                value={textB}
                onChange={(e) => setTextB(e.target.value)}
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {algo === 'ngrams' && (
              <label className="text-xs flex items-center gap-2 text-slate-600 dark:text-slate-400">
                N:
                <select value={ngramN} onChange={(e) => setNgramN(Number(e.target.value))} className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                  <option value={2}>Bigrams (2)</option>
                  <option value={3}>Trigrams (3)</option>
                  <option value={4}>4-grams</option>
                </select>
              </label>
            )}
            {algo === 'summarize' && (
              <label className="text-xs flex items-center gap-2 text-slate-600 dark:text-slate-400">
                Sentences:
                <input type="number" min={1} max={6} value={summarySents} onChange={(e) => setSummarySents(Number(e.target.value))} className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </label>
            )}

            <button
              type="button"
              onClick={runDeterministic}
              disabled={!text.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" /> Run Deterministic Algorithm
            </button>
            {activeMeta.aiSupported && (
              <button
                type="button"
                onClick={runAiModel}
                disabled={loading || !text.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Run Gemini Prediction
              </button>
            )}
            {output !== null && (
              <button
                type="button"
                onClick={exportJson}
                className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
            )}
          </div>

          {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
        </section>

        {output !== null && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Processed Output</h2>
              <span className="text-xs font-mono text-slate-500">
                Source: {resultSource === 'model' ? `AI Model Prediction (${settings.defaultModel})` : 'Deterministic Algorithm (Local)'}
              </span>
            </div>

            {steps.length > 0 && (
              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <div className="font-semibold text-slate-700 dark:text-slate-300">Intermediate Pipeline Steps</div>
                <ol className="list-decimal pl-5 space-y-0.5">
                  {steps.map((s, i) => <li key={i}>{s}</li>)}
                </ol>
              </div>
            )}

            {/* Specialized clean visual for Telugu-English deterministic output */}
            {algo === 'telugu_codemix' && resultSource === 'deterministic' && typeof output === 'object' && output !== null && 'tokens' in output && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500">Matrix Language</div>
                    <div className="font-semibold mt-0.5">{(output as ReturnType<typeof analyzeTeluguEnglishCodeMix>).matrixLanguage}</div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500">Code-Mix Index</div>
                    <div className="font-semibold font-mono tabular-nums mt-0.5">{(output as ReturnType<typeof analyzeTeluguEnglishCodeMix>).codeMixIndex}%</div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500">Switch Points</div>
                    <div className="font-semibold font-mono tabular-nums mt-0.5">{(output as ReturnType<typeof analyzeTeluguEnglishCodeMix>).switchPoints}</div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500">Lexical Sentiment</div>
                    <div className="font-semibold mt-0.5">{(output as ReturnType<typeof analyzeTeluguEnglishCodeMix>).sentiment.label}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {(output as ReturnType<typeof analyzeTeluguEnglishCodeMix>).tokens.map((t, i) => (
                    <span
                      key={i}
                      className={`px-2 py-0.5 rounded border ${
                        t.tag === 'TE-SCRIPT'
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-300'
                          : t.tag === 'TE-ROMAN'
                            ? 'border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'
                            : 'border-slate-200 bg-slate-50 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {t.token} <span className="text-[10px] font-mono opacity-70">{t.tag}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-96">
              {JSON.stringify(output, null, 2)}
            </pre>
          </section>
        )}
      </div>
    </div>
  );
};
