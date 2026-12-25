import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ModelSettings, ResearchReport } from '../types';

interface GuidedResearchToolProps {
  tool: 'supervisor' | 'methodology' | 'peerreview';
  title: string;
  subtitle: string;
  placeholder: string;
  buttonLabel: string;
  disclaimer?: string;
  reports: ResearchReport[];
  settings: ModelSettings;
  icon: React.ReactNode;
}

export const GuidedResearchTool: React.FC<GuidedResearchToolProps> = ({
  tool,
  title,
  subtitle,
  placeholder,
  buttonLabel,
  disclaimer,
  reports,
  settings,
  icon,
}) => {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [output, setOutput] = useState('');
  const [meta, setMeta] = useState<{ modelUsed?: string; totalTokens?: number; elapsedMs?: number } | null>(null);

  const run = async () => {
    if (input.trim().length < 15) {
      setError('Enter at least 15 characters or load one of your saved reports.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/research-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, input, model: settings.defaultModel }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Analysis failed.');
      setOutput(json.text || '');
      setMeta({ modelUsed: json.modelUsed, totalTokens: json.totalTokens, elapsedMs: json.elapsedMs });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadMd = () => {
    const blob = new Blob([output], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `researchmind-${tool}-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
              {icon}
              {title}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">{subtitle}</p>
          </div>
          {reports.length > 0 && (
            <select
              defaultValue=""
              onChange={(e) => {
                const r = reports.find((x) => x.id === e.target.value);
                if (r) setInput(`Title: ${r.title}\nQuery: ${r.query}\n\n${r.markdown.slice(0, 12000)}`);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-xs"
            >
              <option value="">Load saved report...</option>
              {reports.map((r) => (
                <option key={r.id} value={r.id}>{r.title.slice(0, 60)}</option>
              ))}
            </select>
          )}
        </div>

        {disclaimer && (
          <div className="text-xs p-3 rounded-xl border border-amber-400/35 bg-amber-500/10 text-amber-800 dark:text-amber-200">
            {disclaimer}
          </div>
        )}

        <textarea
          rows={6}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={placeholder}
          className="w-full p-3 rounded-xl border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-sm"
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={run}
            disabled={busy}
            className="btn-aurora inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium disabled:opacity-60"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {buttonLabel}
          </button>
          {error && <span className="text-xs text-rose-600 dark:text-rose-400">{error}</span>}
        </div>
      </section>

      {output && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-mono">
              {meta?.modelUsed ? `${meta.modelUsed} · ` : ''}
              {meta?.totalTokens ? `${meta.totalTokens} tokens · ` : ''}
              {meta?.elapsedMs ? `${(meta.elapsedMs / 1000).toFixed(1)}s` : ''}
            </span>
            <button type="button" onClick={downloadMd} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-300/70 dark:border-slate-700 glass-subtle font-medium text-slate-700 dark:text-slate-200">
              <Download className="w-3.5 h-3.5" /> Export .md
            </button>
          </div>
          <article className="report-prose text-sm text-slate-800 dark:text-slate-200">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{output}</ReactMarkdown>
          </article>
        </section>
      )}
    </div>
  );
};
