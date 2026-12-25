import React, { useState } from 'react';
import { FlaskConical, Loader2 } from 'lucide-react';
import { parseNumberList, welchTTest } from '../lib/stats';
import type { ModelSettings } from '../types';

interface HypData {
  researchQuestion?: string;
  h0?: string;
  h1?: string;
  independentVars?: string[];
  dependentVars?: string[];
  controlVars?: string[];
  confounders?: string[];
  recommendedTests?: string[];
  assumptions?: string[];
}

export const HypothesisLab: React.FC<{ settings: ModelSettings }> = ({ settings }) => {
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<HypData | null>(null);
  const [groupA, setGroupA] = useState('72, 75, 78, 74, 80, 77, 76');
  const [groupB, setGroupB] = useState('68, 69, 71, 65, 70, 67, 68');

  const testResult = welchTTest(parseNumberList(groupA).values, parseNumberList(groupB).values);

  const generate = async () => {
    if (topic.trim().length < 10) {
      setError('Describe your research topic or problem (at least 10 characters).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/research-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: 'hypothesis', input: topic, model: settings.defaultModel }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to generate hypotheses.');
      setData((json.data ?? {}) as HypData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <FlaskConical className="w-5 h-5 text-cyan-500" />
            Hypothesis Generator &amp; Tester
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Formulate H₀/H₁, variables, and confounders with Gemini, then verify significance mathematically using real data via Welch&apos;s t-test.
          </p>
        </div>
        <textarea
          rows={3}
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="e.g., Does hybrid BM25 + dense vector RAG improve citation F1 compared to sparse BM25 alone on academic abstracts?"
          className="w-full p-3 rounded-xl border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-sm"
        />
        <div className="flex items-center gap-3">
          <button type="button" onClick={generate} disabled={busy} className="btn-aurora inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium disabled:opacity-60">
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Formulate Hypotheses
          </button>
          {error && <span className="text-xs text-rose-600 dark:text-rose-400">{error}</span>}
        </div>
      </section>

      {data && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-3 text-xs">
          <div className="p-3 rounded-xl glass-subtle"><strong>Research Question:</strong> {data.researchQuestion}</div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-slate-300/50 dark:border-slate-700/50 glass-subtle"><strong>Null Hypothesis (H₀):</strong><p className="mt-1">{data.h0}</p></div>
            <div className="p-3 rounded-xl border border-cyan-500/40 bg-cyan-500/10"><strong>Alternative Hypothesis (H₁):</strong><p className="mt-1">{data.h1}</p></div>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {([
              ['Independent Vars', data.independentVars],
              ['Dependent Vars', data.dependentVars],
              ['Control Vars', data.controlVars],
              ['Confounders', data.confounders],
            ] as Array<[string, string[] | undefined]>).map(([title, list]) => (
              <div key={title} className="p-3 rounded-xl glass-subtle">
                <div className="font-semibold mb-1">{title}</div>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                  {(list ?? []).map((v, i) => <li key={i}>{v}</li>)}
                </ul>
              </div>
            ))}
          </div>
          {data.recommendedTests?.length ? (
            <p><strong>Recommended Tests:</strong> {data.recommendedTests.join(', ')}</p>
          ) : null}
        </section>
      )}

      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">Run Welch&apos;s Two-Sample T-Test on Observed Data</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="space-y-1"><span>Experimental Group Observations</span><textarea rows={2} value={groupA} onChange={(e) => setGroupA(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" /></label>
          <label className="space-y-1"><span>Control Group Observations</span><textarea rows={2} value={groupB} onChange={(e) => setGroupB(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" /></label>
        </div>
        {testResult && (
          <div className="p-3.5 rounded-xl glass-subtle font-mono flex flex-wrap gap-4">
            <span>t = {testResult.tStat.toFixed(4)}</span>
            <span>df = {testResult.df.toFixed(2)}</span>
            <span>p = {testResult.pValue < 0.0001 ? '< 0.0001' : testResult.pValue.toFixed(4)}</span>
            <span>Cohen&apos;s d = {testResult.cohensD.toFixed(4)}</span>
            <span className={testResult.pValue < 0.05 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
              {testResult.pValue < 0.05 ? 'Reject H₀ at α = 0.05' : 'Fail to reject H₀ at α = 0.05'}
            </span>
          </div>
        )}
      </section>
    </div>
  );
};
