import React, { useState } from 'react';
import { BookOpenCheck, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ModelSettings, ResearchReport } from '../types';

type StudyMode = 'mcq' | 'flashcards' | 'viva' | 'short_long' | 'notes';

export const StudyAssistant: React.FC<{
  reports: ResearchReport[];
  settings: ModelSettings;
}> = ({ reports, settings }) => {
  const [mode, setMode] = useState<StudyMode>('mcq');
  const [content, setContent] = useState(reports[0]?.markdown.slice(0, 10000) ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [output, setOutput] = useState<Record<string, unknown> | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});

  const handleGenerate = async () => {
    if (content.trim().length < 20) {
      setError('Select a report or paste study material (at least 20 characters).');
      return;
    }
    setBusy(true); setError(''); setAnswers({}); setFlipped({});
    try {
      const res = await fetch('/api/study/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, content, count: 6, model: settings.defaultModel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Study generation failed.');
      setOutput(data.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const items = Array.isArray(output?.items) ? (output.items as Array<Record<string, unknown>>) : [];

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 space-y-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BookOpenCheck className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            AI Study Assistant
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Generate MCQs, interactive flashcards, viva Q&amp;A, short/long exam questions, and revision notes strictly grounded in your research documents.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ['mcq', 'MCQs & Quiz'],
              ['flashcards', 'Flashcards'],
              ['viva', 'Viva Q&A'],
              ['short_long', 'Short / Long Answers'],
              ['notes', 'Study Notes'],
            ] as Array<[StudyMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => { setMode(id); setOutput(null); }}
              className={`px-3 py-1.5 rounded-lg font-medium ${mode === id ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-900 dark:text-cyan-200' : 'glass-subtle text-slate-600 dark:text-slate-400'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <select
            defaultValue=""
            onChange={(e) => {
              const r = reports.find((x) => x.id === e.target.value);
              if (r) setContent(r.markdown.slice(0, 10000));
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
          >
            <option value="" disabled>Load saved report...</option>
            {reports.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
          <button type="button" onClick={handleGenerate} disabled={busy} className="btn-aurora inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-medium disabled:opacity-60">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Generate Study Pack'}
          </button>
        </div>

        <textarea
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Paste report text, notes, or paper abstract..."
          className="w-full px-3 py-2 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60 text-xs"
        />
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </section>

      {output && mode === 'notes' && typeof output.markdown === 'string' && (
        <section className="glass-card rounded-2xl p-6 report-prose text-sm">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{output.markdown}</ReactMarkdown>
        </section>
      )}

      {output && mode === 'mcq' && items.length > 0 && (
        <section className="space-y-3">
          {items.map((q, qi) => {
            const opts = Array.isArray(q.options) ? q.options.map(String) : [];
            const picked = answers[qi];
            const ans = Number(q.answerIndex);
            return (
              <div key={qi} className="glass-card rounded-2xl p-4 space-y-2.5 text-xs">
                <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">{qi + 1}. {String(q.question)}</div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {opts.map((opt, oi) => {
                    const isPicked = picked === oi;
                    const isCorrect = picked !== undefined && oi === ans;
                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => setAnswers((p) => ({ ...p, [qi]: oi }))}
                        className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                          isCorrect
                            ? 'border-emerald-500 bg-emerald-500/15'
                            : isPicked
                            ? 'border-rose-500 bg-rose-500/15'
                            : 'glass-subtle border-slate-300/50 dark:border-slate-700/60'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {picked !== undefined && (
                  <div className="text-slate-600 dark:text-slate-300 pt-1">{String(q.explanation || '')}</div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {output && mode === 'flashcards' && items.length > 0 && (
        <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((card, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setFlipped((p) => ({ ...p, [i]: !p[i] }))}
              className="glass-card rounded-2xl p-5 text-left min-h-[140px] flex flex-col justify-between hover:border-cyan-400/50 transition-colors"
            >
              <div className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400">
                {flipped[i] ? 'ANSWER' : 'QUESTION'} · Click to flip
              </div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-2">
                {flipped[i] ? String(card.back) : String(card.front)}
              </div>
            </button>
          ))}
        </section>
      )}

      {output && (mode === 'viva' || mode === 'short_long') && items.length > 0 && (
        <section className="space-y-3">
          {items.map((item, i) => (
            <div key={i} className="glass-card rounded-2xl p-4 space-y-1.5 text-xs">
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                {item.type ? `[${String(item.type).toUpperCase()}] ` : ''}{String(item.question)}
              </div>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{String(item.answer)}</p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
