import React, { useMemo, useState } from 'react';
import { Loader2, Send, Upload } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildEntityGraphFromTexts,
  buildSimilarityMatrix,
  parseTabularFile,
  type ParsedDataset,
} from '../lib/analytics';
import { computeTfIdf, topicModelCooccurrence } from '../lib/nlp';
import type { ModelSettings, ResearchReport } from '../types';

const COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#64748b'];

interface DataAnalyticsProps {
  reports: ResearchReport[];
  settings: ModelSettings;
}

export const DataAnalytics: React.FC<DataAnalyticsProps> = ({ reports, settings }) => {
  const [selectedReportId, setSelectedReportId] = useState<string>('all');
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [dataQuestion, setDataQuestion] = useState('');
  const [dataAnswer, setDataAnswer] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');

  const scopedReports = useMemo(
    () => (selectedReportId === 'all' ? reports : reports.filter((r) => r.id === selectedReportId)),
    [reports, selectedReportId]
  );

  const analytics = useMemo(() => {
    const allSources = scopedReports.flatMap((r) => r.sources).filter((s) => !s.isDuplicate);
    const corpusText = scopedReports
      .map((r) => `${r.title}. ${r.markdown.slice(0, 3000)} ${r.sources.map((s) => s.title).join('. ')}`)
      .join('\n');

    const sourceDistMap = new Map<string, number>();
    const yearMap = new Map<string, number>();
    for (const s of allSources) {
      sourceDistMap.set(s.origin, (sourceDistMap.get(s.origin) ?? 0) + 1);
      if (s.year && s.year >= 1995 && s.year <= 2030) {
        const y = String(s.year);
        yearMap.set(y, (yearMap.get(y) ?? 0) + 1);
      }
    }

    const keywords = corpusText.trim() ? computeTfIdf(corpusText).slice(0, 18) : [];
    const topics = corpusText.trim() ? topicModelCooccurrence(corpusText, 4) : [];

    const agentMap = new Map<string, { sum: number; count: number }>();
    for (const r of scopedReports) {
      for (const a of r.agents) {
        if (a.status === 'completed' && a.elapsedMs > 0) {
          const prev = agentMap.get(a.name) ?? { sum: 0, count: 0 };
          agentMap.set(a.name, { sum: prev.sum + a.elapsedMs, count: prev.count + 1 });
        }
      }
    }

    const coverageData = scopedReports.map((r) => ({
      name: r.title.slice(0, 16),
      citationPct: r.dataMetrics?.verifiedCitationPct ?? 0,
      evidencePct: r.dataMetrics?.evidenceCoveragePct ?? 0,
    }));

    const entityGraph = buildEntityGraphFromTexts(
      scopedReports.map((r) => `${r.title}. ${r.executiveSummary} ${r.sources.map((s) => s.title).join('. ')}`)
    );
    const similarity = buildSimilarityMatrix(allSources);

    return {
      sourceCount: allSources.length,
      sourceDist: Array.from(sourceDistMap.entries()).map(([name, value]) => ({ name, value })),
      timeline: Array.from(yearMap.entries())
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .map(([year, count]) => ({ year, count })),
      keywords,
      topics: topics.map((t) => ({ name: t.topic, value: Math.round(t.weight * 100) })),
      agentPerf: Array.from(agentMap.entries()).map(([agent, v]) => ({
        agent: agent.replace(' Agent', ''),
        avgSec: Number((v.sum / v.count / 1000).toFixed(2)),
      })),
      coverageData,
      entityGraph,
      similarity,
    };
  }, [scopedReports]);

  const handleUploadDataset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setDataAnswer('');
    try {
      const parsed = await parseTabularFile(file);
      setDataset(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse file.');
    }
    e.target.value = '';
  };

  const handleAskDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dataset || !dataQuestion.trim()) return;
    setAsking(true);
    setError('');
    try {
      const statsSummary = dataset.columnStats
        .map(
          (c) =>
            `${c.name} (${c.type}): missing=${c.missingCount} (${c.missingPct}%), unique=${c.uniqueCount}${
              c.type === 'numeric' ? `, mean=${c.mean}, median=${c.median}, std=${c.std}, min=${c.min}, max=${c.max}` : ''
            }`
        )
        .join('\n');

      const res = await fetch('/api/data/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: dataQuestion.trim(),
          datasetName: dataset.name,
          columns: dataset.headers,
          statsSummary,
          sampleRows: dataset.rows.slice(0, 30),
          model: settings.defaultModel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Dataset Q&A failed.');
      setDataAnswer(json.answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset Q&A error.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Data Analytics & Visualization</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All charts compute live from your saved research reports or uploaded CSV/Excel datasets. Zero hardcoded metrics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={selectedReportId}
            onChange={(e) => setSelectedReportId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="all">All Reports ({reports.length})</option>
            {reports.map((r) => <option key={r.id} value={r.id}>{r.title.slice(0, 42)}</option>)}
          </select>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white font-medium cursor-pointer hover:bg-indigo-700">
            <Upload className="w-3.5 h-3.5" /> Upload CSV / Excel
            <input type="file" accept=".csv,.xlsx,.xls" onChange={handleUploadDataset} className="hidden" />
          </label>
        </div>
      </section>

      {/* CSV / Excel Dataset Profiler & Q&A */}
      {dataset && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Dataset: {dataset.name}</h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums">{dataset.rows.length} rows · {dataset.headers.length} columns</p>
            </div>
            <button type="button" onClick={() => setDataset(null)} className="text-xs text-slate-500 hover:text-slate-800">Close</button>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70">
                <tr>
                  <th className="px-3 py-2 text-left">Column</th>
                  <th className="px-3 py-2 text-left">Type</th>
                  <th className="px-3 py-2 text-right">Missing</th>
                  <th className="px-3 py-2 text-right">Unique</th>
                  <th className="px-3 py-2 text-right">Mean</th>
                  <th className="px-3 py-2 text-right">Median</th>
                  <th className="px-3 py-2 text-right">Std Dev</th>
                  <th className="px-3 py-2 text-right">Min / Max</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {dataset.columnStats.map((c) => (
                  <tr key={c.name}>
                    <td className="px-3 py-2 font-sans font-medium">{c.name}</td>
                    <td className="px-3 py-2">{c.type}</td>
                    <td className={`px-3 py-2 text-right ${c.missingCount > 0 ? 'text-amber-600 dark:text-amber-400' : ''}`}>
                      {c.missingCount} ({c.missingPct}%)
                    </td>
                    <td className="px-3 py-2 text-right">{c.uniqueCount}</td>
                    <td className="px-3 py-2 text-right">{c.mean ?? '—'}</td>
                    <td className="px-3 py-2 text-right">{c.median ?? '—'}</td>
                    <td className="px-3 py-2 text-right">{c.std ?? '—'}</td>
                    <td className="px-3 py-2 text-right">{c.min !== undefined ? `${c.min} / ${c.max}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleAskDataset} className="flex gap-2">
            <input
              type="text"
              value={dataQuestion}
              onChange={(e) => setDataQuestion(e.target.value)}
              placeholder="Ask a natural-language question about this dataset..."
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <button type="submit" disabled={asking} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium">
              {asking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Ask
            </button>
          </form>
          {error && <div className="text-xs text-rose-600">{error}</div>}
          {dataAnswer && (
            <article className="report-prose text-sm p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{dataAnswer}</ReactMarkdown>
            </article>
          )}
        </section>
      )}

      {/* Workspace Charts */}
      {reports.length === 0 && !dataset ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No analytics data yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Run an Agentic Research query or upload a CSV/Excel spreadsheet above to populate live charts, word clouds, entity graphs, and similarity heatmaps.
          </p>
        </div>
      ) : reports.length > 0 && (
        <div className="grid lg:grid-cols-2 gap-5">
          {/* Source Distribution Pie */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Source Distribution ({analytics.sourceCount} unique)</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={analytics.sourceDist} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                    {analytics.sourceDist.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Research Timeline Line */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Research Publication Timeline</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="count" stroke="#4f46e5" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Keyword Frequency Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Top TF-IDF Keyword Weights</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.keywords.slice(0, 10)} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="term" type="category" width={90} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="tfidf" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Agent Performance Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Average Agent Execution Time (s)</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.agentPerf}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="agent" tick={{ fontSize: 10 }} interval={0} angle={-25} textAnchor="end" height={55} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="avgSec" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Evidence Coverage */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Evidence & Link Coverage (%)</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.coverageData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="citationPct" name="Verified Link %" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="evidencePct" name="Supported Claim %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Word Cloud & Topic Distribution */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold">Keyword Word Cloud</h3>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5 min-h-[120px] content-start">
              {analytics.keywords.map((k, idx) => {
                const max = analytics.keywords[0]?.tfidf || 1;
                const scale = 0.78 + (k.tfidf / max) * 0.9;
                return (
                  <span
                    key={k.term}
                    style={{ fontSize: `${scale}rem` }}
                    className={idx % 3 === 0 ? 'font-semibold text-indigo-600 dark:text-indigo-400' : idx % 3 === 1 ? 'text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}
                  >
                    {k.term}
                  </span>
                );
              })}
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs space-y-1">
              <div className="font-semibold">Topic Distribution</div>
              {analytics.topics.map((t) => (
                <div key={t.name} className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span className="truncate">{t.name}</span>
                  <span className="font-mono tabular-nums">{t.value}%</span>
                </div>
              ))}
            </div>
          </div>

          {/* Entity Relationship Graph */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Entity Relationship Graph</h3>
            {analytics.entityGraph.nodes.length === 0 ? (
              <p className="text-xs text-slate-500">Not enough extracted entities yet.</p>
            ) : (
              <svg viewBox="0 0 480 330" className="w-full h-auto">
                {analytics.entityGraph.edges.map((e, i) => {
                  const s = analytics.entityGraph.nodes.find((n) => n.id === e.source);
                  const t = analytics.entityGraph.nodes.find((n) => n.id === e.target);
                  if (!s || !t) return null;
                  return (
                    <line key={i} x1={s.x} y1={s.y} x2={t.x} y2={t.y} stroke="currentColor" className="text-slate-300 dark:text-slate-700" strokeWidth={Math.min(3, e.weight)} />
                  );
                })}
                {analytics.entityGraph.nodes.map((n) => (
                  <g key={n.id}>
                    <circle cx={n.x} cy={n.y} r={Math.min(14, 5 + n.count * 1.4)} className="fill-indigo-600/80 dark:fill-indigo-400" />
                    <text x={n.x} y={n.y + 18} textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 text-[9px]">{n.label.slice(0, 16)}</text>
                  </g>
                ))}
              </svg>
            )}
          </div>

          {/* Semantic Similarity Heatmap */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Source Similarity Heatmap (Cosine)</h3>
            {analytics.similarity.labels.length < 2 ? (
              <p className="text-xs text-slate-500">Collect at least 2 sources to compute cosine similarity.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="text-[10px] font-mono tabular-nums border-collapse w-full">
                  <thead>
                    <tr>
                      <th className="p-1" />
                      {analytics.similarity.labels.map((l, i) => (
                        <th key={i} className="p-1 text-left font-normal truncate max-w-[54px]" title={l}>S{i + 1}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.similarity.matrix.map((row, r) => (
                      <tr key={r}>
                        <td className="p-1 pr-2 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap" title={analytics.similarity.labels[r]}>S{r + 1}</td>
                        {row.map((val, c) => (
                          <td
                            key={c}
                            title={`${analytics.similarity.labels[r]} vs ${analytics.similarity.labels[c]}: ${val}`}
                            style={{ backgroundColor: `rgba(79, 70, 229, ${Math.max(0.06, val * 0.85)})` }}
                            className={`p-1.5 text-center border border-white/40 dark:border-slate-900 ${val > 0.55 ? 'text-white' : 'text-slate-800 dark:text-slate-200'}`}
                          >
                            {val.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
