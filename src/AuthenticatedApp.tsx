import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  ClipboardList,
  FileCheck2,
  Maximize2,
  Menu,
  Minimize2,
  Monitor,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { AppFooter } from './components/AppFooter';
import { type AuthViewMode } from './components/AuthViews';
import { BrandLogo } from './components/BrandLogo';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LegalModal, type LegalDocKind } from './components/LegalModals';
import { OverviewDashboard } from './components/OverviewDashboard';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { RateLimitBanner } from './components/RateLimitBanner';
import { ResearchBackground } from './components/ResearchBackground';
import { Sidebar } from './components/Sidebar';
import { lazyNamed } from './lib/lazyRetry';

const AcademicExplorer = lazyNamed(() => import('./components/AcademicExplorer'), 'AcademicExplorer');
const AccountSettings = lazyNamed(() => import('./components/AccountSettings'), 'AccountSettings');
const AppearancePanel = lazyNamed(() => import('./components/AppearancePanel'), 'AppearancePanel');
const BiasDetector = lazyNamed(() => import('./components/BiasDetector'), 'BiasDetector');
const CitationManager = lazyNamed(() => import('./components/CitationManager'), 'CitationManager');
const DataAnalytics = lazyNamed(() => import('./components/DataAnalytics'), 'DataAnalytics');
const DatasetDiscovery = lazyNamed(() => import('./components/DatasetDiscovery'), 'DatasetDiscovery');
const DebateArena = lazyNamed(() => import('./components/DebateArena'), 'DebateArena');
const DocsView = lazyNamed(() => import('./components/DocsView'), 'DocsView');
const EquationWorkspace = lazyNamed(() => import('./components/EquationWorkspace'), 'EquationWorkspace');
const EthicsCenter = lazyNamed(() => import('./components/EthicsCenter'), 'EthicsCenter');
const EvaluationSuite = lazyNamed(() => import('./components/EvaluationSuite'), 'EvaluationSuite');
const ExperimentDesigner = lazyNamed(() => import('./components/ExperimentDesigner'), 'ExperimentDesigner');
const FactChecker = lazyNamed(() => import('./components/FactChecker'), 'FactChecker');
const GapFinder = lazyNamed(() => import('./components/GapFinder'), 'GapFinder');
const GuidedResearchTool = lazyNamed(() => import('./components/GuidedResearchTool'), 'GuidedResearchTool');
const HypothesisLab = lazyNamed(() => import('./components/HypothesisLab'), 'HypothesisLab');
const JournalFinder = lazyNamed(() => import('./components/JournalFinder'), 'JournalFinder');
const KnowledgeGraphView = lazyNamed(() => import('./components/KnowledgeGraphView'), 'KnowledgeGraphView');
const ModelPlayground = lazyNamed(() => import('./components/ModelPlayground'), 'ModelPlayground');
const MultimodalAnalyzer = lazyNamed(() => import('./components/MultimodalAnalyzer'), 'MultimodalAnalyzer');
const NlpLab = lazyNamed(() => import('./components/NlpLab'), 'NlpLab');
const OriginalityChecker = lazyNamed(() => import('./components/OriginalityChecker'), 'OriginalityChecker');
const PaperStudio = lazyNamed(() => import('./components/PaperStudio'), 'PaperStudio');
const PosterGenerator = lazyNamed(() => import('./components/PosterGenerator'), 'PosterGenerator');
const PresentationStudio = lazyNamed(() => import('./components/PresentationStudio'), 'PresentationStudio');
const RagKnowledgeBase = lazyNamed(() => import('./components/RagKnowledgeBase'), 'RagKnowledgeBase');
const ResearchCalendar = lazyNamed(() => import('./components/ResearchCalendar'), 'ResearchCalendar');
const ResearchMonitoring = lazyNamed(() => import('./components/ResearchMonitoring'), 'ResearchMonitoring');
const ResearchWorkbench = lazyNamed(() => import('./components/ResearchWorkbench'), 'ResearchWorkbench');
const SecurityPanel = lazyNamed(() => import('./components/SecurityPanel'), 'SecurityPanel');
const SettingsPanel = lazyNamed(() => import('./components/SettingsPanel'), 'SettingsPanel');
const StatsLab = lazyNamed(() => import('./components/StatsLab'), 'StatsLab');
const StudyAssistant = lazyNamed(() => import('./components/StudyAssistant'), 'StudyAssistant');
const SystemDiagnostics = lazyNamed(() => import('./components/SystemDiagnostics'), 'SystemDiagnostics');
const SystematicReview = lazyNamed(() => import('./components/SystematicReview'), 'SystematicReview');
const TrendIntelligence = lazyNamed(() => import('./components/TrendIntelligence'), 'TrendIntelligence');
const VivaSimulator = lazyNamed(() => import('./components/VivaSimulator'), 'VivaSimulator');
const VoiceAssistant = lazyNamed(() => import('./components/VoiceAssistant'), 'VoiceAssistant');
const WorkspaceManager = lazyNamed(() => import('./components/WorkspaceManager'), 'WorkspaceManager');
import { testFirestoreConnection } from './lib/firebase';
import {
  deleteReportFromFirestore,
  ensureUserProfileInFirestore,
  syncBookmarkToFirestore,
  syncNoteToFirestore,
  syncProjectToFirestore,
  syncReportToFirestore,
  updateUserProfilePrefs,
} from './lib/firebaseSync';
import { chunkText } from './lib/rag';
import {
  clearAllWorkspaceData,
  createEmptyWorkspace,
  loadWorkspace,
  saveWorkspace,
  type WorkspaceSnapshot,
} from './lib/storage';
import {
  DEFAULT_APPEARANCE,
  type AppRoute,
  type AppearanceSettings,
  type AuthSessionInfo,
  type BackgroundThemeId,
  type ConversationMessage,
  type GlassSettings,
  type KnowledgeChunk,
  type ModelSettings,
  type ResearchNote,
  type ResearchProject,
  type ResearchReport,
  type ServerCapabilities,
  type SourceItem,
  type ThemeMode,
} from './types';

