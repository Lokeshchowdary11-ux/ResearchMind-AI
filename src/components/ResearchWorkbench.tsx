import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns2,
  Download,
  ExternalLink,
  Languages,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  SlidersHorizontal,
  Square,
  StickyNote,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { formatCitation } from '../lib/citations';
import { retrieveChunks } from '../lib/rag';
import { notifyRateLimit } from '../lib/rateLimitClient';
import { RESEARCH_TEMPLATES } from '../lib/sampleTemplates';
import {
  AGENT_DEFINITIONS,
  RESEARCH_MODES,
  type AgentExecutionState,
  type AgentLogEntry,
  type CitationStyle,
  type KnowledgeChunk,
  type KnowledgeCollection,
  type ModelSettings,
  type ResearchConfig,
  type ResearchMode,
  type ResearchReport,
  type SourceItem,
} from '../types';
import { ExportModal } from './ExportModal';

interface ResearchWorkbenchProps {
  activeReport: ResearchReport | null;
  allReports: ResearchReport[];
  collections: KnowledgeCollection[];
  chunks: KnowledgeChunk[];
  settings: ModelSettings;
  projectId: string;
  initialPrompt?: string;
  onConsumeInitialPrompt?: () => void;
  onReportComplete: (report: ResearchReport) => void;
  onReportUpdate: (report: ResearchReport) => void;
  onToggleBookmark: (source: SourceItem) => void;
  onSaveNote: (title: string, content: string, reportId?: string) => void;
  onLogTokenUsage: (entry: { model: string; feature: string; totalTokens: number; elapsedMs: number; status: 'ok' | 'error' }) => void;
}

const LANGUAGES = ['English', 'Telugu', 'Hindi', 'Spanish', 'French', 'German', 'Tamil', 'Japanese'];
const SOURCE_OPTIONS: Array<{ id: 'web' | 'arxiv' | 'openalex' | 'crossref' | 'pubmed' | 'semantic_scholar'; label: string }> = [
  { id: 'web', label: 'Google Search Web' },
  { id: 'arxiv', label: 'arXiv' },
  { id: 'openalex', label: 'OpenAlex' },
  { id: 'crossref', label: 'Crossref' },
  { id: 'pubmed', label: 'PubMed' },
  { id: 'semantic_scholar', label: 'Semantic Scholar' },
];

