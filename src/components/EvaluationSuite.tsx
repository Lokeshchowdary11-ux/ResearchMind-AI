import React, { useMemo, useState } from 'react';
import { Download, Play } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BENCHMARK_DATASETS, evaluateWorkspaceReports, runRetrievalBenchmark } from '../lib/evaluation';
import type { EvaluationMetrics, EvaluationQueryDetail, ResearchReport } from '../types';

export const EvaluationSuite: React.FC<{ reports: ResearchReport[] }> = ({ reports }) => {
  const [k, setK] = useState(3);
  const [useExpansion, setUseExpansion] = useState(true);
  const [results, setResults] = useState<Array<{ metrics: EvaluationMetrics; details: EvaluationQueryDetail[] }>>([]);

  const dataset = BENCHMARK_DATASETS[0];
  const liveWorkspace = useMemo(() => evaluateWorkspaceReports(reports), [reports]);

  const handleRunBenchmark = () => {
    const strategies: Array<'tfidf' | 'semantic' | 'hybrid'> = ['tfidf', 'semantic', 'hybrid'];
    const runs = strategies.map((s) => runRetrievalBenchmark(dataset, s, k, useExpansion));
    setResults(runs);
  };

  const chartData = results.map((r) => ({
    strategy: r.metrics.strategy.toUpperCase(),
    Precision: r.metrics.precision,
    Recall: r.metrics.recall,
    F1: r.metrics.f1,
    MRR: r.metrics.mrr,
  }));

  const exportBenchmark = () => {
    const blob = new Blob(
      [JSON.stringify({ dataset: dataset.name, k, useExpansion, results, workspaceSummary: liveWorkspace }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `researchmind-evaluation-k${k}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Evaluation & Academic Benchmarks</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reproducible live retrieval evaluation over labeled ground-truth queries. Every metric below is computed directly at runtime — zero pre-baked numbers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              Top-K:
              <select value={k} onChange={(e) => setK(Number(e.target.value))} className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <option value={1}>K = 1</option>
                <option value={3}>K = 3</option>
                <option value={5}>K = 5</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={useExpansion} onChange={(e) => setUseExpansion(e.target.checked)} className="rounded" />
              Hybrid Query Expansion
            </label>
            <button
              type="button"
              onClick={handleRunBenchmark}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700"
            >
              <Play className="w-3.5 h-3.5" /> Run Live Evaluation
            </button>
            {results.length > 0 && (
              <button
                type="button"
                onClick={exportBenchmark}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
            )}
          </div>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3">
          <strong>Corpus:</strong> {dataset.name} — {dataset.description}
        </div>
      </section>

      {results.length > 0 && (
        <>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70">
                <tr>
                  <th className="px-4 py-2.5 text-left">Strategy</th>
                  <th className="px-4 py-2.5 text-right">Precision@{k}</th>
                  <th className="px-4 py-2.5 text-right">Recall@{k}</th>
                  <th className="px-4 py-2.5 text-right">F1-Score</th>
                  <th className="px-4 py-2.5 text-right">MRR</th>
                  <th className="px-4 py-2.5 text-right">Citation Cov.</th>
                  <th className="px-4 py-2.5 text-right">Evidence Support</th>
                  <th className="px-4 py-2.5 text-right">Avg Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {results.map(({ metrics }) => (
                  <tr key={metrics.strategy}>
                    <td className="px-4 py-2.5 font-sans font-semibold uppercase">{metrics.strategy}</td>
                    <td className="px-4 py-2.5 text-right">{metrics.precisionAtK.toFixed(3)}</td>
                    <td className="px-4 py-2.5 text-right">{metrics.recallAtK.toFixed(3)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-indigo-600 dark:text-indigo-400">{metrics.f1.toFixed(3)}</td>
                    <td className="px-4 py-2.5 text-right">{metrics.mrr.toFixed(3)}</td>
                    <td className="px-4 py-2.5 text-right">{(metrics.citationCoverage * 100).toFixed(1)}%</td>
                    <td className="px-4 py-2.5 text-right">{(metrics.evidenceSupportRate * 100).toFixed(1)}%</td>
                    <td className="px-4 py-2.5 text-right">{metrics.avgLatencyMs.toFixed(2)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold">TF-IDF vs Semantic vs Hybrid Retrieval Comparison</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="strategy" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Precision" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Recall" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="F1" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="MRR" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold">Per-Query Breakdown (Hybrid RRF)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70">
                  <tr>
                    <th className="px-3 py-2 text-left">Query</th>
                    <th className="px-3 py-2 text-left">Relevant</th>
                    <th className="px-3 py-2 text-left">Retrieved@{k}</th>
                    <th className="px-3 py-2 text-right">P@{k}</th>
                    <th className="px-3 py-2 text-right">R@{k}</th>
                    <th className="px-3 py-2 text-right">RR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(results.find((r) => r.metrics.strategy === 'hybrid')?.details ?? []).map((d) => (
                    <tr key={d.queryId}>
                      <td className="px-3 py-2 max-w-xs">{d.query}</td>
                      <td className="px-3 py-2 font-mono">{d.relevantIds.join(', ')}</td>
                      <td className="px-3 py-2 font-mono">{d.retrievedIds.join(', ')}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-right">{d.precisionAtK.toFixed(2)}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-right">{d.recallAtK.toFixed(2)}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-right">{d.reciprocalRank.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Live Workspace Run Telemetry */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-sm font-semibold">Your Live Research Run Metrics</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Evaluated Reports</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-1">{liveWorkspace.reportCount}</div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Avg Link Coverage</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-1">{liveWorkspace.avgCitationCoverage}%</div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Avg Evidence Support</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-1">{liveWorkspace.avgEvidenceSupport}%</div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Avg Pipeline Time</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-1">{liveWorkspace.avgLatencySec}s</div>
          </div>
        </div>
      </section>
    </div>
  );
};