const ROUTE_TITLES: Record<AppRoute, string> = {
  overview: 'Overview',
  research: 'Agentic Research',
  academic: 'Academic Explorer',
  rag: 'RAG Knowledge Base',
  multimodal: 'Multimodal Analyzer',
  nlp: 'NLP Laboratory',
  analytics: 'Data Analytics',
  factcheck: 'Fact Checker',
  voice: 'Voice Assistant',
  workspace: 'Projects & Notes',
  evaluation: 'Evaluation Suite',
  debate: 'AI Debate Arena',
  graph: 'Knowledge Graph',
  gaps: 'Gap Finder',
  slides: 'Presentation Studio',
  study: 'Study Assistant',
  playground: 'Model Playground',
  monitoring: 'Topic Monitoring',
  diagnostics: 'System Diagnostics',
  appearance: '12 Themes & 3D Lab',
  account: 'Account Settings',
  security: 'Security Center',
  settings: 'App Settings',
  docs: 'Documentation',
  supervisor: 'Research Supervisor',
  slr: 'Systematic Review',
  methodology: 'Methodology Builder',
  stats: 'Statistical Analysis',
  hypothesis: 'Hypothesis Testing',
  datasets: 'Dataset Discovery',
  experiments: 'Experiment Designer',
  equations: 'Equation Workspace',
  trends: 'Trend Intelligence',
  bias: 'Bias Detector',
  paper: 'Paper Studio',
  peerreview: 'AI Peer Reviewer',
  citations: 'Citation Manager',
  originality: 'Originality Checker',
  journals: 'Journal Finder',
  poster: 'Poster Generator',
  viva: 'Viva Simulator',
  calendar: 'Research Calendar',
  ethics: 'Research Ethics',
};

const THEME_STORAGE_KEY = 'researchmind_theme_v1';
const APPEARANCE_STORAGE_KEY = 'researchmind_appearance_v1';
const SIDEBAR_STORAGE_KEY = 'researchmind_sidebar_collapsed_v1';

function computeIsDark(theme: ThemeMode): boolean {
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  return theme === 'dark' || (theme === 'system' && prefersDark);
}

function applyAppearanceVars(appearance: AppearanceSettings) {
  const blur = Math.min(24, Math.max(12, Math.round(appearance.blurPx)));
  const alpha = Math.min(0.85, Math.max(0.1, Number(appearance.opacity)));
  const strong = Math.min(0.92, alpha + 0.1);
  const subtle = Math.max(0.08, alpha - 0.06);
  const reflection = Math.min(1.5, Math.max(0, Number(appearance.reflectionIntensity ?? 0.9)));
  const root = document.documentElement.style;
  root.setProperty('--glass-blur', `${blur}px`);
  root.setProperty('--glass-alpha', String(alpha.toFixed(2)));
  root.setProperty('--glass-alpha-strong', String(strong.toFixed(2)));
  root.setProperty('--glass-alpha-subtle', String(subtle.toFixed(2)));
  root.setProperty('--glass-reflection-opacity', String((reflection * 0.65).toFixed(2)));
  if (appearance.accentColor) {
    root.setProperty('--accent-primary', appearance.accentColor);
  }
}

interface AuthenticatedAppProps {
  firebaseUser: User;
  onSignOut: () => Promise<void>;
  onNavigateAuth: (mode: AuthViewMode, replace?: boolean) => void;
}

