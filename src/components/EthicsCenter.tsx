import React, { useState } from 'react';
import { Check, Copy, ShieldAlert } from 'lucide-react';

const CHECKLIST = [
  'All AI-assisted synthesis, summarization, or drafting is disclosed transparently.',
  'Citations, DOIs, authors, and publication dates were verified against primary registries.',
  'No fabricated experimental metrics, p-values, or synthetic results are presented as real.',
  'Dataset licenses, privacy constraints, and consent obligations have been checked.',
  'Code, parameters, and prompts required for reproducibility are documented.',
  'Human review was completed before making academic or consequential conclusions.',
];

export const EthicsCenter: React.FC = () => {
  const [checks, setChecks] = useState<boolean[]>(() => CHECKLIST.map(() => false));
  const [projectTitle, setProjectTitle] = useState('');
  const [toolsUsed, setToolsUsed] = useState('ResearchMind AI (Google Gemini API, Crossref, OpenAlex, arXiv, simple-statistics)');
  const [copied, setCopied] = useState(false);

  const disclosure = `**AI-Use & Research Integrity Disclosure**\nDuring preparation of "${projectTitle || '[Manuscript / Project Title]'}", the authors used ${toolsUsed} to assist with literature discovery, structured drafting support, citation organization, and deterministic statistical verification. All scholarly references were checked against source registries, and the authors assume full responsibility for the final content, analysis, and conclusions. This self-check does not constitute formal institutional ethics board (IRB) approval.`;

  const copyDisclosure = async () => {
    try {
      await navigator.clipboard.writeText(disclosure);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <ShieldAlert className="w-5 h-5 text-cyan-500" />
            Research Ethics &amp; Integrity Center
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Responsible AI guidance, reproducibility checklist, and disclosure statement generator. Note: does not represent formal IRB/institutional ethics certification.
          </p>
        </div>
        <div className="space-y-2 text-xs">
          {CHECKLIST.map((item, i) => (
            <label key={i} className="flex items-start gap-2.5 p-2.5 rounded-xl glass-subtle cursor-pointer">
              <input
                type="checkbox"
                checked={checks[i]}
                onChange={(e) => setChecks((p) => p.map((v, idx) => (idx === i ? e.target.checked : v)))}
                className="mt-0.5 rounded accent-cyan-500"
              />
              <span>{item}</span>
            </label>
          ))}
        </div>
        <div className="text-xs text-slate-500">
          Completed: <strong className="text-cyan-600 dark:text-cyan-400">{checks.filter(Boolean).length} / {CHECKLIST.length}</strong> integrity checks
        </div>
      </section>

      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">AI-Use Disclosure Statement Generator</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <input value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} placeholder="Paper / Project Title" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={toolsUsed} onChange={(e) => setToolsUsed(e.target.value)} placeholder="Tools & models used" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
        </div>
        <pre className="p-3.5 rounded-xl glass-subtle whitespace-pre-wrap font-sans text-xs leading-relaxed">{disclosure}</pre>
        <button type="button" onClick={copyDisclosure} className="btn-aurora inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium">
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied' : 'Copy Disclosure'}
        </button>
      </section>
    </div>
  );
};
