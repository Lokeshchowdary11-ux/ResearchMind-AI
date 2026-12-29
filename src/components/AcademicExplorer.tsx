import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Copy,
  Database,
  ExternalLink,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatBibtex, formatCitation } from '../lib/citations';
import type { CitationStyle, KnowledgeCollection, ModelSettings, SourceItem } from '../types';

interface AcademicExplorerProps {
  collections: KnowledgeCollection[];
  settings: ModelSettings;
  onToggleBookmark: (source: SourceItem) => void;
  onAddPapersToRag: (collectionId: string, papers: SourceItem[]) => void;
}

const PROVIDERS = [
  { id: 'arxiv', label: 'arXiv' },
  { id: 'openalex', label: 'OpenAlex' },
  { id: 'crossref', label: 'Crossref' },
  { id: 'pubmed', label: 'PubMed' },
  { id: 'semantic_scholar', label: 'Semantic Scholar' },
] as const;

export const AcademicExplorer: React.FC<AcademicExplorerProps> = ({
  collections,
  settings,
  onToggleBookmark,
  onAddPapersToRag,
}) => {
  const [query, setQuery] = useState('');
  const [selectedProviders, setSelectedProviders] = useState<string[]>([
    'arxiv', 'openalex', 'crossref', 'pubmed', 'semantic_scholar',
  ]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [papers, setPapers] = useState<SourceItem[]>([]);
  const [providerStatus, setProviderStatus] = useState<Array<{ provider: string; ok: boolean; count: number; error?: string; elapsedMs: number }>>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('APA');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'list' | 'network' | 'timeline' | 'synthesis'>('list');

  const [synthMode, setSynthMode] = useState<'review' | 'compare' | 'gaps' | 'hypotheses'>('review');
  const [synthLoading, setSynthLoading] = useState(false);
  const [synthOutput, setSynthOutput] = useState('');
  const [ragTargetId, setRagTargetId] = useState(collections[0]?.id ?? '');
  const [ragMsg, setRagMsg] = useState('');

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (query.trim().length < 2) return;
    setLoading(true);
    setError('');
    setSelectedIds(new Set());
    try {
      const res = await fetch('/api/academic/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: query.trim(),
          providers: selectedProviders,
          limitPerProvider: 5,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Academic search failed.');
      setPapers(json.papers ?? []);
      setProviderStatus(json.providerStatus ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search error.');
    } finally {
      setLoading(false);
    }
  };

  const uniquePapers = useMemo(() => papers.filter((p) => !p.isDuplicate), [papers]);

  const timelineData = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of uniquePapers) {
      if (p.year && p.year >= 1990 && p.year <= 2030) {
        const k = String(p.year);
        map.set(k, (map.get(k) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([year, count]) => ({ year, count }));
  }, [uniquePapers]);

  // Citation / co-author & shared-venue network graph
  const graphData = useMemo(() => {
    const subset = uniquePapers.slice(0, 14);
    const nodes = subset.map((p, i) => {
      const angle = (i / Math.max(subset.length, 1)) * Math.PI * 2;
      const r = 135 + (i % 2 === 0 ? 22 : -18);
      return {
        id: p.id,
        label: p.title.slice(0, 26),
        year: p.year,
        origin: p.origin,
        citations: p.citationCount ?? 0,
        x: 290 + Math.cos(angle) * r,
        y: 185 + Math.sin(angle) * r,
        paper: p,
      };
    });
    const edges: Array<{ from: (typeof nodes)[0]; to: (typeof nodes)[0]; reason: string }> = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i].paper;
        const b = nodes[j].paper;
        const sharedAuthor = a.authors?.some((au) => b.authors?.includes(au));
        const sameVenue = a.venue && b.venue && a.venue === b.venue && a.venue !== 'OpenAlex Indexed';
        const sharedTitleWord = a.title
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length > 5 && b.title.toLowerCase().includes(w));
        if (sharedAuthor) edges.push({ from: nodes[i], to: nodes[j], reason: 'Co-author' });
        else if (sameVenue) edges.push({ from: nodes[i], to: nodes[j], reason: 'Venue' });
        else if (sharedTitleWord.length >= 2) edges.push({ from: nodes[i], to: nodes[j], reason: 'Topic' });
      }
    }
    return { nodes, edges: edges.slice(0, 26) };
  }, [uniquePapers]);

  const runSynthesis = async () => {
    const chosen = selectedIds.size > 0 ? uniquePapers.filter((p) => selectedIds.has(p.id)) : uniquePapers.slice(0, 12);
    if (chosen.length === 0) return;
    setSynthLoading(true);
    setError('');
    setTab('synthesis');
    try {
      const res = await fetch('/api/academic/literature-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: query.trim() || 'Selected Academic Papers',
          mode: synthMode,
          model: settings.defaultModel,
          papers: chosen.map((p) => ({
            title: p.title,
            authors: p.authors,
            year: p.year,
            venue: p.venue,
            doi: p.doi,
            abstract: p.abstract || p.snippet,
            citationCount: p.citationCount,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Synthesis failed.');
      setSynthOutput(json.markdown || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Synthesis error.');
    } finally {
      setSynthLoading(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Academic Research Explorer</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live public API retrieval from arXiv, OpenAlex, Crossref, PubMed, and Semantic Scholar with real DOI metadata and deduplication.
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search papers, topics, authors (e.g., retrieval augmented generation evaluation)..."
              className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search Databases
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap gap-3">
            {PROVIDERS.map((p) => (
              <label key={p.id} className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={selectedProviders.includes(p.id)}
                  onChange={() =>
                    setSelectedProviders((prev) =>
                      prev.includes(p.id) ? (prev.length > 1 ? prev.filter((x) => x !== p.id) : prev) : [...prev, p.id]
                    )
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                {p.label}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
            <span className="text-slate-400">to</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>

        {providerStatus.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            {providerStatus.map((s) => (
              <span key={s.provider} className={s.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                {s.provider}: {s.ok ? `${s.count} works (${s.elapsedMs}ms)` : `rate-limit/error`}
              </span>
            ))}
          </div>
        )}

        {error && <div role="alert" className="break-words rounded-lg border border-rose-300/40 bg-rose-50 dark:bg-rose-950/40 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</div>}
      </section>

      {uniquePapers.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap max-w-full items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
              {(
                [
                  ['list', `Papers (${uniquePapers.length})`],
                  ['network', 'Topic & Author Graph'],
                  ['timeline', 'Timeline'],
                  ['synthesis', 'AI Review & Gaps'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={synthMode}
                onChange={(e) => setSynthMode(e.target.value as typeof synthMode)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="review">Literature Review</option>
                <option value="compare">Compare Methodologies</option>
                <option value="gaps">Identify Research Gaps</option>
                <option value="hypotheses">Generate Hypotheses</option>
              </select>
              <button
                type="button"
                disabled={synthLoading}
                onClick={runSynthesis}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium hover:opacity-90"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {synthLoading ? 'Analyzing...' : `Analyze ${selectedIds.size || 'Top 12'}`}
              </button>
              {collections.length > 0 && (
                <div className="flex items-center gap-1">
                  <select
                    value={ragTargetId || collections[0]?.id}
                    onChange={(e) => setRagTargetId(e.target.value)}
                    className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const target = ragTargetId || collections[0]?.id;
                      const chosen = selectedIds.size > 0 ? uniquePapers.filter((p) => selectedIds.has(p.id)) : uniquePapers.slice(0, 8);
                      if (target && chosen.length) {
                        onAddPapersToRag(target, chosen);
                        setRagMsg(`Added ${chosen.length} papers to RAG`);
                        setTimeout(() => setRagMsg(''), 2500);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Database className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              )}
              {ragMsg && <span className="text-emerald-600 dark:text-emerald-400">{ragMsg}</span>}
            </div>
          </div>

          {tab === 'list' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">
                  {selectedIds.size} selected for synthesis/RAG · Duplicates filtered automatically
                </span>
                <select
                  value={citationStyle}
                  onChange={(e) => setCitationStyle(e.target.value as CitationStyle)}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="APA">APA 7th</option>
                  <option value="IEEE">IEEE</option>
                  <option value="MLA">MLA 9th</option>
                  <option value="Harvard">Harvard</option>
                </select>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {uniquePapers.map((p, idx) => (
                  <div key={p.id} className="py-3.5 flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(p.id)}
                      onChange={() => toggleSelect(p.id)}
                      className="mt-1 rounded border-slate-300 text-indigo-600"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">{p.title}</h3>
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(p)}
                          aria-label="Bookmark paper"
                          className="p-1 text-slate-400 hover:text-indigo-600 shrink-0"
                        >
                          {p.bookmarked ? <BookmarkCheck className="w-4 h-4 text-indigo-600" /> : <Bookmark className="w-4 h-4" />}
                        </button>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {p.authors?.slice(0, 4).join(', ') || 'Unknown authors'} · {p.venue || p.origin} · {p.year ?? 'n.d.'}
                        {typeof p.citationCount === 'number' ? ` · ${p.citationCount} citations` : ''}
                        {p.credibilityScore ? ` · Rubric ${p.credibilityScore}/100` : ''}
                      </div>
                      {p.abstract && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">{p.abstract}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                        {p.url && (
                          <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline">
                            Original paper <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {p.doi && (
                          <a href={`https://doi.org/${p.doi}`} target="_blank" rel="noopener noreferrer" className="font-mono text-slate-500 hover:underline">
                            DOI: {p.doi}
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => copyText(p.id, formatCitation(p, citationStyle, idx + 1))}
                          className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        >
                          <Copy className="w-3 h-3" />
                          {copiedId === p.id ? 'Copied!' : `Copy ${citationStyle}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(`bib_${p.id}`, formatBibtex(p, idx + 1))}
                          className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        >
                          {copiedId === `bib_${p.id}` ? 'BibTeX Copied!' : 'Copy BibTeX'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'network' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Co-author, venue, and shared-keyword similarity graph derived from retrieved paper metadata ({graphData.nodes.length} nodes, {graphData.edges.length} links).
              </div>
              <div className="w-full overflow-x-auto">
                <svg viewBox="0 0 580 370" className="w-full max-w-3xl mx-auto h-auto">
                  {graphData.edges.map((e, i) => (
                    <line
                      key={i}
                      x1={e.from.x}
                      y1={e.from.y}
                      x2={e.to.x}
                      y2={e.to.y}
                      stroke="currentColor"
                      className="text-slate-300 dark:text-slate-700"
                      strokeWidth={e.reason === 'Co-author' ? 2 : 1}
                      strokeDasharray={e.reason === 'Topic' ? '3 3' : undefined}
                    />
                  ))}
                  {graphData.nodes.map((n) => (
                    <g key={n.id}>
                      <circle
                        cx={n.x}
                        cy={n.y}
                        r={Math.min(18, Math.max(7, 7 + Math.log10(n.citations + 1) * 4))}
                        className="fill-indigo-600/85 dark:fill-indigo-400/90"
                      />
                      <text
                        x={n.x}
                        y={n.y + 22}
                        textAnchor="middle"
                        className="fill-slate-700 dark:fill-slate-300 text-[9px] font-medium"
                      >
                        {n.label}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            </div>
          )}

          {tab === 'timeline' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Publication Timeline</h3>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={timelineData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {tab === 'synthesis' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              {synthLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" /> Synthesizing retrieved papers...
                </div>
              ) : synthOutput ? (
                <article className="report-prose text-sm text-slate-800 dark:text-slate-200">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{synthOutput}</ReactMarkdown>
                </article>
              ) : (
                <p className="text-xs text-slate-500 py-8 text-center">Click Analyze to generate a literature review, methodology table, gaps, or hypotheses strictly from the retrieved papers.</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