export const ResearchWorkbench: React.FC<ResearchWorkbenchProps> = ({
  activeReport,
  allReports,
  collections,
  chunks,
  settings,
  projectId,
  initialPrompt,
  onConsumeInitialPrompt,
  onReportComplete,
  onReportUpdate,
  onToggleBookmark,
  onSaveNote,
  onLogTokenUsage,
}) => {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<ResearchMode>('standard');
  const [depth, setDepth] = useState<'concise' | 'balanced' | 'comprehensive'>(settings.defaultDepth);
  const [language, setLanguage] = useState(settings.defaultLanguage);
  const [outputLength, setOutputLength] = useState<'short' | 'medium' | 'long'>(settings.defaultOutputLength);
  const [maxSources, setMaxSources] = useState(14);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [customInstructions, setCustomInstructions] = useState('');
  const [preferredSources, setPreferredSources] = useState<Array<'web' | 'arxiv' | 'openalex' | 'crossref' | 'pubmed' | 'semantic_scholar'>>(['web', 'arxiv', 'openalex']);
  const [selectedRagId, setSelectedRagId] = useState<string>('');
  const [showConfig, setShowConfig] = useState(false);

  const [running, setRunning] = useState(false);
  const [liveAgents, setLiveAgents] = useState<AgentExecutionState[]>([]);
  const [liveLogs, setLiveLogs] = useState<AgentLogEntry[]>([]);
  const [liveSources, setLiveSources] = useState<SourceItem[]>([]);
  const [error, setError] = useState('');
  const [viewTab, setViewTab] = useState<'report' | 'workflow' | 'claims' | 'gaps' | 'compare'>('report');
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('APA');
  const [showTranslated, setShowTranslated] = useState(false);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [fullscreenEditor, setFullscreenEditor] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [showExport, setShowExport] = useState(false);
  const [compareReportId, setCompareReportId] = useState('');
  const [noteSavedToast, setNoteSavedToast] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialPrompt) {
      setQuery(initialPrompt);
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, onConsumeInitialPrompt]);

  useEffect(() => {
    if (activeReport && !running) {
      setLiveAgents(activeReport.agents);
      setLiveLogs(activeReport.agentLogs);
      setLiveSources(activeReport.sources);
      setEditDraft(activeReport.markdown);
      setShowTranslated(Boolean(activeReport.translatedMarkdown && activeReport.language !== 'English'));
    }
  }, [activeReport, running]);

  // Autosave edited report body after 1.2s debounce
  useEffect(() => {
    if (!isEditing || !activeReport || editDraft === activeReport.markdown) return;
    const t = setTimeout(() => {
      onReportUpdate({
        ...activeReport,
        markdown: editDraft,
        updatedAt: new Date().toISOString(),
      });
    }, 1200);
    return () => clearTimeout(t);
  }, [editDraft, isEditing, activeReport, onReportUpdate]);

  const applyModeDefaults = (nextMode: ResearchMode) => {
    setMode(nextMode);
    const meta = RESEARCH_MODES.find((m) => m.id === nextMode);
    if (meta) {
      setDepth(meta.defaultDepth);
      setMaxSources(meta.defaultMaxSources);
      setPreferredSources([...meta.defaultSources]);
    }
  };

  const toggleSource = (src: 'web' | 'arxiv' | 'openalex' | 'crossref' | 'pubmed' | 'semantic_scholar') => {
    setPreferredSources((prev) =>
      prev.includes(src) ? (prev.length > 1 ? prev.filter((s) => s !== src) : prev) : [...prev, src]
    );
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setRunning(false);
  };

  const handleRun = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setError('Enter a research question (at least 3 characters).');
      return;
    }

    setError('');
    setRunning(true);
    setViewTab('workflow');
    setLiveLogs([]);
    setLiveSources([]);
    setLiveAgents(
      AGENT_DEFINITIONS.map((def) => ({
        id: def.id,
        name: def.name,
        status: 'queued',
        elapsedMs: 0,
        retries: 0,
        taskSummary: def.description,
        evidenceCount: 0,
      }))
    );

    const startedAt = Date.now();
    const abort = new AbortController();
    abortRef.current = abort;

    const ragChunks = selectedRagId
      ? retrieveChunks({
          query: trimmed,
          chunks: chunks.filter((c) => c.collectionId === selectedRagId),
          strategy: 'hybrid',
          useQueryExpansion: true,
          topK: 8,
        }).hits.map((h) => ({
          title: h.chunk.documentTitle,
          text: h.chunk.text,
          url: h.chunk.metadata.url,
        }))
      : undefined;

    const config: ResearchConfig = {
      mode,
      depth,
      preferredSources,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      language,
      maxSources,
      outputLength,
      customInstructions: customInstructions.trim() || undefined,
      includeRagCollectionId: selectedRagId || undefined,
      model: settings.defaultModel,
      thinkingLevel: settings.thinkingLevel,
      maxRetries: settings.maxRetries,
      agentModels: settings.agentModels,
    };

    try {
      const response = await fetch('/api/research/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed, projectId, config, ragChunks }),
        signal: abort.signal,
      });

      if (!response.ok || !response.body) {
        const errJson = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
        throw new Error(errJson.error || `Failed to start research pipeline (HTTP ${response.status}).`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const eventMatch = frame.match(/^event:\s*(.+)$/m);
          const dataMatch = frame.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const evType = eventMatch[1].trim();
          const payload = JSON.parse(dataMatch[1]);

          if (evType === 'init' && Array.isArray(payload.agents)) {
            setLiveAgents(payload.agents);
          } else if (evType === 'agent') {
            setLiveAgents((prev) => prev.map((a) => (a.id === payload.id ? payload : a)));
          } else if (evType === 'log') {
            setLiveLogs((prev) => [...prev.slice(-120), payload]);
          } else if (evType === 'sources' && Array.isArray(payload)) {
            setLiveSources(payload);
          } else if (evType === 'rate_limit') {
            notifyRateLimit({
              source: payload.source || 'gemini_rate_limit',
              message: payload.message || 'Rate limit reached during research pipeline.',
              retryAfterSeconds: payload.retryAfterSeconds,
              isDailyQuota: Boolean(payload.isDailyQuota),
              retryable: payload.retryable !== false && !payload.isDailyQuota,
              retrying: Boolean(payload.retrying),
              attempt: payload.attempt,
              maxRetries: payload.maxRetries,
              model: payload.model,
              project: payload.project,
              quotaType: payload.quotaType,
              quotaId: payload.quotaId,
              suggestedModel: payload.suggestedModel,
            });
          } else if (evType === 'error') {
            setError(payload.message || 'Pipeline encountered an error.');
          } else if (evType === 'complete') {
            const report = payload as ResearchReport;
            onReportComplete(report);
            onLogTokenUsage({
              model: report.modelUsed,
              feature: `12-Agent Research (${report.mode})`,
              totalTokens: report.totalTokens,
              elapsedMs: report.totalElapsedMs,
              status: 'ok',
            });
            setEditDraft(report.markdown);
            setViewTab('report');
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'Research request failed.';
        setError(msg);
        onLogTokenUsage({
          model: settings.defaultModel,
          feature: `12-Agent Research (${mode})`,
          totalTokens: 0,
          elapsedMs: Date.now() - startedAt,
          status: 'error',
        });
      }
    } finally {
      setRunning(false);
    }
  };

  const uniqueSources = useMemo(
    () => (activeReport?.sources ?? liveSources).filter((s) => !s.isDuplicate),
    [activeReport, liveSources]
  );

  const stageGroups = useMemo(() => {
    const groups = new Map<number, typeof AGENT_DEFINITIONS>();
    for (const def of AGENT_DEFINITIONS) {
      const list = groups.get(def.stage) ?? [];
      list.push(def);
      groups.set(def.stage, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, []);

  const compareReport = useMemo(
    () => allReports.find((r) => r.id === compareReportId) ?? null,
    [allReports, compareReportId]
  );

  const statusLabel = (st: AgentExecutionState['status']) => {
    switch (st) {
      case 'completed': return 'Done';
      case 'running': return 'Running';
      case 'retrying': return 'Retrying';
      case 'failed': return 'Failed';
      case 'skipped': return 'Skipped';
      default: return 'Queued';
    }
  };

  const statusClass = (st: AgentExecutionState['status']) => {
    switch (st) {
      case 'completed': return 'text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30';
      case 'running':
      case 'retrying': return 'text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40';
      case 'failed': return 'text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/70 bg-rose-50/60 dark:bg-rose-950/30';
      default: return 'text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900';
    }
  };

  return (
    <div className="fluid-stage space-y-5 min-w-0">
      {/* Query composer */}
      <section className="rounded-2xl glass-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Agentic Research Studio</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              12 coordinated agents · parallel web & academic retrieval · fact verification · grounded citations
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Apply research template"
              defaultValue=""
              onChange={(e) => {
                const tpl = RESEARCH_TEMPLATES.find((t) => t.id === e.target.value);
                if (tpl) {
                  setQuery(tpl.promptTemplate);
                  applyModeDefaults(tpl.mode);
                  setPreferredSources([...tpl.recommendedSources]);
                  setDepth(tpl.depth);
                }
              }}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="" disabled>Load template...</option>
              {RESEARCH_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowConfig((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Parameters
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            rows={2}
            placeholder="Ask a complex research question (e.g., Compare hybrid RAG architectures vs long-context prompting on multi-hop QA benchmarks)..."
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handleRun();
              }
            }}
            className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-none"
          />
          <div className="flex sm:flex-col gap-2 shrink-0">
            {!running ? (
              <button
                type="button"
                onClick={handleRun}
                className="btn-aurora flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg transition-opacity whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                Run Research
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStop}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition-colors whitespace-nowrap"
              >
                <Square className="w-4 h-4" />
                Stop
              </button>
            )}
          </div>
        </div>

        {/* Mode selector bar */}
        <div className="flex flex-wrap gap-1.5">
          {RESEARCH_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => applyModeDefaults(m.id)}
              title={m.description}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === m.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Expanded configuration panel */}
        {showConfig && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-medium text-slate-700 dark:text-slate-300">Depth</label>
              <select
                value={depth}
                onChange={(e) => setDepth(e.target.value as typeof depth)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="concise">Concise</option>
                <option value="balanced">Balanced</option>
                <option value="comprehensive">Comprehensive</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="font-medium text-slate-700 dark:text-slate-300">Output Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="font-medium text-slate-700 dark:text-slate-300">Report Length</label>
              <select
                value={outputLength}
                onChange={(e) => setOutputLength(e.target.value as typeof outputLength)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="short">Short (~600-850 words)</option>
                <option value="medium">Medium (~1100-1500 words)</option>
                <option value="long">Long (~1800-2600 words)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="font-medium text-slate-700 dark:text-slate-300">Max Sources ({maxSources})</label>
              <input
                type="range"
                min={6}
                max={32}
                value={maxSources}
                onChange={(e) => setMaxSources(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-medium text-slate-700 dark:text-slate-300">Date From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-medium text-slate-700 dark:text-slate-300">Date To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-medium text-slate-700 dark:text-slate-300">Attach RAG Collection</label>
              <select
                value={selectedRagId}
                onChange={(e) => setSelectedRagId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">None</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.chunkCount} chunks)</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
              <label className="font-medium text-slate-700 dark:text-slate-300">Preferred Source Channels</label>
              <div className="flex flex-wrap gap-3 pt-1">
                {SOURCE_OPTIONS.map((opt) => (
                  <label key={opt.id} className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={preferredSources.includes(opt.id)}
                      onChange={() => toggleSource(opt.id)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
              <label className="font-medium text-slate-700 dark:text-slate-300">Custom Instructions (optional)</label>
              <input
                type="text"
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="e.g., Focus on empirical F1 scores and clinical RCT sample sizes."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Tabs */}
      {(activeReport || liveAgents.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
          <div className="max-w-full overflow-x-auto flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
            {(
              [
                ['report', 'Report & Sources'],
                ['workflow', '12-Agent Workflow'],
                ['claims', `Fact Check (${activeReport?.claims.length ?? 0})`],
                ['gaps', `Gaps & Hypotheses (${(activeReport?.researchGaps.length ?? 0) + (activeReport?.hypotheses.length ?? 0)})`],
                ['compare', 'Compare Reports'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewTab(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewTab === id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeReport && (
            <div className="flex flex-wrap items-center gap-2">
              {activeReport.translatedMarkdown && (
                <button
                  type="button"
                  onClick={() => setShowTranslated((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Languages className="w-3.5 h-3.5" />
                  {showTranslated ? 'Show English' : `Show ${activeReport.language}`}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onSaveNote(
                    `Notes: ${activeReport.title.slice(0, 50)}`,
                    activeReport.executiveSummary,
                    activeReport.id
                  );
                  setNoteSavedToast(true);
                  setTimeout(() => setNoteSavedToast(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <StickyNote className="w-3.5 h-3.5" />
                {noteSavedToast ? 'Saved to Notes' : 'Save Summary Note'}
              </button>
              <button
                type="button"
                onClick={() => setShowExport(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
              >
                <Download className="w-3.5 h-3.5" />
                Export
              </button>
            </div>
          )}
        </div>
      )}

      {/* 12-Agent Live Workflow View */}
      {viewTab === 'workflow' && liveAgents.length > 0 && (
        <section className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Parallel 12-Agent Execution Graph
              </h2>
              <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {liveAgents.filter((a) => a.status === 'completed').length}/12 completed
                {activeReport ? ` · Total ${(activeReport.totalElapsedMs / 1000).toFixed(1)}s · ${activeReport.totalTokens} tokens` : ''}
              </div>
            </div>

            <div className="space-y-3">
              {stageGroups.map(([stage, defs]) => (
                <div key={stage} className="flex flex-col md:flex-row md:items-stretch gap-2.5">
                  <div className="md:w-20 shrink-0 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center">
                    Stage {stage + 1}
                  </div>
                  <div className="flex-1 grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {defs.map((def) => {
                      const st = liveAgents.find((a) => a.id === def.id);
                      const status = st?.status ?? 'queued';
                      return (
                        <div
                          key={def.id}
                          className={`rounded-lg border p-3 space-y-1.5 transition-colors ${statusClass(status)}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold truncate">{def.name}</span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums shrink-0">
                              {status === 'running' || status === 'retrying' ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : status === 'completed' ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : status === 'failed' ? (
                                <AlertCircle className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3 opacity-60" />
                              )}
                              {statusLabel(status)}
                            </span>
                          </div>
                          <p className="text-[11px] opacity-85 line-clamp-2">{st?.taskSummary || def.description}</p>
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums opacity-75">
                            <span>{st && st.elapsedMs > 0 ? `${(st.elapsedMs / 1000).toFixed(2)}s` : '—'}</span>
                            <span>
                              {st && st.evidenceCount > 0 ? `${st.evidenceCount} items` : ''}
                              {st && st.retries > 0 ? ` · ${st.retries} retry` : ''}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {liveLogs.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Execution Activity Log</h3>
              <div className="max-h-56 overflow-y-auto font-mono text-[11.5px] space-y-1 text-slate-600 dark:text-slate-400">
                {liveLogs.map((l, idx) => (
                  <div key={idx} className="flex gap-2">
                    <span className="text-slate-400 shrink-0 tabular-nums">
                      {new Date(l.timestamp).toLocaleTimeString([], { hour12: false })}
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">[{l.agentId}]</span>
                    <span className={l.level === 'error' ? 'text-rose-600 dark:text-rose-400' : l.level === 'warning' ? 'text-amber-600 dark:text-amber-400' : ''}>
                      {l.message}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Split-screen Report + Sources Viewer */}
      {viewTab === 'report' && activeReport && (
        <section className={fullscreenEditor ? 'fixed inset-0 z-50 glass-modal p-4 sm:p-6 overflow-y-auto safe-pt safe-pb' : 'grid lg:grid-cols-12 gap-5 items-start'}>
          <div className={`${fullscreenEditor ? 'max-w-5xl mx-auto' : 'lg:col-span-8 lg:max-h-[76dvh] lg:overflow-y-auto'} rounded-2xl glass-card p-4 sm:p-6 space-y-4 min-w-0`}>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="space-y-1 min-w-0">
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{activeReport.title}</h2>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {activeReport.mode.replace('_', ' ')} · {uniqueSources.length} unique sources · {(activeReport.totalElapsedMs / 1000).toFixed(1)}s · Model: {activeReport.modelUsed}
                  {activeReport.totalTokens > 0 ? ` · ${activeReport.totalTokens.toLocaleString()} tokens` : ''}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsEditing((v) => !v)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {isEditing ? 'Preview' : 'Edit Report'}
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenEditor((v) => !v)}
                  aria-label="Toggle fullscreen"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {fullscreenEditor ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {isEditing ? (
              <div className="space-y-2">
                <div className="text-xs text-slate-500 dark:text-slate-400">Markdown editor · changes autosave locally</div>
                <textarea
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  className="w-full min-h-[540px] p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[13px] leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
            ) : (
              <article className="report-prose text-[15px] text-slate-800 dark:text-slate-200">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {showTranslated && activeReport.translatedMarkdown
                    ? activeReport.translatedMarkdown
                    : activeReport.markdown}
                </ReactMarkdown>
              </article>
            )}

            {activeReport.reviewNotes?.overallAssessment && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Reviewer Agent Audit</h3>
                <p className="text-slate-600 dark:text-slate-400">{activeReport.reviewNotes.overallAssessment}</p>
                {activeReport.reviewNotes.unsupportedFlags.length > 0 && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1 text-amber-800 dark:text-amber-300">
                    <div className="font-semibold">Flagged Statements Needing Stronger Evidence</div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {activeReport.reviewNotes.unsupportedFlags.map((f, i) => <li key={i}>{f}</li>)}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {!fullscreenEditor && (
            <aside className="lg:col-span-4 rounded-2xl glass-card p-4 space-y-3 lg:max-h-[76dvh] overflow-y-auto min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Sources & Citations ({uniqueSources.length})
                </h3>
                <select
                  aria-label="Citation style"
                  value={citationStyle}
                  onChange={(e) => setCitationStyle(e.target.value as CitationStyle)}
                  className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="APA">APA</option>
                  <option value="IEEE">IEEE</option>
                  <option value="MLA">MLA</option>
                  <option value="Harvard">Harvard</option>
                </select>
              </div>

              {uniqueSources.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No external sources attached to this report.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {uniqueSources.map((src, idx) => {
                    const expanded = expandedSourceId === src.id;
                    return (
                      <div key={src.id} className="py-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-snug">
                              <span className="font-mono text-indigo-600 dark:text-indigo-400 mr-1">[{idx + 1}]</span>
                              {src.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {src.origin} · {src.year ?? 'n.d.'}
                              {typeof src.credibilityScore === 'number' ? ` · Rubric ${src.credibilityScore}/100` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleBookmark(src)}
                            aria-label="Bookmark source"
                            className="p-1 text-slate-400 hover:text-indigo-600 shrink-0"
                          >
                            {src.bookmarked ? <BookmarkCheck className="w-4 h-4 text-indigo-600" /> : <Bookmark className="w-4 h-4" />}
                          </button>
                        </div>

                        <div className="flex items-center gap-3 text-[11px]">
                          {src.url && (
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedSourceId(expanded ? null : src.id)}
                            className="inline-flex items-center gap-0.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                          >
                            {expanded ? 'Hide details' : 'Cite & basis'}
                            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        </div>

                        {expanded && (
                          <div className="mt-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-[11px] space-y-2 text-slate-700 dark:text-slate-300">
                            <div>
                              <span className="font-semibold">{citationStyle}:</span> {formatCitation(src, citationStyle, idx + 1)}
                            </div>
                            {src.snippet && <p className="text-slate-600 dark:text-slate-400">{src.snippet}</p>}
                            {src.credibilityBasis && src.credibilityBasis.length > 0 && (
                              <div className="space-y-0.5">
                                <div className="font-semibold">Credibility rubric basis:</div>
                                <ul className="list-disc pl-4 space-y-0.5 text-slate-500 dark:text-slate-400">
                                  {src.credibilityBasis.map((b, i) => <li key={i}>{b}</li>)}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>
          )}
        </section>
      )}

      {/* Fact Check Tab */}
      {viewTab === 'claims' && activeReport && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Extracted Claim Verification</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Model confidence indicators reflect evidence alignment with retrieved sources and do not guarantee factual certainty.
            </p>
          </div>
          {activeReport.claims.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No structured claims were extracted for this run.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeReport.claims.map((c) => (
                <div key={c.id} className="py-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{c.claim}</span>
                    <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {c.status.replace('_', ' ')} · confidence {(c.confidence * 100).toFixed(0)}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">Basis: {c.basis}</p>
                  {c.recommendation && <p className="text-xs text-indigo-600 dark:text-indigo-400">Note: {c.recommendation}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Gaps & Hypotheses Tab */}
      {viewTab === 'gaps' && activeReport && (
        <section className="grid md:grid-cols-3 gap-4">
          {[
            { title: 'Critical Methodological Notes', items: activeReport.critiques },
            { title: 'Open Research Gaps', items: activeReport.researchGaps },
            { title: 'Testable Hypotheses', items: activeReport.hypotheses },
          ].map((panel) => (
            <div key={panel.title} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{panel.title}</h3>
              {panel.items.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">None recorded for this report.</p>
              ) : (
                <ul className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-4">
                  {panel.items.map((it, idx) => <li key={idx}>{it}</li>)}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Side-by-side Report Comparison */}
      {viewTab === 'compare' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <Columns2 className="w-4 h-4 text-slate-500" />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Compare active report with:</span>
            <select
              value={compareReportId}
              onChange={(e) => setCompareReportId(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">Select another saved report...</option>
              {allReports.filter((r) => r.id !== activeReport?.id).map((r) => (
                <option key={r.id} value={r.id}>{r.title}</option>
              ))}
            </select>
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            {[activeReport, compareReport].map((rep, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 max-h-[65vh] overflow-y-auto">
                {rep ? (
                  <>
                    <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{rep.title}</h3>
                      <div className="text-[11px] text-slate-500">{rep.mode} · {rep.sources.filter((s) => !s.isDuplicate).length} sources</div>
                    </div>
                    <article className="report-prose text-[13.5px] text-slate-800 dark:text-slate-200">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{rep.markdown}</ReactMarkdown>
                    </article>
                  </>
                ) : (
                  <p className="text-xs text-slate-500 py-10 text-center">Select a second report to compare side by side.</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {showExport && activeReport && (
        <ExportModal report={activeReport} onClose={() => setShowExport(false)} />
      )}
    </div>
  );
};
