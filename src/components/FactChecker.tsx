import React, { useState } from 'react';
import { ExternalLink, Loader2, ShieldCheck } from 'lucide-react';
import { detectDuplicatesInList } from '../lib/citations';
import type { ClaimVerification, ModelSettings, SourceItem } from '../types';

export const FactChecker: React.FC<{ settings: ModelSettings }> = ({ settings }) => {
  const [inputText, setInputText] = useState('');
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    overallSummary: string;
    contradictions: string[];
    claims: ClaimVerification[];
    sources: SourceItem[];
  } | null>(null);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inputText.trim().length < 10) {
      setError('Enter at least 10 characters containing factual claims to verify.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/fact-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputText: inputText.trim(),
          useWebSearch,
          model: settings.defaultModel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Fact verification failed.');
      setResult(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification error.');
    } finally {
      setBusy(false);
    }
  };

  const dupInfo = result ? detectDuplicatesInList(result.sources) : { duplicates: [] };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Fact Verification & Source Intelligence</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Extracts testable claims, checks live Google Search grounding evidence, detects contradictions & duplicates, and explains every source credibility heuristic.
          </p>
        </div>

        <form onSubmit={handleCheck} className="space-y-3">
          <textarea
            rows={5}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Paste a paragraph, abstract, news claim, or research excerpt to fact-check claim by claim..."
            className="w-full p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={useWebSearch}
                onChange={(e) => setUseWebSearch(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Verify against live Google Search grounding
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              {busy ? 'Verifying...' : 'Verify Claims'}
            </button>
          </div>
        </form>

        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </section>

      {result && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Assessment Summary</h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{result.overallSummary}</p>
            <p className="text-[11px] text-slate-500">
              Note: Confidence scores reflect model evaluation against retrieved evidence and are not guaranteed factual truth.
            </p>
            {result.contradictions.length > 0 && (
              <div className="mt-3 p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                <div className="font-semibold">Potential Contradictions Detected</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {result.contradictions.map((c, i) => <li key={i}>{c}</li>)}
                </ul>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold">Extracted Claims ({result.claims.length})</h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {result.claims.map((c) => (
                <div key={c.id} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{c.claim}</span>
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        c.status === 'supported'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : c.status === 'contradicted'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {c.status.replace('_', ' ')} · {(c.confidence * 100).toFixed(0)}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">Basis: {c.basis}</p>
                  {c.recommendation && <p className="text-xs text-indigo-600 dark:text-indigo-400">{c.recommendation}</p>}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Retrieved Evidence Sources ({result.sources.length})</h2>
              {dupInfo.duplicates.length > 0 && (
                <span className="text-xs text-amber-600">{dupInfo.duplicates.length} duplicate(s) flagged</span>
              )}
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {result.sources.map((s) => (
                <div key={s.id} className="py-2.5 flex flex-col gap-1 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{s.title}</span>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">Rubric {s.credibilityScore ?? 50}/100</span>
                  </div>
                  {s.url && (
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline w-fit">
                      {s.url} <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {s.credibilityBasis && (
                    <div className="text-[11px] text-slate-500">{s.credibilityBasis.join(' · ')}</div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
