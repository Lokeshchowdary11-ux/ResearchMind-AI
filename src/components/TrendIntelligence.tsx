import React, { useMemo, useState } from 'react';
import { Loader2, Search, TrendingUp } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { SourceItem } from '../types';

const STOP = new Set(['with', 'from', 'that', 'this', 'using', 'based', 'into', 'over', 'study', 'paper', 'analysis', 'method', 'approach', 'model', 'models', 'data', 'results', 'toward', 'towards', 'between', 'under', 'their', 'these', 'have', 'been', 'more', 'than', 'when', 'what', 'which', 'were', 'also']);

export const TrendIntelligence: React.FC = () => {
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [papers, setPapers] = useState<SourceItem[]>([]);

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 3) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/academic/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: topic,
          providers: ['openalex', 'arxiv', 'crossref'],
          limitPerProvider: 8,
          yearFrom: 2018,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Trend query failed.');
      setPapers(((json.papers ?? []) as SourceItem[]).filter((p) => !p.isDuplicate));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const byYear = useMemo(() => {
    const map = new Map<number, number>();
    papers.forEach((p) => {
      if (p.year && p.year >= 2015) map.set(p.year, (map.get(p.year) ?? 0) + 1);
    });
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([year, count]) => ({ year: String(year), count }));
  }, [papers]);

  const topKeywords = useMemo(() => {
    const freq = new Map<string, number>();
    papers.forEach((p) => {
      const toks = `${p.title} ${p.abstract || ''}`.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/);
      toks.forEach((t) => {
        if (t.length >= 4 && !STOP.has(t)) freq.set(t, (freq.get(t) ?? 0) + 1);
      });
    });
    return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([word, count]) => ({ word, count }));
  }, [papers]);

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <TrendingUp className="w-5 h-5 text-cyan-500" />
            Research Trend Intelligence
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Analyzes real retrieved publication metadata from OpenAlex, arXiv, and Crossref (2018+ sample). Counts reflect the fetched sample, not the entire global index.
          </p>
        </div>
        <form onSubmit={search} className="flex flex-col sm:flex-row gap-2 text-xs">
          <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g., agentic AI, protein folding, multimodal RAG" className="flex-1 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-sm" />
          <button type="submit" disabled={busy} className="btn-aurora inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-medium disabled:opacity-60">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Analyze Trends
          </button>
        </form>
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </section>

      {papers.length > 0 && (
        <div className="grid lg:grid-cols-2 gap-4">
          <section className="glass-card rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold">Publications by Year (n = {papers.length})</h2>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byYear}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="year" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section className="glass-card rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold">Top Recurring Terms</h2>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topKeywords} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis type="number" fontSize={11} allowDecimals={false} />
                  <YAxis type="category" dataKey="word" width={92} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#8b5cf6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
