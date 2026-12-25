import React, { useState } from 'react';
import { BookOpen, ExternalLink, Loader2, Search } from 'lucide-react';

interface Venue {
  id: string;
  name: string;
  type: string;
  publisher: string;
  homepageUrl?: string;
  isOpenAccess: boolean;
  isInDoaj: boolean;
  worksCount: number;
  citedByCount: number;
  issn: string[];
  apcUsd: number | null;
  topics: string[];
}

export const JournalFinder: React.FC = () => {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [venues, setVenues] = useState<Venue[]>([]);

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/journals/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, limit: 12 }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Journal search failed.');
      setVenues(json.venues ?? []);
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
          <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <BookOpen className="w-5 h-5 text-cyan-500" />
            Journal &amp; Conference Finder
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Live lookup via OpenAlex Sources API. Impact factors, rankings, and deadlines are intentionally omitted unless verified by the publisher.
          </p>
        </div>
        <form onSubmit={search} className="flex flex-col sm:flex-row gap-2 text-xs">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g., natural language processing, bioinformatics, IEEE" className="flex-1 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-sm" />
          <button type="submit" disabled={busy} className="btn-aurora inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-medium disabled:opacity-60">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Find Venues
          </button>
        </form>
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        <div className="text-[11px] p-3 rounded-xl border border-amber-400/35 bg-amber-500/10 text-amber-800 dark:text-amber-200">
          <strong>Predatory-publishing check:</strong> Always verify ISSN, peer-review timelines, editorial board identity, DOAJ/Scopus/DBLP indexing, and transparent APC policies directly on the official journal website.
        </div>
      </section>

      {venues.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          {venues.map((v) => (
            <div key={v.id} className="glass-card rounded-xl p-4 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100">{v.name}</div>
                {v.homepageUrl && (
                  <a href={v.homepageUrl} target="_blank" rel="noopener noreferrer" className="text-cyan-600 dark:text-cyan-400 shrink-0"><ExternalLink className="w-3.5 h-3.5" /></a>
                )}
              </div>
              <div className="text-slate-500">
                {v.publisher} · {v.type} {v.issn.length ? `· ISSN ${v.issn.join(', ')}` : ''}
              </div>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                <span>Works: {v.worksCount.toLocaleString()}</span>
                <span>Cited: {v.citedByCount.toLocaleString()}</span>
                <span>{v.isOpenAccess ? 'Open Access' : 'Subscription/Hybrid'}</span>
                {v.isInDoaj && <span className="text-emerald-600 dark:text-emerald-400">DOAJ</span>}
                {v.apcUsd !== null && <span>APC ~${v.apcUsd}</span>}
              </div>
              {v.topics.length > 0 && (
                <div className="text-[11px] text-slate-600 dark:text-slate-300">Areas: {v.topics.join(' · ')}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
