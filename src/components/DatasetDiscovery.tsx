import React, { useState } from 'react';
import { Database, ExternalLink, Loader2, Search } from 'lucide-react';

interface DatasetHit {
  id: string;
  title: string;
  source: string;
  url: string;
  license?: string;
  updatedAt?: string;
  description?: string;
  downloads?: number;
}

export const DatasetDiscovery: React.FC = () => {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [datasets, setDatasets] = useState<DatasetHit[]>([]);
  const [links, setLinks] = useState<Array<{ label: string; url: string }>>([]);

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/datasets/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Dataset search failed.');
      setDatasets(json.datasets ?? []);
      setLinks(json.externalLinks ?? []);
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
            <Database className="w-5 h-5 text-cyan-500" />
            Public Research Dataset Discovery
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Real live queries across Hugging Face Datasets, Zenodo Open Repository, and World Bank Open Data, plus direct links to Google Dataset Search, UCI, OpenML, and Kaggle.
          </p>
        </div>
        <form onSubmit={search} className="flex flex-col sm:flex-row gap-2 text-xs">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g., climate time series, medical imaging, Telugu NLP" className="flex-1 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-sm" />
          <button type="submit" disabled={busy} className="btn-aurora inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-medium disabled:opacity-60">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Search Datasets
          </button>
        </form>
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        {links.length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs">
            {links.map((l) => (
              <a key={l.label} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 hover:underline">
                {l.label} <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        )}
      </section>

      {datasets.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-3">
          {datasets.map((d) => (
            <div key={d.id} className="glass-card rounded-xl p-4 space-y-1.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">{d.title}</div>
                <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-cyan-600 dark:text-cyan-400 shrink-0"><ExternalLink className="w-3.5 h-3.5" /></a>
              </div>
              <div className="text-[11px] text-slate-500">
                {d.source}
                {d.license ? ` · License: ${d.license}` : ''}
                {d.updatedAt ? ` · Updated ${d.updatedAt}` : ''}
                {typeof d.downloads === 'number' ? ` · ${d.downloads.toLocaleString()} downloads` : ''}
              </div>
              {d.description && <p className="text-slate-600 dark:text-slate-300 line-clamp-2">{d.description}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
