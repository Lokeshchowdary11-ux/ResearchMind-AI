import React, { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { ModelSettings, ResearchReport } from '../types';

interface BiasConcern {
  type: string;
  severity: 'low' | 'medium' | 'high';
  status: 'observed' | 'potential';
  evidence: string;
  mitigation: string;
}

export const BiasDetector: React.FC<{ reports: ResearchReport[]; settings: ModelSettings }> = ({ reports, settings }) => {
  const [text, setText] = useState(reports[0]?.markdown.slice(0, 8000) ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');
  const [concerns, setConcerns] = useState<BiasConcern[]>([]);

  const analyze = async () => {
    if (text.trim().length < 20) {
      setError('Paste research text or a saved report (at least 20 characters).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/research-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: 'bias', input: text, model: settings.defaultModel }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Bias analysis failed.');
      setSummary(String(json.data?.summary ?? ''));
      setConcerns(Array.isArray(json.data?.concerns) ? (json.data.concerns as BiasConcern[]) : []);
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
            <AlertTriangle className="w-5 h-5 text-amber-500" />
            Research Bias &amp; Evidence Quality Detector
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Inspects manuscripts for selection, sampling, confirmation, publication, measurement, and confounding risks — distinguishing observed text signals from potential concerns.
          </p>
        </div>
        <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste abstract, methodology, or findings to audit for bias..." className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-sm" />
        <div className="flex items-center gap-3">
          <button type="button" onClick={analyze} disabled={busy} className="btn-aurora inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium disabled:opacity-60">
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Scan for Bias &amp; Quality Risks
          </button>
          {error && <span className="text-xs text-rose-600 dark:text-rose-400">{error}</span>}
        </div>
      </section>

      {(summary || concerns.length > 0) && (
        <section className="space-y-3 text-xs">
          {summary && <div className="glass-card rounded-2xl p-4 text-slate-700 dark:text-slate-200">{summary}</div>}
          <div className="grid sm:grid-cols-2 gap-3">
            {concerns.map((c, i) => (
              <div key={i} className="glass-card rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm">{c.type}</span>
                  <span className={`font-mono text-[10.5px] uppercase px-2 py-0.5 rounded ${c.severity === 'high' ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300' : c.severity === 'medium' ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300' : 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300'}`}>
                    {c.severity} · {c.status}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300"><strong>Evidence:</strong> {c.evidence}</p>
                <p className="text-slate-600 dark:text-slate-300"><strong>Mitigation:</strong> {c.mitigation}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
