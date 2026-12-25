import React, { useState } from 'react';
import { ExternalLink, Loader2, Telescope } from 'lucide-react';
import type { ModelSettings, ResearchReport } from '../types';

interface GapResponse {
  topic: string;
  analysis: {
    verifiedFindings?: string[];
    unexploredQuestions?: string[];
    methodologicalLimitations?: string[];
    conflictingEvidence?: string[];
    hypotheses?: Array<{ statement: string; suggestedMethod: string }>;
    futureDirections?: string[];
  };
  papers: Array<{ title: string; year?: number; url?: string; origin: string }>;
  modelUsed: string;
  tokensUsed: number;
}

export const GapFinder: React.FC<{ reports: ResearchReport[]; settings: ModelSettings }> = ({ reports, settings }) => {
  const [topic, setTopic] = useState(reports[0]?.query ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<GapResponse | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 3) {
      setError('Enter a research topic to scan.');
      return;
    }
    setBusy(true); setError('');
    try {
      const matched = reports.find((r) => r.query === topic);
      const res = await fetch('/api/gaps/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          sourceText: matched?.markdown.slice(0, 6000),
          model: settings.defaultModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gap analysis failed.');
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Telescope className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            Research Gap Finder
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Queries arXiv, OpenAlex, and Crossref live, clearly separating <strong>verified findings</strong> reported in papers from <strong>proposed research gaps</strong> and testable hypotheses.
          </p>
        </div>

        <form onSubmit={handleAnalyze} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g., Hallucination mitigation in multilingual retrieval-augmented generation"
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60 text-sm"
          />
          <button type="submit" disabled={busy} className="btn-aurora inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap disabled:opacity-60">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Telescope className="w-4 h-4" />}
            {busy ? 'Scanning Literature...' : 'Identify Gaps'}
          </button>
        </form>
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </section>

      {result && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {[
              { title: 'Verified Findings (From Retrieved Papers)', items: result.analysis.verifiedFindings ?? [] },
              { title: 'Proposed Unexplored Questions (Gaps)', items: result.analysis.unexploredQuestions ?? [] },
              { title: 'Methodological Limitations', items: result.analysis.methodologicalLimitations ?? [] },
              { title: 'Conflicting Findings', items: result.analysis.conflictingEvidence ?? [] },
              { title: 'Future Research Directions', items: result.analysis.futureDirections ?? [] },
            ].map((panel) => (
              <section key={panel.title} className="glass-card rounded-2xl p-4 space-y-2.5">
                <h2 className="font-semibold text-sm text-slate-900 dark:text-slate-100">{panel.title}</h2>
                {panel.items.length === 0 ? (
                  <p className="text-slate-500">None reported for this batch.</p>
                ) : (
                  <ul className="list-disc pl-4 space-y-1.5 text-slate-700 dark:text-slate-300">
                    {panel.items.map((it, i) => <li key={i}>{it}</li>)}
                  </ul>
                )}
              </section>
            ))}
          </div>

          {result.analysis.hypotheses && result.analysis.hypotheses.length > 0 && (
            <section className="glass-card rounded-2xl p-5 space-y-3 text-xs">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Suggested Testable Hypotheses</h2>
              <div className="grid md:grid-cols-2 gap-3">
                {result.analysis.hypotheses.map((h, i) => (
                  <div key={i} className="glass-subtle rounded-xl p-3 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{h.statement}</div>
                    <div className="text-slate-600 dark:text-slate-400">Validation method: {h.suggestedMethod}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {result.papers.length > 0 && (
            <section className="glass-card rounded-2xl p-5 space-y-2 text-xs">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Source Literature ({result.papers.length})</h2>
              <div className="divide-y divide-slate-200/50 dark:divide-slate-800/60">
                {result.papers.map((p, i) => (
                  <div key={i} className="py-2 flex items-start justify-between gap-2">
                    <span className="text-slate-700 dark:text-slate-300">
                      <strong className="font-mono text-cyan-600 dark:text-cyan-400">[P{i + 1}]</strong> {p.title} ({p.year ?? 'n.d.'} · {p.origin})
                    </span>
                    {p.url && (
                      <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-cyan-400 inline-flex items-center gap-1 shrink-0 hover:underline">
                        Open <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
