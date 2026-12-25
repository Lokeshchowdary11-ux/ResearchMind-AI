import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, FileText, FolderKanban, Search, X } from 'lucide-react';
import type { AppRoute, ResearchNote, ResearchReport } from '../types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenReport: (reportId: string) => void;
  reports: ResearchReport[];
  notes: ResearchNote[];
}

const ROUTES: Array<{ id: AppRoute; label: string; description: string }> = [
  { id: 'overview', label: 'Overview', description: 'Workspace summary and quick launch' },
  { id: 'research', label: 'Agentic Research', description: 'Run 12-agent research pipeline' },
  { id: 'debate', label: 'AI Debate Arena', description: 'Multi-perspective supporting, opposing, and judge synthesis' },
  { id: 'academic', label: 'Academic Explorer', description: 'Search arXiv, OpenAlex, Crossref, PubMed, Semantic Scholar' },
  { id: 'gaps', label: 'Gap Finder', description: 'Identify unexplored questions, limitations, and hypotheses' },
  { id: 'rag', label: 'RAG Knowledge Base', description: 'Manage collections and citation-grounded Q&A' },
  { id: 'graph', label: 'Knowledge Graph', description: 'Extract and visualize entity/concept graphs from reports' },
  { id: 'multimodal', label: 'Multimodal Analyzer', description: 'Analyze PDF, DOCX, CSV, XLSX, images, audio, URLs' },
  { id: 'nlp', label: 'NLP Laboratory', description: '18 deterministic and AI NLP algorithms including Telugu-English' },
  { id: 'analytics', label: 'Data Analytics', description: 'Charts, graphs, similarity heatmaps, CSV/Excel analysis' },
  { id: 'playground', label: 'Model Playground', description: 'Side-by-side Gemini model comparison with real timing metrics' },
  { id: 'slides', label: 'Presentation Studio', description: 'Generate editable slide decks and export PPTX' },
  { id: 'study', label: 'Study Assistant', description: 'Create MCQs, flashcards, viva Q&A, and study notes' },
  { id: 'factcheck', label: 'Fact Checker', description: 'Verify claims and assess source credibility' },
  { id: 'voice', label: 'Voice Assistant', description: 'Speech-to-text, TTS narration, English & Telugu' },
  { id: 'workspace', label: 'Projects & Notes', description: 'Folders, saved reports, bookmarks, comparison, backup' },
  { id: 'evaluation', label: 'Evaluation Suite', description: 'Reproducible IR benchmarks: TF-IDF vs Semantic vs Hybrid' },
  { id: 'monitoring', label: 'Topic Monitoring', description: 'Track topics and run live on-demand academic API checks' },
  { id: 'diagnostics', label: 'System Diagnostics', description: 'Health, Firestore status, and magic-byte file validator' },
  { id: 'security', label: 'Security & Access', description: 'Guest isolation, auth checks, TOTP MFA, self-test' },
  { id: 'appearance', label: '12 Themes & 3D Lab', description: '6 realistic Three.js 3D labs + 6 dynamic 2D research themes' },
  { id: 'supervisor', label: 'Research Supervisor', description: 'Question refinement, objectives, scope, and roadmaps' },
  { id: 'slr', label: 'Systematic Review', description: 'PRISMA-inspired search, dedupe, screening, and synthesis' },
  { id: 'methodology', label: 'Methodology Builder', description: 'Research design, sampling, variables, and threats to validity' },
  { id: 'stats', label: 'Statistical Analysis', description: 'Validated descriptive stats, t-tests, ANOVA, regression, chi-square' },
  { id: 'hypothesis', label: 'Hypothesis Testing', description: 'H0/H1 formulation and live Welch t-test verification' },
  { id: 'datasets', label: 'Dataset Discovery', description: 'Live search on Hugging Face, Zenodo, World Bank, and repository links' },
  { id: 'experiments', label: 'Experiment Designer', description: 'Experimental protocols and timestamped observation logs' },
  { id: 'equations', label: 'Equation Workspace', description: 'Safe KaTeX rendering, mathjs derivatives, plots, and matrices' },
  { id: 'trends', label: 'Trend Intelligence', description: 'Publication year trends and term frequency from live metadata' },
  { id: 'bias', label: 'Bias Detector', description: 'Audit observed vs potential bias and confounding risks' },
  { id: 'paper', label: 'Paper Studio', description: 'Manuscript editor with autosave and MD/PDF/DOCX exports' },
  { id: 'peerreview', label: 'AI Peer Reviewer', description: 'Pre-submission structured review suggestions' },
  { id: 'citations', label: 'Citation Manager', description: 'Real Crossref DOI lookup, 6 styles, BibTeX/RIS import-export' },
  { id: 'originality', label: 'Originality Checker', description: 'Deterministic n-gram Jaccard, cosine, and duplicate check' },
  { id: 'journals', label: 'Journal Finder', description: 'Live OpenAlex venue lookup and predatory-journal checklist' },
  { id: 'poster', label: 'Poster Generator', description: 'Editable A0/A1/A2 poster with QR code and PDF export' },
  { id: 'viva', label: 'Viva Simulator', description: 'Defense questions, practice feedback, and speech playback' },
  { id: 'calendar', label: 'Research Calendar', description: 'Milestones, deadlines, and Gantt completion progress' },
  { id: 'ethics', label: 'Research Ethics', description: 'Integrity checklist and AI-use disclosure statement generator' },
  { id: 'account', label: 'Account Settings', description: 'Profile, avatar upload, password/email updates, cloud deletion' },
  { id: 'settings', label: 'Model Settings', description: 'Gemini models, reasoning depth, retries, token usage' },
  { id: 'docs', label: 'Documentation', description: 'Architecture, Firebase setup, security, deployment, viva Q&A' },
];

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  onOpenReport,
  reports,
  notes,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedRoutes = ROUTES.filter(
      (r) => !q || r.label.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)
    );
    const matchedReports = reports
      .filter((r) => !q || r.title.toLowerCase().includes(q) || r.query.toLowerCase().includes(q))
      .slice(0, 5);
    const matchedNotes = notes
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q))
      .slice(0, 4);
    return { matchedRoutes, matchedReports, matchedNotes };
  }, [query, reports, notes]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[8dvh] sm:pt-[12dvh] px-3 sm:px-4">
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[3px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl max-h-[84dvh] flex flex-col rounded-2xl glass-modal shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to module, saved report, or research note..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 max-h-[64dvh] overflow-y-auto p-2 space-y-3">
          <div>
            <div className="px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">Modules</div>
            {results.matchedRoutes.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  onNavigate(r.id);
                  onClose();
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{r.label}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.description}</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-2" />
              </button>
            ))}
          </div>

          {results.matchedReports.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">Saved Reports</div>
              {results.matchedReports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onOpenReport(r.id);
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{r.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{r.mode} · {new Date(r.createdAt).toLocaleDateString()}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {results.matchedNotes.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">Research Notes</div>
              {results.matchedNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onNavigate('workspace');
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <FolderKanban className="w-4 h-4 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{n.title}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
