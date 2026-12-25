import React, { useEffect, useState } from 'react';
import { ClipboardList, Plus, Trash2 } from 'lucide-react';

interface ExperimentRecord {
  id: string;
  title: string;
  objective: string;
  hypothesis: string;
  independentVar: string;
  dependentVar: string;
  controlGroup: string;
  metrics: string;
  ethicsNotes: string;
  observations: Array<{ ts: string; note: string }>;
  createdAt: string;
}

const EXP_KEY = 'researchmind_experiments_v1';

export const ExperimentDesigner: React.FC = () => {
  const [items, setItems] = useState<ExperimentRecord[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(EXP_KEY) || '[]') as ExperimentRecord[];
    } catch {
      return [];
    }
  });
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [iv, setIv] = useState('');
  const [dv, setDv] = useState('');
  const [control, setControl] = useState('');
  const [metrics, setMetrics] = useState('Precision@K, Recall@K, MRR, Latency');
  const [ethics, setEthics] = useState('');
  const [obsDrafts, setObsDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      localStorage.setItem(EXP_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }, [items]);

  const addExperiment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setItems((prev) => [
      {
        id: `exp_${Date.now()}`,
        title: title.trim(),
        objective: objective.trim(),
        hypothesis: hypothesis.trim(),
        independentVar: iv.trim(),
        dependentVar: dv.trim(),
        controlGroup: control.trim(),
        metrics: metrics.trim(),
        ethicsNotes: ethics.trim(),
        observations: [],
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setTitle('');
    setObjective('');
    setHypothesis('');
    setIv('');
    setDv('');
    setControl('');
    setEthics('');
  };

  const addObservation = (id: string) => {
    const note = (obsDrafts[id] ?? '').trim();
    if (!note) return;
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? { ...it, observations: [{ ts: new Date().toISOString(), note }, ...it.observations] }
          : it
      )
    );
    setObsDrafts((p) => ({ ...p, [id]: '' }));
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <ClipboardList className="w-5 h-5 text-cyan-500" />
            Scientific Experiment Designer
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Plan controlled experiments, define variables &amp; ethics considerations, and log genuine timestamped observations locally.
          </p>
        </div>

        <form onSubmit={addExperiment} className="grid sm:grid-cols-2 gap-3 text-xs">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Experiment Title" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={metrics} onChange={(e) => setMetrics(e.target.value)} placeholder="Evaluation Metrics" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="Research Objective" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={hypothesis} onChange={(e) => setHypothesis(e.target.value)} placeholder="Testable Hypothesis" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={iv} onChange={(e) => setIv(e.target.value)} placeholder="Independent Variable" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={dv} onChange={(e) => setDv(e.target.value)} placeholder="Dependent Variable" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={control} onChange={(e) => setControl(e.target.value)} placeholder="Control / Baseline Group" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={ethics} onChange={(e) => setEthics(e.target.value)} placeholder="Risk / Ethics / Reproducibility Notes" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <div className="sm:col-span-2">
            <button type="submit" className="btn-aurora inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium">
              <Plus className="w-3.5 h-3.5" /> Create Experiment Protocol
            </button>
          </div>
        </form>
      </section>

      {items.map((exp) => (
        <section key={exp.id} className="glass-card rounded-2xl p-5 space-y-3 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">{exp.title}</h2>
              <p className="text-slate-500">Created {new Date(exp.createdAt).toLocaleString()} · Metrics: {exp.metrics}</p>
            </div>
            <button type="button" onClick={() => setItems((p) => p.filter((x) => x.id !== exp.id))} className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg"><Trash2 className="w-4 h-4" /></button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {exp.objective && <div className="p-2.5 rounded-lg glass-subtle"><strong>Objective:</strong> {exp.objective}</div>}
            {exp.hypothesis && <div className="p-2.5 rounded-lg glass-subtle"><strong>Hypothesis:</strong> {exp.hypothesis}</div>}
            {exp.independentVar && <div className="p-2.5 rounded-lg glass-subtle"><strong>IV / DV:</strong> {exp.independentVar} → {exp.dependentVar}</div>}
            {exp.controlGroup && <div className="p-2.5 rounded-lg glass-subtle"><strong>Control:</strong> {exp.controlGroup}</div>}
            {exp.ethicsNotes && <div className="p-2.5 rounded-lg glass-subtle"><strong>Ethics/Repro:</strong> {exp.ethicsNotes}</div>}
          </div>
          <div className="flex gap-2">
            <input
              value={obsDrafts[exp.id] ?? ''}
              onChange={(e) => setObsDrafts((p) => ({ ...p, [exp.id]: e.target.value }))}
              placeholder="Record an actual observation or run result..."
              className="flex-1 p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900"
            />
            <button type="button" onClick={() => addObservation(exp.id)} className="px-3 py-2 rounded-lg btn-aurora font-medium">Log Observation</button>
          </div>
          {exp.observations.length > 0 && (
            <ul className="space-y-1">
              {exp.observations.map((o, idx) => (
                <li key={idx} className="p-2 rounded-lg glass-subtle flex justify-between gap-2">
                  <span>{o.note}</span>
                  <span className="font-mono text-[10px] text-slate-500 shrink-0">{new Date(o.ts).toLocaleTimeString()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
};
