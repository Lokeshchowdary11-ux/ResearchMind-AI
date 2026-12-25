import React, { useState } from 'react';
import { Loader2, MessageSquareQuote, Volume2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ModelSettings, ResearchReport } from '../types';

interface VivaQuestion {
  category: string;
  difficulty: string;
  question: string;
  keyPoints?: string[];
}

export const VivaSimulator: React.FC<{ reports: ResearchReport[]; settings: ModelSettings }> = ({ reports, settings }) => {
  const [context, setContext] = useState(reports[0]?.markdown.slice(0, 8000) ?? '');
  const [questions, setQuestions] = useState<VivaQuestion[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [evalBusy, setEvalBusy] = useState(false);
  const [error, setError] = useState('');

  const generateQuestions = async () => {
    if (context.trim().length < 20) {
      setError('Paste a project summary or select a saved report first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/research-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: 'viva_questions', input: context, model: settings.defaultModel }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to generate viva questions.');
      const qs = (json.data?.questions ?? []) as VivaQuestion[];
      setQuestions(qs);
      setSelectedIdx(0);
      setFeedback('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const evaluateAnswer = async () => {
    const q = questions[selectedIdx];
    if (!q || answer.trim().length < 10) return;
    setEvalBusy(true);
    setError('');
    try {
      const res = await fetch('/api/research-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool: 'viva_feedback',
          input: `Question: ${q.question}\nStudent Answer: ${answer}`,
          context: context.slice(0, 4000),
          model: settings.defaultModel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Feedback failed.');
      setFeedback(json.text || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setEvalBusy(false);
    }
  };

  const speak = (text: string) => {
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <MessageSquareQuote className="w-5 h-5 text-cyan-500" />
            Research Defense &amp; Viva Simulator
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Practice oral defense questions generated from your real project text. Feedback is AI practice guidance, not official grading.
          </p>
        </div>
        <textarea rows={4} value={context} onChange={(e) => setContext(e.target.value)} placeholder="Paste your thesis/project abstract, methodology, or report summary..." className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-sm" />
        <div className="flex items-center gap-3">
          <button type="button" onClick={generateQuestions} disabled={busy} className="btn-aurora inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium disabled:opacity-60">
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Generate Viva Questions
          </button>
          {error && <span className="text-xs text-rose-600 dark:text-rose-400">{error}</span>}
        </div>
      </section>

      {questions.length > 0 && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {questions.map((q, i) => (
              <button key={i} type="button" onClick={() => { setSelectedIdx(i); setFeedback(''); }} className={`px-2.5 py-1 rounded-lg border ${selectedIdx === i ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 font-semibold' : 'border-slate-300/60 dark:border-slate-700'}`}>
                Q{i + 1} · {q.category}
              </button>
            ))}
          </div>
          {questions[selectedIdx] && (
            <div className="p-4 rounded-xl glass-subtle space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-violet-600 dark:text-violet-400">{questions[selectedIdx].category} · {questions[selectedIdx].difficulty}</span>
                <button type="button" onClick={() => speak(questions[selectedIdx].question)} className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400"><Volume2 className="w-3.5 h-3.5" /> Read Aloud</button>
              </div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{questions[selectedIdx].question}</div>
            </div>
          )}
          <textarea rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type your spoken/written defense answer here..." className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-sm" />
          <button type="button" onClick={evaluateAnswer} disabled={evalBusy} className="btn-aurora inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-medium disabled:opacity-60">
            {evalBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Get Practice Feedback
          </button>
          {feedback && (
            <article className="report-prose p-4 rounded-xl glass-subtle text-sm">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{feedback}</ReactMarkdown>
            </article>
          )}
        </section>
      )}
    </div>
  );
};
