import React, { useState } from 'react';
import { ExternalLink, Loader2, Scale } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ModelSettings } from '../types';

interface DebateResult {
  topic: string;
  supporting: string;
  opposing: string;
  judge: {
    verdict?: string;
    confidenceNote?: string;
    contradictions?: string[];
    strongestSupport?: string;
    strongestOpposition?: string;
    synthesis?: string;
  };
  sources: Array<{ title: string; year?: number; url?: string; origin: string }>;
  modelUsed: string;
  totalTokens: number;
}

export const DebateArena: React.FC<{ settings: ModelSettings }> = ({ settings }) => {
  const [topic, setTopic] = useState('');
  const [context, setContext] = useState('');
  const [includeAcademic, setIncludeAcademic] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<DebateResult | null>(null);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 5) {
      setError('Enter a clear debate proposition (at least 5 characters).');
      return;
    }
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/debate/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          context: context.trim() || undefined,
          includeAcademic,
          model: settings.defaultModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Debate failed.');
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run debate.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Scale className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            AI Debate Arena (Supporting · Opposing · Judge)
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Three independent Gemini agents argue both sides of a proposition using live academic evidence from arXiv &amp; OpenAlex, then a neutral judge synthesizes contradictions.
          </p>
        </div>

        <form onSubmit={handleRun} className="space-y-3 text-xs">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g., Hybrid RAG outperforms long-context prompting for scientific fact verification"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60 text-sm"
          />
          <textarea
            rows={2}
            value={context}
            onChange={(e) => setContext(e.target.value)}
            placeholder="Optional context, constraints, or excerpt..."
            className="w-full px-3.5 py-2 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeAcademic}
                onChange={(e) => setIncludeAcademic(e.target.checked)}
                className="rounded border-slate-300 accent-cyan-500"
              />
              Ground arguments in live arXiv &amp; OpenAlex papers
            </label>
            <button type="submit" disabled={busy} className="btn-aurora inline-flex items-center gap-2 px-5 py-2 rounded-xl font-medium disabled:opacity-60">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scale className="w-4 h-4" />}
              {busy ? 'Agents Debating...' : 'Start 3-Agent Debate'}
            </button>
          </div>
        </form>
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </section>

      {result && (
        <div className="space-y-5">
          <div className="grid lg:grid-cols-2 gap-5">
            <section className="glass-card rounded-2xl p-5 space-y-3 border-cyan-400/30">
              <h2 className="text-sm font-semibold text-cyan-700 dark:text-cyan-400">Supporting Advocate Agent</h2>
              <article className="report-prose text-[13.5px] text-slate-800 dark:text-slate-200 max-h-[50dvh] overflow-y-auto pr-1">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.supporting}</ReactMarkdown>
              </article>
            </section>
            <section className="glass-card rounded-2xl p-5 space-y-3 border-violet-400/30">
              <h2 className="text-sm font-semibold text-violet-700 dark:text-violet-400">Opposing Skeptic Agent</h2>
              <article className="report-prose text-[13.5px] text-slate-800 dark:text-slate-200 max-h-[50dvh] overflow-y-auto pr-1">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.opposing}</ReactMarkdown>
              </article>
            </section>
          </div>

          <section className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Neutral Judge Verdict</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {result.modelUsed} · {result.totalTokens.toLocaleString()} tokens
              </span>
            </div>
            <div className="text-sm font-medium text-cyan-800 dark:text-cyan-300">{result.judge.verdict}</div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{result.judge.synthesis}</p>
            {result.judge.contradictions && result.judge.contradictions.length > 0 && (
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-slate-800 dark:text-slate-200">Key Contradictions Identified</div>
                <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                  {result.judge.contradictions.map((c, i) => <li key={i}>{c}</li>)}
                </ul>
              </div>
            )}
            {result.sources.length > 0 && (
              <div className="pt-3 border-t border-slate-200/50 dark:border-slate-800/60 space-y-1.5 text-xs">
                <div className="font-semibold text-slate-800 dark:text-slate-200">Retrieved Evidence ({result.sources.length})</div>
                {result.sources.map((s, i) => (
                  <div key={i} className="flex items-start justify-between gap-2 text-slate-600 dark:text-slate-400">
                    <span><strong className="font-mono text-cyan-600 dark:text-cyan-400">[S{i + 1}]</strong> {s.title} ({s.year ?? 'n.d.'})</span>
                    {s.url && (
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-600 dark:text-cyan-400 shrink-0 hover:underline">
                        Link <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
