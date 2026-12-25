import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';

interface Milestone {
  id: string;
  title: string;
  phase: string;
  startDate: string;
  dueDate: string;
  done: boolean;
}

const CAL_KEY = 'researchmind_calendar_v1';

export const ResearchCalendar: React.FC = () => {
  const today = new Date().toISOString().slice(0, 10);
  const [items, setItems] = useState<Milestone[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(CAL_KEY) || '[]') as Milestone[];
    } catch {
      return [];
    }
  });
  const [title, setTitle] = useState('');
  const [phase, setPhase] = useState('Literature Review');
  const [startDate, setStartDate] = useState(today);
  const [dueDate, setDueDate] = useState(today);

  useEffect(() => {
    try {
      localStorage.setItem(CAL_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }, [items]);

  const progress = useMemo(() => {
    if (!items.length) return 0;
    return Math.round((items.filter((i) => i.done).length / items.length) * 100);
  }, [items]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setItems((p) => [
      { id: `ms_${Date.now()}`, title: title.trim(), phase, startDate, dueDate: dueDate >= startDate ? dueDate : startDate, done: false },
      ...p,
    ]);
    setTitle('');
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <CalendarDays className="w-5 h-5 text-cyan-500" />
              Research Calendar &amp; Milestones
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Track project tasks, experiment schedules, and deadlines. Progress reflects actual completed items.
            </p>
          </div>
          <div className="text-xs font-mono">
            Progress: <strong className="text-cyan-600 dark:text-cyan-400">{progress}%</strong> ({items.filter((i) => i.done).length}/{items.length})
          </div>
        </div>
        <div className="h-2 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-cyan-500 to-violet-500 transition-all" style={{ width: `${progress}%` }} />
        </div>
        <form onSubmit={add} className="grid sm:grid-cols-5 gap-2 text-xs">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Milestone title" className="sm:col-span-2 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <select value={phase} onChange={(e) => setPhase(e.target.value)} className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900">
            <option>Literature Review</option>
            <option>Methodology</option>
            <option>Experiment</option>
            <option>Analysis</option>
            <option>Writing</option>
            <option>Defense</option>
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <button type="submit" className="btn-aurora inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl font-medium">
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="sm:col-start-4 p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <span className="text-[11px] text-slate-500 self-center">Due date</span>
        </form>
      </section>

      {items.length > 0 && (
        <section className="glass-card rounded-2xl p-5 space-y-2.5 text-xs">
          <h2 className="text-sm font-semibold">Timeline / Gantt Overview</h2>
          {items.map((m) => (
            <div key={m.id} className="p-3 rounded-xl glass-subtle flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setItems((p) => p.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)))}
                className="flex items-center gap-2.5 text-left min-w-0 flex-1"
              >
                {m.done ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <Circle className="w-4 h-4 text-slate-400 shrink-0" />}
                <div className="min-w-0">
                  <div className={`font-medium truncate ${m.done ? 'line-through text-slate-400' : ''}`}>{m.title}</div>
                  <div className="text-[11px] text-slate-500">{m.phase} · {m.startDate} → {m.dueDate}</div>
                </div>
              </button>
              <div className="flex items-center gap-2">
                <div className="w-24 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden hidden sm:block">
                  <div className={`h-full ${m.done ? 'bg-emerald-500 w-full' : 'bg-cyan-500 w-1/3'}`} />
                </div>
                <button type="button" onClick={() => setItems((p) => p.filter((x) => x.id !== m.id))} className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