export default function AuthenticatedApp({
  firebaseUser,
  onSignOut,
  onNavigateAuth,
}: AuthenticatedAppProps) {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(() => createEmptyWorkspace());
  const [hydrated, setHydrated] = useState(false);
  const [route, setRoute] = useState<AppRoute>('overview');
  const [activeProjectId, setActiveProjectId] = useState('default');
  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [initialResearchPrompt, setInitialResearchPrompt] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);
  const [legalModal, setLegalModal] = useState<LegalDocKind>(null);

  // Legacy/local server session Bearer token kept strictly in React memory (never localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionInfo | null>(null);

  const [appearance, setAppearance] = useState<AppearanceSettings>(() => {
    try {
      const saved = localStorage.getItem(APPEARANCE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AppearanceSettings>;
        const needsGlassMigration = parsed.glassVersion !== 3;
        return {
          ...DEFAULT_APPEARANCE,
          ...parsed,
          glassVersion: 3,
          ...(needsGlassMigration ? {
            backgroundTheme: DEFAULT_APPEARANCE.backgroundTheme,
            autoContextBg: false,
            videoEnabled: false,
            enable3D: false,
            animationsEnabled: false,
            customBgDataUrl: undefined,
            reflectionIntensity: DEFAULT_APPEARANCE.reflectionIntensity,
          } : {}),
          blurPx: needsGlassMigration
            ? DEFAULT_APPEARANCE.blurPx
            : typeof parsed.blurPx === 'number'
              ? Math.min(24, Math.max(12, parsed.blurPx))
              : DEFAULT_APPEARANCE.blurPx,
          opacity: needsGlassMigration
            ? DEFAULT_APPEARANCE.opacity
            : typeof parsed.opacity === 'number'
              ? Math.min(0.85, Math.max(0.1, parsed.opacity))
              : DEFAULT_APPEARANCE.opacity,
          videoSceneIndex:
            typeof parsed.videoSceneIndex === 'number'
              ? Math.min(7, Math.max(0, Math.round(parsed.videoSceneIndex)))
              : DEFAULT_APPEARANCE.videoSceneIndex,
          videoPlaybackRate:
            typeof parsed.videoPlaybackRate === 'number'
              ? Math.min(2.0, Math.max(0.25, parsed.videoPlaybackRate))
              : DEFAULT_APPEARANCE.videoPlaybackRate,
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_APPEARANCE;
  });

  const [playingSceneIndex, setPlayingSceneIndex] = useState<number>(appearance.videoSceneIndex);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // ignore
    }
    return 'system';
  });

  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof window !== 'undefined' ? computeIsDark(theme) : true
  );

  // Apply light/dark/system theme and track OS changes
  useEffect(() => {
    const apply = () => {
      const dark = computeIsDark(theme);
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
    if (theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  const [profileReady, setProfileReady] = useState(false);
  const lastSyncedPrefsRef = useRef<{ themeMode: ThemeMode; backgroundTheme: BackgroundThemeId } | null>(null);

  // Apply glassmorphism/appearance CSS tokens and localStorage (no Firestore write here)
  useEffect(() => {
    applyAppearanceVars(appearance);
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance));
    } catch {
      // ignore quota errors if custom image is large
    }
  }, [appearance]);

  // Initialize Firestore profile & connectivity check ONLY after sign-in, before any pref updates
  useEffect(() => {
    let cancelled = false;
    setProfileReady(false);
    lastSyncedPrefsRef.current = null;
    void testFirestoreConnection();
    const initialPrefs = {
      themeMode: theme,
      backgroundTheme: appearance.backgroundTheme,
    };
    void ensureUserProfileInFirestore(firebaseUser, initialPrefs)
      .then(() => {
        if (cancelled) return;
        lastSyncedPrefsRef.current = initialPrefs;
        setProfileReady(true);
      })
      .catch(() => {
        // Error already reported via handleFirestoreError
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser.uid, firebaseUser.emailVerified]);

  // Persist themeMode/backgroundTheme ONLY after initial profile setup and when values actually change
  useEffect(() => {
    if (!profileReady || !firebaseUser.emailVerified) return;
    const prev = lastSyncedPrefsRef.current;
    if (prev && prev.themeMode === theme && prev.backgroundTheme === appearance.backgroundTheme) {
      return;
    }
    lastSyncedPrefsRef.current = {
      themeMode: theme,
      backgroundTheme: appearance.backgroundTheme,
    };
    void updateUserProfilePrefs(firebaseUser, {
      themeMode: theme,
      backgroundTheme: appearance.backgroundTheme,
    }).catch(() => {});
  }, [theme, appearance.backgroundTheme, firebaseUser, profileReady]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarCollapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [sidebarCollapsed]);

  // Sync browser fullscreen state
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // embedded iframes may block fullscreen API
    }
  }, []);

  // Hydrate persistent local workspace from IndexedDB (authenticated session only)
  useEffect(() => {
    let mounted = true;
    loadWorkspace().then((snap) => {
      if (!mounted) return;
      setWorkspace(snap);
      if (snap.reports.length > 0) setActiveReportId(snap.reports[0].id);
      if (snap.projects.length > 0) setActiveProjectId(snap.projects[0].id);
      setHydrated(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Debounced autosave to IndexedDB
  const saveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void saveWorkspace(workspace);
    }, 600);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [workspace, hydrated]);

  // Fetch genuine server capabilities & Gemini key availability flag ONLY after sign-in
  useEffect(() => {
    fetch('/api/settings/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ServerCapabilities | null) => setCapabilities(data))
      .catch(() => setCapabilities(null));
  }, []);

  // Global keyboard shortcuts (Cmd+K / Ctrl+K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setMobileMenuOpen(false);
        setLegalModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeReport = useMemo(
    () => workspace.reports.find((r) => r.id === activeReportId) ?? workspace.reports[0] ?? null,
    [workspace.reports, activeReportId]
  );

  const handleReportComplete = useCallback(
    (report: ResearchReport) => {
      setWorkspace((prev) => ({
        ...prev,
        reports: [report, ...prev.reports.filter((r) => r.id !== report.id)],
      }));
      setActiveReportId(report.id);
      if (firebaseUser.emailVerified) {
        syncReportToFirestore(firebaseUser, report).catch(() => {});
      }
    },
    [firebaseUser]
  );

  const handleReportUpdate = useCallback(
    (updated: ResearchReport) => {
      setWorkspace((prev) => ({
        ...prev,
        reports: prev.reports.map((r) => (r.id === updated.id ? updated : r)),
      }));
      if (firebaseUser.emailVerified) {
        syncReportToFirestore(firebaseUser, updated).catch(() => {});
      }
    },
    [firebaseUser]
  );

  const handleToggleBookmark = useCallback(
    (source: SourceItem) => {
      setWorkspace((prev) => {
        const exists = prev.bookmarks.some((b) => (b.url && b.url === source.url) || b.id === source.id);
        const nextBookmarks = exists
          ? prev.bookmarks.filter((b) => !(b.id === source.id || (b.url && b.url === source.url)))
          : [{ ...source, bookmarked: true }, ...prev.bookmarks];
        const nextReports = prev.reports.map((r) => ({
          ...r,
          sources: r.sources.map((s) =>
            s.id === source.id || (s.url && s.url === source.url) ? { ...s, bookmarked: !exists } : s
          ),
        }));
        if (!exists && firebaseUser.emailVerified) {
          syncBookmarkToFirestore(firebaseUser, source).catch(() => {});
        }
        return { ...prev, bookmarks: nextBookmarks, reports: nextReports };
      });
    },
    [firebaseUser]
  );

  const handleSaveNote = useCallback(
    (title: string, content: string, reportId?: string) => {
      const now = new Date().toISOString();
      const note: ResearchNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        projectId: activeProjectId,
        reportId,
        title,
        content,
        tags: ['research'],
        createdAt: now,
        updatedAt: now,
      };
      setWorkspace((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
      if (firebaseUser.emailVerified) {
        syncNoteToFirestore(firebaseUser, note).catch(() => {});
      }
    },
    [activeProjectId, firebaseUser]
  );

  const handleLogTokenUsage = useCallback(
    (entry: { model: string; feature: string; totalTokens: number; elapsedMs: number; status: 'ok' | 'error' }) => {
      setWorkspace((prev) => ({
        ...prev,
        tokenUsage: [
          {
            id: `tok_${Date.now()}`,
            timestamp: new Date().toISOString(),
            model: entry.model,
            feature: entry.feature,
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: entry.totalTokens,
            elapsedMs: entry.elapsedMs,
            status: entry.status,
          },
          ...prev.tokenUsage.slice(0, 99),
        ],
      }));
    },
    []
  );

  const handleCreateCollection = (name: string, description: string) => {
    const now = new Date().toISOString();
    const id = `col_${Date.now()}`;
    setWorkspace((prev) => ({
      ...prev,
      collections: [
        { id, name, description, createdAt: now, updatedAt: now, documentCount: 0, chunkCount: 0 },
        ...prev.collections,
      ],
    }));
  };

  const handleDeleteCollection = (id: string) => {
    setWorkspace((prev) => {
      const nextConv = { ...prev.ragConversations };
      delete nextConv[id];
      return {
        ...prev,
        collections: prev.collections.filter((c) => c.id !== id),
        chunks: prev.chunks.filter((ck) => ck.collectionId !== id),
        ragConversations: nextConv,
      };
    });
  };

  const handleAddChunks = (collectionId: string, newChunks: KnowledgeChunk[]) => {
    setWorkspace((prev) => {
      const mergedChunks = [...prev.chunks, ...newChunks];
      const colChunks = mergedChunks.filter((c) => c.collectionId === collectionId);
      const docCount = new Set(colChunks.map((c) => c.documentId)).size;
      return {
        ...prev,
        chunks: mergedChunks,
        collections: prev.collections.map((c) =>
          c.id === collectionId
            ? { ...c, chunkCount: colChunks.length, documentCount: docCount, updatedAt: new Date().toISOString() }
            : c
        ),
      };
    });
  };

  const handleDeleteDocument = (collectionId: string, documentId: string) => {
    setWorkspace((prev) => {
      const remaining = prev.chunks.filter((c) => !(c.collectionId === collectionId && c.documentId === documentId));
      const colChunks = remaining.filter((c) => c.collectionId === collectionId);
      const docCount = new Set(colChunks.map((c) => c.documentId)).size;
      return {
        ...prev,
        chunks: remaining,
        collections: prev.collections.map((c) =>
          c.id === collectionId
            ? { ...c, chunkCount: colChunks.length, documentCount: docCount, updatedAt: new Date().toISOString() }
            : c
        ),
      };
    });
  };

  const handleAppendRagMessage = (collectionId: string, msg: ConversationMessage) => {
    setWorkspace((prev) => ({
      ...prev,
      ragConversations: {
        ...prev.ragConversations,
        [collectionId]: [...(prev.ragConversations[collectionId] ?? []), msg].slice(-40),
      },
    }));
  };

  const handleAddPapersToRag = (collectionId: string, papers: SourceItem[]) => {
    const now = new Date().toISOString();
    const newChunks: KnowledgeChunk[] = [];
    for (const p of papers) {
      const text = `${p.title}\nAuthors: ${(p.authors ?? []).join(', ')}\nVenue: ${p.venue ?? ''} (${p.year ?? 'n.d.'})\n${p.abstract || p.snippet || ''}`;
      const pieces = chunkText(text, { chunkSize: 900, overlap: 120 });
      pieces.forEach((piece, idx) => {
        newChunks.push({
          id: `ck_p_${p.id}_${idx}_${Date.now()}`,
          collectionId,
          documentId: p.id,
          documentTitle: p.title,
          sourceType: 'paper',
          text: piece,
          chunkIndex: idx,
          metadata: { author: p.authors?.[0], year: p.year, url: p.url, doi: p.doi },
          createdAt: now,
        });
      });
    }
    if (newChunks.length) handleAddChunks(collectionId, newChunks);
  };

  const handleAddTextToRag = (collectionId: string, title: string, text: string, sourceType: 'upload' | 'url') => {
    const docId = `doc_mm_${Date.now()}`;
    const now = new Date().toISOString();
    const pieces = chunkText(text, { chunkSize: 850, overlap: 140 }).slice(0, 30);
    handleAddChunks(
      collectionId,
      pieces.map((piece, idx) => ({
        id: `ck_${docId}_${idx}`,
        collectionId,
        documentId: docId,
        documentTitle: title,
        sourceType,
        text: piece,
        chunkIndex: idx,
        metadata: { year: new Date().getFullYear() },
        createdAt: now,
      }))
    );
  };

  const handleExportWorkspaceJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `researchmind-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [workspace]);

  const handleSignOutClick = useCallback(async () => {
    setAuthToken(null);
    setAuthSession(null);
    setActiveReportId(null);
    setMobileMenuOpen(false);
    setPaletteOpen(false);
    setLegalModal(null);
    setRoute('overview');
    await onSignOut();
  }, [onSignOut]);

  const cycleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : prev === 'dark' ? 'system' : 'light'));
  };

  const activeProjectName =
    workspace.projects.find((p) => p.id === activeProjectId)?.name ?? 'General Research';

  const openReportById = (reportId: string) => {
    setActiveReportId(reportId);
    setRoute('research');
  };

  const launchWithPrompt = (prompt: string) => {
    setInitialResearchPrompt(prompt);
    setRoute('research');
  };

  const glassCompat: GlassSettings = { blurPx: appearance.blurPx, opacity: appearance.opacity };

  const sessionLabel = `${firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Researcher'} · Verified`;

  const glassShellFlags = [
    appearance.batterySaver || appearance.performanceMode || appearance.reducedMotionOverride
      ? 'glass-lite'
      : '',
    !appearance.glowBorders ? 'glass-glow-off' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <ErrorBoundary>
      {/* Continuous 8-Scene Cinematic Research Background Video (with 3D/2D fallback) */}
      <ResearchBackground
        appearance={appearance}
        activeRoute={route}
        isDark={isDark}
        onActiveSceneChange={setPlayingSceneIndex}
      />

      <div
        className={`glass-shell glass-stage-3d ${glassShellFlags} app-shell app-shell-desktop relative z-10 flex w-full lg:p-3 lg:gap-3 text-slate-900 dark:text-slate-100`}
      >
        <Sidebar
          activeRoute={route}
          onSelect={setRoute}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          sessionLabel={sessionLabel}
          isSignedIn={Boolean(firebaseUser)}
          onSignOut={handleSignOutClick}
          counts={{
            reports: workspace.reports.length,
            collections: workspace.collections.length,
            notes: workspace.notes.length,
          }}
        />

        <div className="flex-1 min-w-0 flex flex-col lg:h-full lg:overflow-hidden lg:gap-3">
          {/* Floating Translucent 3D Glass Top Bar */}
          <header className="h-14 sticky top-0 lg:static z-30 shrink-0 glass-panel border-b lg:border border-white/30 dark:border-white/15 lg:rounded-[20px] safe-px safe-pt lg:px-5 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="lg:hidden shrink-0">
                <BrandLogo variant="monogram" size={26} />
              </span>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="hidden md:inline text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                  {activeProjectName}
                </span>
                <span className="hidden md:inline text-slate-400/70 dark:text-slate-600">/</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
                  {ROUTE_TITLES[route]}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <PWAInstallButton className="hidden sm:inline-flex" />

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open search palette"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-300/70 dark:border-slate-700/70 glass-subtle text-xs text-slate-600 dark:text-slate-300 hover:opacity-90 whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden md:inline font-mono text-[10px] text-slate-500 ml-1">Ctrl K</kbd>
              </button>

              <button
                type="button"
                onClick={cycleTheme}
                title={`Theme: ${theme} (click to switch)`}
                aria-label={`Switch theme (currently ${theme})`}
                className="p-2 rounded-lg border border-slate-300/70 dark:border-slate-700/70 glass-subtle text-slate-700 dark:text-slate-200 hover:opacity-90"
              >
                {theme === 'light' ? (
                  <Sun className="w-4 h-4" />
                ) : theme === 'dark' ? (
                  <Moon className="w-4 h-4" />
                ) : (
                  <Monitor className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setRoute('account')}
                title="Account Settings"
                aria-label="Account Settings"
                className="p-2 rounded-lg border border-slate-300/70 dark:border-slate-700/70 glass-subtle text-slate-700 dark:text-slate-200 hover:opacity-90"
              >
                <UserIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="hidden sm:inline-flex p-2 rounded-lg border border-slate-300/70 dark:border-slate-700/70 glass-subtle text-slate-700 dark:text-slate-200 hover:opacity-90"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setRoute('research')}
                className="btn-aurora inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-medium transition-opacity whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New Research</span>
                <span className="sm:hidden">New</span>
              </button>
            </div>
          </header>

          {/* Independent scrolling main viewport */}
          <main className="flex-1 min-w-0 workspace-pad safe-pb overflow-x-hidden lg:overflow-y-auto">
            {route === 'overview' && (
              <OverviewDashboard
                reports={workspace.reports}
                collectionsCount={workspace.collections.length}
                chunksCount={workspace.chunks.length}
                bookmarksCount={workspace.bookmarks.length}
                notesCount={workspace.notes.length}
                geminiConfigured={capabilities ? capabilities.geminiConfigured : null}
                onNavigate={setRoute}
                onOpenReport={openReportById}
                onStartResearchWithPrompt={launchWithPrompt}
              />
            )}

            <ErrorBoundary key={route}>
              <Suspense
                fallback={
                  <div className="min-h-[260px] flex items-center justify-center rounded-2xl glass-card p-8 text-sm text-slate-600 dark:text-slate-300">
                    Loading {ROUTE_TITLES[route]}…
                  </div>
                }
              >

            {route === 'research' && (
              <ResearchWorkbench
                activeReport={activeReport}
                allReports={workspace.reports}
                collections={workspace.collections}
                chunks={workspace.chunks}
                settings={workspace.settings}
                projectId={activeProjectId}
                initialPrompt={initialResearchPrompt}
                onConsumeInitialPrompt={() => setInitialResearchPrompt(undefined)}
                onReportComplete={handleReportComplete}
                onReportUpdate={handleReportUpdate}
                onToggleBookmark={handleToggleBookmark}
                onSaveNote={handleSaveNote}
                onLogTokenUsage={handleLogTokenUsage}
              />
            )}

            {route === 'debate' && <DebateArena settings={workspace.settings} />}

            {route === 'graph' && (
              <KnowledgeGraphView reports={workspace.reports} settings={workspace.settings} />
            )}

            {route === 'gaps' && (
              <GapFinder reports={workspace.reports} settings={workspace.settings} />
            )}

            {route === 'slides' && (
              <PresentationStudio reports={workspace.reports} settings={workspace.settings} />
            )}

            {route === 'study' && (
              <StudyAssistant reports={workspace.reports} settings={workspace.settings} />
            )}

            {route === 'playground' && (
              <ModelPlayground settings={workspace.settings} capabilities={capabilities} />
            )}

            {route === 'monitoring' && (
              <ResearchMonitoring
                user={firebaseUser}
                onStartResearchWithPrompt={launchWithPrompt}
              />
            )}

            {route === 'supervisor' && (
              <GuidedResearchTool
                tool="supervisor"
                title="AI Research Supervisor"
                subtitle="Refine research questions, objectives, scope, roadmaps, and milestone guidance."
                placeholder="Describe your research topic, current progress, objectives, or stuck points..."
                buttonLabel="Review & Advise"
                reports={workspace.reports}
                settings={workspace.settings}
                icon={<Sparkles className="w-5 h-5 text-cyan-500" />}
              />
            )}

            {route === 'methodology' && (
              <GuidedResearchTool
                tool="methodology"
                title="Research Methodology Builder"
                subtitle="Design quantitative, qualitative, mixed-methods, experimental, survey, or comparative methodologies."
                placeholder="Describe your research objective, population/dataset, and constraints..."
                buttonLabel="Generate Methodology Plan"
                reports={workspace.reports}
                settings={workspace.settings}
                icon={<ClipboardList className="w-5 h-5 text-cyan-500" />}
              />
            )}

            {route === 'peerreview' && (
              <GuidedResearchTool
                tool="peerreview"
                title="AI Academic Peer Reviewer"
                subtitle="Structured pre-submission feedback on originality, methodology, stats, citations, and ethics."
                disclaimer="AI-generated suggestions only — NOT official academic peer review or journal acceptance evaluation."
                placeholder="Paste your manuscript draft, abstract, methodology, or results..."
                buttonLabel="Generate Review Report"
                reports={workspace.reports}
                settings={workspace.settings}
                icon={<FileCheck2 className="w-5 h-5 text-cyan-500" />}
              />
            )}

            {route === 'slr' && <SystematicReview settings={workspace.settings} />}
            {route === 'stats' && <StatsLab />}
            {route === 'hypothesis' && <HypothesisLab settings={workspace.settings} />}
            {route === 'datasets' && <DatasetDiscovery />}
            {route === 'experiments' && <ExperimentDesigner />}
            {route === 'equations' && <EquationWorkspace />}
            {route === 'trends' && <TrendIntelligence />}
            {route === 'bias' && <BiasDetector reports={workspace.reports} settings={workspace.settings} />}
            {route === 'paper' && <PaperStudio reports={workspace.reports} />}
            {route === 'citations' && <CitationManager />}
            {route === 'originality' && <OriginalityChecker reports={workspace.reports} />}
            {route === 'journals' && <JournalFinder />}
            {route === 'poster' && <PosterGenerator />}
            {route === 'viva' && <VivaSimulator reports={workspace.reports} settings={workspace.settings} />}
            {route === 'calendar' && <ResearchCalendar />}
            {route === 'ethics' && <EthicsCenter />}

            {route === 'diagnostics' && (
              <SystemDiagnostics
                user={firebaseUser}
                reportsCount={workspace.reports.length}
                chunksCount={workspace.chunks.length}
                notesCount={workspace.notes.length}
              />
            )}

            {route === 'appearance' && (
              <AppearancePanel
                appearance={appearance}
                onChange={setAppearance}
                theme={theme}
                onThemeChange={setTheme}
                isFullscreen={isFullscreen}
                onToggleFullscreen={toggleFullscreen}
                currentPlayingSceneIndex={playingSceneIndex}
              />
            )}

            {route === 'account' && (
              <AccountSettings
                user={firebaseUser}
                onExportWorkspaceJson={handleExportWorkspaceJson}
                onOpenAuth={(mode) => onNavigateAuth(mode, false)}
                onNavigate={setRoute}
                onSignOut={handleSignOutClick}
              />
            )}

            {route === 'academic' && (
              <AcademicExplorer
                collections={workspace.collections}
                settings={workspace.settings}
                onToggleBookmark={handleToggleBookmark}
                onAddPapersToRag={handleAddPapersToRag}
              />
            )}

            {route === 'rag' && (
              <RagKnowledgeBase
                collections={workspace.collections}
                chunks={workspace.chunks}
                conversations={workspace.ragConversations}
                settings={workspace.settings}
                onCreateCollection={handleCreateCollection}
                onDeleteCollection={handleDeleteCollection}
                onAddChunks={handleAddChunks}
                onDeleteDocument={handleDeleteDocument}
                onAppendMessage={handleAppendRagMessage}
              />
            )}

            {route === 'multimodal' && (
              <MultimodalAnalyzer
                collections={workspace.collections}
                settings={workspace.settings}
                onAddTextToRag={handleAddTextToRag}
              />
            )}

            {route === 'nlp' && <NlpLab settings={workspace.settings} />}

            {route === 'analytics' && (
              <DataAnalytics reports={workspace.reports} settings={workspace.settings} />
            )}

            {route === 'factcheck' && <FactChecker settings={workspace.settings} />}

            {route === 'voice' && (
              <VoiceAssistant
                reports={workspace.reports}
                onLaunchResearchQuery={launchWithPrompt}
              />
            )}

            {route === 'workspace' && (
              <WorkspaceManager
                workspace={workspace}
                activeProjectId={activeProjectId}
                onSelectProject={setActiveProjectId}
                onCreateProject={(name, description) => {
                  const now = new Date().toISOString();
                  const id = `proj_${Date.now()}`;
                  const project: ResearchProject = { id, name, description, createdAt: now, updatedAt: now };
                  setWorkspace((prev) => ({
                    ...prev,
                    projects: [project, ...prev.projects],
                  }));
                  setActiveProjectId(id);
                  if (firebaseUser.emailVerified) {
                    syncProjectToFirestore(firebaseUser, project).catch(() => {});
                  }
                }}
                onCreateFolder={(name) => {
                  setWorkspace((prev) => ({
                    ...prev,
                    folders: [{ id: `fld_${Date.now()}`, name, createdAt: new Date().toISOString() }, ...prev.folders],
                  }));
                }}
                onOpenReport={openReportById}
                onDeleteReport={(reportId) => {
                  setWorkspace((prev) => ({ ...prev, reports: prev.reports.filter((r) => r.id !== reportId) }));
                  if (activeReportId === reportId) setActiveReportId(null);
                  if (firebaseUser.emailVerified) {
                    deleteReportFromFirestore(firebaseUser, reportId).catch(() => {});
                  }
                }}
                onRemoveBookmark={(id) => {
                  setWorkspace((prev) => ({ ...prev, bookmarks: prev.bookmarks.filter((b) => b.id !== id) }));
                }}
                onAddNote={(note) => {
                  const now = new Date().toISOString();
                  const created: ResearchNote = { ...note, id: `note_${Date.now()}`, createdAt: now, updatedAt: now };
                  setWorkspace((prev) => ({
                    ...prev,
                    notes: [created, ...prev.notes],
                  }));
                  if (firebaseUser.emailVerified) {
                    syncNoteToFirestore(firebaseUser, created).catch(() => {});
                  }
                }}
                onDeleteNote={(id) => {
                  setWorkspace((prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== id) }));
                }}
                onImportWorkspace={(snapshot) => {
                  setWorkspace({ ...createEmptyWorkspace(), ...snapshot });
                }}
                onClearAll={async () => {
                  await clearAllWorkspaceData();
                  setWorkspace(createEmptyWorkspace());
                  setActiveReportId(null);
                  setActiveProjectId('default');
                }}
              />
            )}

            {route === 'evaluation' && <EvaluationSuite reports={workspace.reports} />}

            {route === 'security' && (
              <SecurityPanel
                authToken={authToken}
                authSession={authSession}
                onSessionUpdate={(token, session) => {
                  setAuthToken(token);
                  setAuthSession(session);
                }}
              />
            )}

            {route === 'settings' && (
              <SettingsPanel
                settings={workspace.settings}
                onChange={(next: ModelSettings) => setWorkspace((prev) => ({ ...prev, settings: next }))}
                capabilities={capabilities}
                tokenUsage={workspace.tokenUsage}
                theme={theme}
                onThemeChange={setTheme}
                glass={glassCompat}
                onGlassChange={(next: GlassSettings) =>
                  setAppearance((prev) => ({ ...prev, blurPx: next.blurPx, opacity: next.opacity }))
                }
                onNavigate={setRoute}
              />
            )}

            {route === 'docs' && <DocsView />}
              </Suspense>
            </ErrorBoundary>

            <AppFooter
              className="mt-8"
              onOpenTerms={() => setLegalModal('terms')}
              onOpenPrivacy={() => setLegalModal('privacy')}
            />
          </main>
        </div>

        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          onNavigate={setRoute}
          onOpenReport={openReportById}
          reports={workspace.reports}
          notes={workspace.notes}
        />

        <LegalModal kind={legalModal} onClose={() => setLegalModal(null)} />

        <OfflineIndicator />
        <RateLimitBanner />
      </div>
    </ErrorBoundary>
  );
}
