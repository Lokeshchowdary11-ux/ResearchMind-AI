import React, { useMemo, useState } from 'react';
import { Check, HelpCircle, ListChecks, Loader2, Search, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ModelSettings, SourceItem } from '../types';

type ScreeningDecision = 'unscreened' | 'include' | 'exclude' | 'maybe';

export const SystematicReview: React.FC<{ settings: ModelSettings }> = ({ settings }) => {
  const [question, setQuestion] = useState('');
  const [inclusion, setInclusion] = useState('Peer-reviewed or preprint empirical studies published from 2020 onward');
  const [exclusion, setExclusion] = useState('Opinion pieces without methodology or duplicate records');
  const [rawCount, setRawCount] = useState(0);
  const [papers, setPapers] = useState<SourceItem[]>([]);
  const [decisions, setDecisions] = useState<Record<string, ScreeningDecision>>({});
  const [busy, setBusy] = useState(false);
  const [synthBusy, setSynthBusy] = useState(false);
  const [synthesis, setSynthesis] = useState('');
  const [error, setError] = useState('');

  const runSearch = async () => {
    if (question.trim().length < 4) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/academic/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: question,
          providers: ['arxiv', 'openalex', 'crossref', 'pubmed'],
          limitPerProvider: 5,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Academic retrieval failed.');
      const all = (json.papers ?? []) as SourceItem[];
      setRawCount(all.length);
      const unique = all.filter((p) => !p.isDuplicate);
      setPapers(unique);
      const init: Record<string, ScreeningDecision> = {};
      unique.forEach((p) => (init[p.id] = 'unscreened'));
      setDecisions(init);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed.');
    } finally {
      setBusy(false);
    }
  };

  const counts = useMemo(() => {
    const c = { include: 0, exclude: 0, maybe: 0, unscreened: 0 };
    papers.forEach((p) => {
      c[decisions[p.id] ?? 'unscreened']++;
    });
    return {
      identified: rawCount,
      deduped: papers.length,
      duplicatesRemoved: Math.max(0, rawCount - papers.length),
      ...c,
    };
  }, [papers, decisions, rawCount]);

  const synthesize = async () => {
    const included = papers.filter((p) => decisions[p.id] === 'include');
    if (!included.length) {
      setError('Mark at least one paper as Included before generating synthesis.');
      return;
    }
    setSynthBusy(true);
    setError('');
    try {
      const context = included
        .map((p, i) => `[${i + 1}] ${p.title} (${p.year ?? 'n.d.'}, ${p.origin})\n${p.abstract || p.snippet || ''}`)
        .join('\n\n');
      const res = await fetch('/api/research-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool: 'slr_synthesis',
          input: `Review Question: ${question}\nInclusion Criteria: ${inclusion}\nExclusion Criteria: ${exclusion}\n\nIncluded Studies (${included.length}):\n${context}`,
          model: settings.defaultModel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Synthesis failed.');
      setSynthesis(json.text || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Synthesis failed.');
    } finally {
      setSynthBusy(false);
    }
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <ListChecks className="w-5 h-5 text-cyan-500" />
            Systematic Literature Review (PRISMA-Inspired)
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            PRISMA-inspired screening workflow using live scholarly APIs and manual approval. Not certified formal PRISMA compliance.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Primary Review Question / Search Query" className="sm:col-span-2 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-sm" />
          <input value={inclusion} onChange={(e) => setInclusion(e.target.value)} placeholder="Inclusion criteria" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={exclusion} onChange={(e) => setExclusion(e.target.value)} placeholder="Exclusion criteria" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={runSearch} disabled={busy} className="btn-aurora inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium disabled:opacity-60">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            1. Retrieve &amp; Deduplicate Studies
          </button>
          <button type="button" onClick={synthesize} disabled={synthBusy || counts.include === 0} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-cyan-500/50 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 text-xs font-medium disabled:opacity-50">
            {synthBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            2. Synthesize Included ({counts.include})
          </button>
        </div>
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </section>

      {papers.length > 0 && (
        <>
          <section className="glass-card rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-6 gap-2 text-center text-xs">
            {[
              ['Identified', counts.identified],
              ['Duplicates Removed', counts.duplicatesRemoved],
              ['Screened Pool', counts.deduped],
              ['Included', counts.include],
              ['Maybe', counts.maybe],
              ['Excluded', counts.exclude],
            ].map(([label, val]) => (
              <div key={String(label)} className="p-2.5 rounded-xl glass-subtle">
                <div className="text-[11px] text-slate-500">{label}</div>
                <div className="text-base font-mono font-bold text-cyan-600 dark:text-cyan-400">{val}</div>
              </div>
            ))}
          </section>

          <section className="space-y-2.5">
            {papers.map((p) => {
              const d = decisions[p.id] ?? 'unscreened';
              return (
                <div key={p.id} className="glass-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{p.title}</div>
                    <div className="text-slate-500 mt-0.5">{p.origin} · {p.year ?? 'n.d.'} {p.doi ? `· DOI: ${p.doi}` : ''}</div>
                    {p.abstract && <p className="text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">{p.abstract}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={() => setDecisions((prev) => ({ ...prev, [p.id]: 'include' }))} className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border ${d === 'include' ? 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300' : 'border-slate-300/60 dark:border-slate-700'}`}><Check className="w-3.5 h-3.5" /> In</button>
                    <button type="button" onClick={() => setDecisions((prev) => ({ ...prev, [p.id]: 'maybe' }))} className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border ${d === 'maybe' ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300' : 'border-slate-300/60 dark:border-slate-700'}`}><HelpCircle className="w-3.5 h-3.5" /> Maybe</button>
                    <button type="button" onClick={() => setDecisions((prev) => ({ ...prev, [p.id]: 'exclude' }))} className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border ${d === 'exclude' ? 'bg-rose-500/20 border-rose-500 text-rose-700 dark:text-rose-300' : 'border-slate-300/60 dark:border-slate-700'}`}><X className="w-3.5 h-3.5" /> Out</button>
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}

      {synthesis && (
        <section className="glass-card rounded-2xl p-5 sm:p-6">
          <h2 className="text-sm font-semibold mb-3">Literature Synthesis</h2>
          <article className="report-prose text-sm"><ReactMarkdown remarkPlugins={[remarkGfm]}>{synthesis}</ReactMarkdown></article>
        </section>
      )}
    </div>
  );
};
