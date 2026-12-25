import React, { useMemo, useState } from 'react';
import { ScanSearch } from 'lucide-react';
import type { ResearchReport } from '../types';

function tokenize(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t.length > 2);
}

function ngrams(tokens: string[], n: number): Set<string> {
  const s = new Set<string>();
  for (let i = 0; i <= tokens.length - n; i++) s.add(tokens.slice(i, i + n).join(' '));
  return s;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  a.forEach((x) => { if (b.has(x)) inter++; });
  return inter / (a.size + b.size - inter);
}

function cosineFreq(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const fa = new Map<string, number>();
  const fb = new Map<string, number>();
  a.forEach((t) => fa.set(t, (fa.get(t) ?? 0) + 1));
  b.forEach((t) => fb.set(t, (fb.get(t) ?? 0) + 1));
  let dot = 0;
  let na = 0;
  let nb = 0;
  fa.forEach((v, k) => {
    na += v * v;
    if (fb.has(k)) dot += v * (fb.get(k) ?? 0);
  });
  fb.forEach((v) => { nb += v * v; });
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export const OriginalityChecker: React.FC<{ reports: ResearchReport[] }> = ({ reports }) => {
  const [draft, setDraft] = useState('');
  const [reference, setReference] = useState('');

  const result = useMemo(() => {
    if (draft.trim().length < 20) return null;
    const dToks = tokenize(draft);
    const corpus: Array<{ label: string; text: string }> = [];
    if (reference.trim().length > 10) corpus.push({ label: 'Provided Reference Text', text: reference });
    reports.slice(0, 8).forEach((r) => corpus.push({ label: `Saved Report: ${r.title}`, text: r.markdown }));

    const d3 = ngrams(dToks, 3);
    const d5 = ngrams(dToks, 5);

    // Duplicate paragraphs inside draft itself
    const paras = draft.split(/\n{2,}/).map((p) => p.trim()).filter((p) => p.length > 30);
    const seen = new Set<string>();
    const dupParas: string[] = [];
    for (const p of paras) {
      const k = p.toLowerCase().replace(/\s+/g, ' ');
      if (seen.has(k)) dupParas.push(p.slice(0, 120));
      seen.add(k);
    }

    const comparisons = corpus.map((c) => {
      const cToks = tokenize(c.text);
      const c3 = ngrams(cToks, 3);
      const c5 = ngrams(cToks, 5);
      const j3 = jaccard(d3, c3);
      const j5 = jaccard(d5, c5);
      const cos = cosineFreq(dToks, cToks);
      const shared: string[] = [];
      d5.forEach((g) => { if (c5.has(g) && shared.length < 5) shared.push(g); });
      return { label: c.label, trigramJaccard: j3, fiveGramJaccard: j5, cosine: cos, shared };
    }).sort((a, b) => b.trigramJaccard - a.trigramJaccard);

    return { dupParas, comparisons, corpusCount: corpus.length };
  }, [draft, reference, reports]);

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <ScanSearch className="w-5 h-5 text-cyan-500" />
            Originality &amp; Text Similarity Checker
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Deterministic n-gram Jaccard, cosine similarity, and duplicate paragraph check against your provided text and saved local reports. Does not scan proprietary external plagiarism databases.
          </p>
        </div>
        <div className="grid md:grid-cols-2 gap-3 text-xs">
          <textarea rows={7} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste your manuscript or draft text to inspect..." className="p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <textarea rows={7} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Optional: paste reference source text to compare directly..." className="p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
        </div>
      </section>

      {result && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
          <div className="text-slate-600 dark:text-slate-300">
            Corpus compared: <strong>{result.corpusCount}</strong> document(s) · Duplicate paragraphs within draft: <strong>{result.dupParas.length}</strong>
          </div>
          {result.dupParas.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-400/40 bg-amber-500/10 space-y-1">
              <div className="font-semibold">Internal Duplicate Paragraphs Detected:</div>
              {result.dupParas.map((p, i) => <div key={i} className="truncate">&ldquo;{p}...&rdquo;</div>)}
            </div>
          )}
          <div className="space-y-2">
            {result.comparisons.length === 0 ? (
              <p className="text-slate-500">Paste reference text or save a report to run overlap comparisons.</p>
            ) : result.comparisons.map((c, i) => (
              <div key={i} className="p-3.5 rounded-xl glass-subtle space-y-1">
                <div className="font-semibold">{c.label}</div>
                <div className="font-mono flex flex-wrap gap-4 text-[11px]">
                  <span>3-gram Jaccard: {(c.trigramJaccard * 100).toFixed(1)}%</span>
                  <span>5-gram Exact Overlap: {(c.fiveGramJaccard * 100).toFixed(1)}%</span>
                  <span>Cosine Similarity: {(c.cosine * 100).toFixed(1)}%</span>
                </div>
                {c.shared.length > 0 && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300">
                    Matching 5-grams: {c.shared.map((s) => `"${s}"`).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
