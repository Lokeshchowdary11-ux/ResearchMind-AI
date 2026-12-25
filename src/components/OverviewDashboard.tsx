import React from 'react';
import {
  ArrowRight,
  Compass,
  Database,
  FileText,
  FlaskConical,
  GraduationCap,
  ShieldCheck,
} from 'lucide-react';
import type { AppRoute, ResearchReport } from '../types';
import { AGENT_DEFINITIONS } from '../types';
import { BRANDING } from '../config/branding';
import { BrandLogo } from './BrandLogo';
import { DeveloperCredit } from './DeveloperCredit';

interface OverviewDashboardProps {
  reports: ResearchReport[];
  collectionsCount: number;
  chunksCount: number;
  bookmarksCount: number;
  notesCount: number;
  geminiConfigured: boolean | null;
  onNavigate: (route: AppRoute) => void;
  onOpenReport: (reportId: string) => void;
  onStartResearchWithPrompt: (prompt: string) => void;
}

const STARTER_PROMPTS = [
  'Hybrid BM25 and dense vector retrieval evaluation on domain-specific RAG',
  'Recent advances in Telugu-English code-mixed sentiment analysis datasets',
  'Fact verification and hallucination mitigation architectures for multi-agent LLMs',
];

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  reports,
  collectionsCount,
  chunksCount,
  bookmarksCount,
  notesCount,
  geminiConfigured,
  onNavigate,
  onOpenReport,
  onStartResearchWithPrompt,
}) => {
  return (
    <div className="fluid-stage space-y-6">
      <section className="rounded-2xl glass-card p-5 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <BrandLogo variant="monogram" size={56} className="shrink-0" />
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-blue-700 dark:text-cyan-400">
              <span>{BRANDING.tagline}</span>
              <span className="opacity-50">·</span>
              <span>12-Agent Authenticated Research OS</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {BRANDING.appName}
            </h1>
            <p className="text-[13.5px] sm:text-[14.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Conduct evidence-grounded investigations across live web search, arXiv, OpenAlex, Crossref, PubMed, Semantic Scholar, and your own knowledge collections.
            </p>
            <DeveloperCredit size="xs" align="left" className="pt-0.5" />
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('research')}
            className="btn-aurora inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-opacity"
          >
            <Compass className="w-4 h-4" />
            Launch Agentic Research
          </button>
          <button
            type="button"
            onClick={() => onNavigate('academic')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <GraduationCap className="w-4 h-4" />
            Explore Academic Papers
          </button>
          <button
            type="button"
            onClick={() => onNavigate('nlp')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <FlaskConical className="w-4 h-4" />
            Open NLP Lab
          </button>
        </div>

        {geminiConfigured === false && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
            <strong>Notice:</strong> Server-side <code className="font-mono">GEMINI_API_KEY</code> is not detected. Public academic search (arXiv, OpenAlex, Crossref, PubMed, Semantic Scholar), deterministic NLP Lab (18 algorithms), IR Evaluation Suite, and local RAG retrieval work right away. Add your key in AI Studio Secrets to enable AI synthesis, web search grounding, multimodal PDF/image/audio analysis, and embeddings.
          </div>
        )}

        <div className="pt-2 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Try a research prompt</div>
          <div className="flex flex-wrap gap-2">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => onStartResearchWithPrompt(prompt)}
                className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors text-left"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="adaptive-kpi-grid">
        {[
          { label: 'Saved Reports', value: reports.length, route: 'workspace' as AppRoute, detail: 'Autosaved locally' },
          { label: 'RAG Collections', value: collectionsCount, route: 'rag' as AppRoute, detail: `${chunksCount} indexed chunks` },
          { label: 'Bookmarked Sources', value: bookmarksCount, route: 'workspace' as AppRoute, detail: 'Cited references' },
          { label: 'Research Notes', value: notesCount, route: 'workspace' as AppRoute, detail: 'Personal workspace' },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigate(item.route)}
            className="rounded-2xl glass-card p-4 text-left hover:border-cyan-400/50 transition-colors"
          >
            <div className="text-xs text-slate-600 dark:text-slate-400">{item.label}</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {item.value}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{item.detail}</div>
          </button>
        ))}
      </section>

      <section className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Recent Research Reports</h2>
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {reports.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              <FileText className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No research reports yet</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Run your first 12-agent investigation to generate a citation-grounded report with verification checks and exportable slides.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {reports.slice(0, 5).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenReport(r.id)}
                  className="w-full py-3 text-left flex items-start justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{r.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {r.mode.replace('_', ' ')} · {r.sources.filter((s) => !s.isDuplicate).length} sources · {new Date(r.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {(r.totalElapsedMs / 1000).toFixed(1)}s
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">12-Agent Architecture</h2>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {AGENT_DEFINITIONS.map((a, idx) => (
              <div key={a.id} className="flex items-start gap-2.5 text-xs">
                <span className="font-mono tabular-nums text-slate-400 w-5 shrink-0">{String(idx + 1).padStart(2, '0')}</span>
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 dark:text-slate-200">{a.name}</div>
                  <div className="text-slate-500 dark:text-slate-400">{a.role}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onNavigate('factcheck')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Fact Check
            </button>
            <button
              type="button"
              onClick={() => onNavigate('rag')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Database className="w-3.5 h-3.5" /> RAG Store
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
