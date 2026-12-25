import React, { useState } from 'react';
import { Cpu, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ModelSettings, ServerCapabilities } from '../types';

interface CompareResult {
  model: string;
  ok: boolean;
  text?: string;
  error?: string;
  elapsedMs: number;
  totalTokens: number;
  citationMentions: number;
}

export const ModelPlayground: React.FC<{
  settings: ModelSettings;
  capabilities: ServerCapabilities | null;
}> = ({ settings, capabilities }) => {
  const availableModels = capabilities?.supportedModels ?? [
    { id: 'gemini-helium', label: 'Gemini Helium', tier: 'standard' as const, purpose: 'Default', supportedThinkingLevels: ['minimal', 'low', 'medium', 'high'] },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', tier: 'standard' as const, purpose: 'Fast', supportedThinkingLevels: ['minimal', 'low', 'medium', 'high'] },
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'standard' as const, purpose: 'Balanced', supportedThinkingLevels: ['low', 'medium', 'high'] },
  ];
  const [selected, setSelected] = useState<string[]>([availableModels[0].id, availableModels[1]?.id || 'gemini-3.5-flash-lite']);
  const [prompt, setPrompt] = useState('');
  const [thinkingLevel, setThinkingLevel] = useState<'minimal' | 'low' | 'medium' | 'high'>(
    settings.thinkingLevel === 'xhigh' ? 'high' : settings.thinkingLevel
  );
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<CompareResult[]>([]);
  const [error, setError] = useState('');

  const toggleModel = (id: string) => {
    setSelected((prev) =>
      prev.includes(id)
        ? prev.length > 1 ? prev.filter((x) => x !== id) : prev
        : prev.length < 3 ? [...prev, id] : prev
    );
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim().length < 3) {
      setError('Enter a prompt to compare.');
      return;
    }
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/playground/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), models: selected, thinkingLevel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Comparison failed.');
      setResults(data.results || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Cpu className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            AI Model Playground
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Run the exact same prompt across up to 3 supported Gemini models and inspect real measured latency, token counts, and citation mentions.
          </p>
        </div>

        <form onSubmit={handleRun} className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-2">
            {availableModels.map((m) => {
              const active = selected.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleModel(m.id)}
                  className={`px-3 py-1.5 rounded-lg border font-medium ${
                    active ? 'border-cyan-400 bg-cyan-500/15 text-cyan-900 dark:text-cyan-200' : 'glass-subtle text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m.id}
                </button>
              );
            })}
          </div>

          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enter a shared benchmark prompt..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60 text-sm"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label className="font-medium text-slate-700 dark:text-slate-300">Thinking level:</label>
              <select value={thinkingLevel} onChange={(e) => setThinkingLevel(e.target.value as typeof thinkingLevel)} className="px-2.5 py-1.5 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60">
                <option value="minimal">minimal</option>
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
              </select>
            </div>
            <button type="submit" disabled={busy} className="btn-aurora inline-flex items-center gap-2 px-5 py-2 rounded-xl font-medium disabled:opacity-60">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Compare Models'}
            </button>
          </div>
        </form>
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </section>

      {results.length > 0 && (
        <div className={`grid gap-4 ${results.length === 3 ? 'lg:grid-cols-3' : results.length === 2 ? 'lg:grid-cols-2' : ''}`}>
          {results.map((r) => (
            <section key={r.model} className="glass-card rounded-2xl p-5 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/50 dark:border-slate-800/60 pb-2">
                <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-400 truncate">{r.model}</span>
                <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                  {(r.elapsedMs / 1000).toFixed(2)}s · {r.totalTokens} tok
                </span>
              </div>
              {r.ok ? (
                <article className="report-prose text-[13px] max-h-[55dvh] overflow-y-auto pr-1">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{r.text || ''}</ReactMarkdown>
                </article>
              ) : (
                <div className="text-xs text-rose-600 dark:text-rose-400">{r.error}</div>
              )}
              <div className="text-[11px] font-mono tabular-nums text-slate-500 pt-2 border-t border-slate-200/40 dark:border-slate-800/50">
                Citation/URL mentions: {r.citationMentions}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
