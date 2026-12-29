export type ThemeMode = 'light' | 'dark' | 'system';

export type AppRoute =
  | 'overview'
  | 'research'
  | 'academic'
  | 'rag'
  | 'multimodal'
  | 'nlp'
  | 'analytics'
  | 'factcheck'
  | 'voice'
  | 'workspace'
  | 'evaluation'
  | 'debate'
  | 'graph'
  | 'gaps'
  | 'slides'
  | 'study'
  | 'playground'
  | 'monitoring'
  | 'diagnostics'
  | 'appearance'
  | 'account'
  | 'security'
  | 'settings'
  | 'docs'
  // Research Intelligence additions
  | 'supervisor'
  | 'slr'
  | 'methodology'
  // Scientific Laboratory
  | 'stats'
  | 'hypothesis'
  | 'datasets'
  | 'experiments'
  | 'equations'
  | 'trends'
  | 'bias'
  // Academic Productivity additions
  | 'paper'
  | 'peerreview'
  | 'citations'
  | 'originality'
  | 'journals'
  | 'poster'
  | 'viva'
  // Project Management & Ethics
  | 'calendar'
  | 'ethics';

export type BackgroundThemeId =
  | 'neural'
  | 'scientific'
  | 'data'
  | 'knowledge'
  | 'cosmic'
  | 'minimal'
  | 'lab_ai'
  | 'lab_molecular'
  | 'lab_supercomputer'
  | 'lab_holographic'
  | 'lab_library'
  | 'lab_space';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high' | 'ultra';

export const THREE_D_THEMES: BackgroundThemeId[] = [
  'lab_ai',
  'lab_molecular',
  'lab_supercomputer',
  'lab_holographic',
  'lab_library',
  'lab_space',
];

export interface CinematicSceneMeta {
  index: number;
  id: string;
  title: string;
  subtitle: string;
  poster: string;
  startSec: number;
  endSec: number;
}

export const CINEMATIC_SCENES: CinematicSceneMeta[] = [
  {
    index: 0,
    id: 'knowledge_universe',
    title: 'Knowledge Universe',
    subtitle: 'Interconnected graphs & holographic research nodes',
    poster: '/backgrounds/scene-1-knowledge.jpg',
    startSec: 0,
    endSec: 11.4,
  },
  {
    index: 1,
    id: 'molecular_intelligence',
    title: 'Molecular Intelligence',
    subtitle: 'Rotating DNA helix & atomic structures',
    poster: '/backgrounds/scene-2-molecular.jpg',
    startSec: 12,
    endSec: 23.4,
  },
  {
    index: 2,
    id: 'cosmic_station',
    title: 'Cosmic Research Station',
    subtitle: 'Deep-space observatory & planetary horizons',
    poster: '/backgrounds/scene-3-cosmic.jpg',
    startSec: 24,
    endSec: 35.4,
  },
  {
    index: 3,
    id: 'quantum_center',
    title: 'Quantum Research Center',
    subtitle: 'Cryogenic processors & optical laboratory lighting',
    poster: '/backgrounds/scene-4-quantum.jpg',
    startSec: 36,
    endSec: 47.4,
  },
  {
    index: 4,
    id: 'neural_universe',
    title: 'Neural Intelligence Universe',
    subtitle: 'Multi-layered synaptic networks & data pulses',
    poster: '/backgrounds/scene-5-neural.jpg',
    startSec: 48,
    endSec: 59.4,
  },
  {
    index: 5,
    id: 'scientific_hub',
    title: 'Scientific Intelligence Hub',
    subtitle: 'Precision laboratory & research command center',
    poster: '/backgrounds/scene-6-hub.jpg',
    startSec: 60,
    endSec: 71.4,
  },
  {
    index: 6,
    id: 'ai_supercomputer',
    title: 'AI Supercomputer Center',
    subtitle: 'High-density compute corridors & fiber interconnects',
    poster: '/backgrounds/scene-7-supercomputer.jpg',
    startSec: 72,
    endSec: 83.4,
  },
  {
    index: 7,
    id: 'digital_library',
    title: 'Digital Research Library',
    subtitle: 'Illuminated archives & scholarly reading galleries',
    poster: '/backgrounds/scene-8-library.jpg',
    startSec: 84,
    endSec: 95.4,
  },
];

export const CINEMATIC_VIDEO_SRC = '/backgrounds/research-cinema-720p.mp4';

export interface AppearanceSettings {
  backgroundTheme: BackgroundThemeId;
  autoContextBg: boolean;
  animationsEnabled: boolean;
  particleDensity: number; // 10..100
  animationSpeed: number; // 0.2..2.0
  brightness: number; // 0.4..1.4
  blurPx: number; // 12..24
  opacity: number; // 0.10..0.85
  glassVersion?: number;
  accentColor: string; // hex
  mouseInteraction: boolean;
  performanceMode: boolean;
  reducedMotionOverride: boolean;
  glowBorders: boolean;
  customBgDataUrl?: string;
  // Cinematic Background Video Controls (stored locally)
  videoEnabled: boolean;
  videoPaused: boolean;
  videoAutoRotate: boolean;
  videoSceneIndex: number; // 0..7
  videoPlaybackRate: number; // 0.25..2.0
  // 3D Research Lab Controls
  enable3D: boolean;
  graphicsQuality: GraphicsQuality;
  reflectionIntensity: number; // 0.1..1.5
  lightingIntensity: number; // 0.3..1.6
  cameraMovement: boolean;
  batterySaver: boolean;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  backgroundTheme: 'minimal',
  autoContextBg: false,
  animationsEnabled: false,
  particleDensity: 55,
  animationSpeed: 0.9,
  brightness: 1,
  blurPx: 16,
  opacity: 0.85,
  glassVersion: 3,
  accentColor: '#06b6d4',
  mouseInteraction: true,
  performanceMode: false,
  reducedMotionOverride: false,
  glowBorders: true,
  videoEnabled: false,
  videoPaused: false,
  videoAutoRotate: true,
  videoSceneIndex: 0,
  videoPlaybackRate: 1.0,
  enable3D: false,
  graphicsQuality: 'auto',
  reflectionIntensity: 0.25,
  lightingIntensity: 1.0,
  cameraMovement: true,
  batterySaver: false,
};

export interface TopicMonitor {
  id: string;
  topic: string;
  providers: Array<'arxiv' | 'openalex' | 'crossref' | 'pubmed' | 'semantic_scholar'>;
  enabled: boolean;
  lastCheckedAt?: string;
  lastResultCount?: number;
  createdAt: string;
}

export interface GlassSettings {
  blurPx: number; // 12..24
  opacity: number; // 0.10..0.85
}

export interface AuthSessionInfo {
  sid: string;
  userId: string;
  email?: string;
  displayName: string;
  role: 'guest' | 'researcher' | 'admin';
  isGuest: boolean;
  mfaVerified: boolean;
  mfaEnabled: boolean;
  issuedAt: number;
  expiresAt: number;
}

export type ResearchMode =
  | 'quick'
  | 'standard'
  | 'deep'
  | 'academic'
  | 'literature_review'
  | 'comparative'
  | 'market'
  | 'technical'
  | 'fact_check'
  | 'custom';

export type AgentId =
  | 'coordinator'
  | 'planning'
  | 'web_research'
  | 'academic_research'
  | 'nlp_analysis'
  | 'data_analysis'
  | 'fact_verification'
  | 'critical_thinking'
  | 'citation'
  | 'report_writer'
  | 'reviewer'
  | 'translation';

export type AgentStatus = 'idle' | 'queued' | 'running' | 'completed' | 'skipped' | 'retrying' | 'failed';

export interface AgentDefinition {
  id: AgentId;
  name: string;
  shortName: string;
  stage: number;
  role: string;
  description: string;
  dependsOn: AgentId[];
}

export interface AgentExecutionState {
  id: AgentId;
  name: string;
  status: AgentStatus;
  startedAt?: number;
  finishedAt?: number;
  elapsedMs: number;
  retries: number;
  taskSummary: string;
  evidenceCount: number;
  error?: string;
  outputPreview?: string;
  tokensUsed?: number;
}

export type SourceOrigin =
  | 'web'
  | 'arxiv'
  | 'openalex'
  | 'crossref'
  | 'pubmed'
  | 'semantic_scholar'
  | 'upload'
  | 'url'
  | 'rag';

export interface SourceItem {
  id: string;
  title: string;
  url?: string;
  doi?: string;
  authors?: string[];
  year?: number;
  venue?: string;
  publishedDate?: string;
  abstract?: string;
  snippet?: string;
  origin: SourceOrigin;
  citationCount?: number;
  credibilityScore?: number; // 0..100 heuristic rubric, explained explicitly
  credibilityBasis?: string[];
  isDuplicate?: boolean;
  bookmarked?: boolean;
  retrievedAt: string;
}

export interface ClaimVerification {
  id: string;
  claim: string;
  status: 'supported' | 'partially_supported' | 'contradicted' | 'unverified';
  confidence: number; // 0..1
  basis: string;
  supportingSourceIds: string[];
  contradictingSourceIds: string[];
  recommendation?: string;
}

export interface AgentLogEntry {
  timestamp: number;
  agentId: AgentId;
  level: 'info' | 'warning' | 'error';
  message: string;
}

export interface ResearchConfig {
  mode: ResearchMode;
  depth: 'concise' | 'balanced' | 'comprehensive';
  preferredSources: Array<'web' | 'arxiv' | 'openalex' | 'crossref' | 'pubmed' | 'semantic_scholar'>;
  dateFrom?: string;
  dateTo?: string;
  language: string;
  maxSources: number;
  outputLength: 'short' | 'medium' | 'long';
  customInstructions?: string;
  includeRagCollectionId?: string;
  model?: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  maxRetries?: number;
  agentModels?: Partial<Record<AgentId, string>>;
}

export interface ResearchReport {
  id: string;
  projectId: string;
  folderId?: string;
  query: string;
  title: string;
  mode: ResearchMode;
  language: string;
  createdAt: string;
  updatedAt: string;
  markdown: string;
  translatedMarkdown?: string;
  executiveSummary: string;
  plan?: {
    subQuestions: string[];
    searchQueries: string[];
    methodology: string;
    estimatedStages: number;
  };
  sources: SourceItem[];
  claims: ClaimVerification[];
  critiques: string[];
  researchGaps: string[];
  hypotheses: string[];
  nlpHighlights?: {
    topKeywords: Array<{ term: string; score: number }>;
    sentiment: string;
    entities: Array<{ text: string; type: string }>;
    languageDetected: string;
  };
  dataMetrics?: {
    sourceDistribution: Array<{ name: string; count: number }>;
    yearTimeline: Array<{ year: string; count: number }>;
    avgCitationCount: number;
    evidenceCoveragePct: number;
    verifiedCitationPct: number;
  };
  reviewNotes?: {
    overallAssessment: string;
    strengths: string[];
    weaknesses: string[];
    unsupportedFlags: string[];
  };
  agents: AgentExecutionState[];
  agentLogs: AgentLogEntry[];
  totalElapsedMs: number;
  totalTokens: number;
  modelUsed: string;
  config: ResearchConfig;
  notes?: string;
}

export interface ResearchFolder {
  id: string;
  name: string;
  createdAt: string;
}

export interface ResearchProject {
  id: string;
  name: string;
  description: string;
  folderId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchNote {
  id: string;
  projectId?: string;
  reportId?: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeChunk {
  id: string;
  collectionId: string;
  documentId: string;
  documentTitle: string;
  sourceType: 'upload' | 'note' | 'paper' | 'url' | 'report';
  text: string;
  chunkIndex: number;
  metadata: {
    author?: string;
    year?: number;
    url?: string;
    doi?: string;
    mimeType?: string;
  };
  embedding?: number[];
  embeddingSource?: 'gemini-embedding-2' | 'none';
  createdAt: string;
}

export interface KnowledgeCollection {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  documentCount: number;
  chunkCount: number;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  citations?: Array<{ chunkId: string; title: string; score: number }>;
  contextScope?: string;
}

export interface ModelSettings {
  defaultModel: string;
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  defaultLanguage: string;
  defaultDepth: 'concise' | 'balanced' | 'comprehensive';
  defaultOutputLength: 'short' | 'medium' | 'long';
  maxRetries: number;
  requestTimeoutMs: number;
  agentModels: Partial<Record<AgentId, string>>;
}

export interface TokenUsageRecord {
  id: string;
  timestamp: string;
  model: string;
  feature: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  elapsedMs: number;
  status: 'ok' | 'error';
}

export type CitationStyle = 'APA' | 'IEEE' | 'MLA' | 'Harvard';

export interface ResearchTemplate {
  id: string;
  name: string;
  mode: ResearchMode;
  description: string;
  promptTemplate: string;
  recommendedSources: Array<'web' | 'arxiv' | 'openalex' | 'crossref' | 'pubmed' | 'semantic_scholar'>;
  depth: 'concise' | 'balanced' | 'comprehensive';
}

export interface EvaluationMetrics {
  strategy: 'tfidf' | 'semantic' | 'hybrid';
  precision: number;
  recall: number;
  f1: number;
  precisionAtK: number;
  recallAtK: number;
  mrr: number;
  avgLatencyMs: number;
  citationCoverage: number;
  evidenceSupportRate: number;
  queryCount: number;
}

export interface EvaluationQueryDetail {
  queryId: string;
  query: string;
  relevantIds: string[];
  retrievedIds: string[];
  precisionAtK: number;
  recallAtK: number;
  reciprocalRank: number;
  latencyMs: number;
}

export interface ServerCapabilities {
  geminiConfigured: boolean;
  defaultModel: string;
  supportedModels: Array<{
    id: string;
    label: string;
    tier: 'standard' | 'paid' | 'specialized';
    purpose: string;
    supportedThinkingLevels: string[];
  }>;
  academicProviders: Array<{
    id: string;
    name: string;
    requiresKey: boolean;
    rateLimitNote: string;
    baseUrl: string;
  }>;
  maxUploadBytes: number;
  supportedUploadFormats: string[];
  serverTime: string;
}

export const AGENT_DEFINITIONS: AgentDefinition[] = [
  { id: 'coordinator', name: 'Coordinator Agent', shortName: 'Coordinator', stage: 0, role: 'Orchestration', description: 'Initializes shared state, enforces budget/retry policies, and delegates tasks.', dependsOn: [] },
  { id: 'planning', name: 'Planning Agent', shortName: 'Planning', stage: 1, role: 'Query Decomposition', description: 'Decomposes research question into sub-questions, search queries, and strategy.', dependsOn: ['coordinator'] },
  { id: 'web_research', name: 'Web Research Agent', shortName: 'Web Research', stage: 2, role: 'Live Web Grounding', description: 'Executes grounded Google Search queries and extracts real URL citations.', dependsOn: ['planning'] },
  { id: 'academic_research', name: 'Academic Research Agent', shortName: 'Academic', stage: 2, role: 'Scholarly Retrieval', description: 'Queries arXiv, OpenAlex, Crossref, PubMed, and Semantic Scholar APIs.', dependsOn: ['planning'] },
  { id: 'nlp_analysis', name: 'NLP Analysis Agent', shortName: 'NLP Analysis', stage: 3, role: 'Linguistic Analysis', description: 'Runs deterministic TF-IDF, NER, sentiment, keyword, and language analysis.', dependsOn: ['web_research', 'academic_research'] },
  { id: 'data_analysis', name: 'Data Analysis Agent', shortName: 'Data Analysis', stage: 3, role: 'Quantitative Synthesis', description: 'Computes source distributions, timelines, citation metrics, and coverage.', dependsOn: ['web_research', 'academic_research'] },
  { id: 'fact_verification', name: 'Fact Verification Agent', shortName: 'Fact Check', stage: 4, role: 'Claim Grounding', description: 'Extracts claims, matches supporting/contradicting evidence, flags unverified text.', dependsOn: ['nlp_analysis', 'data_analysis'] },
  { id: 'critical_thinking', name: 'Critical Thinking Agent', shortName: 'Critical Think', stage: 4, role: 'Gap & Bias Analysis', description: 'Evaluates methodological limits, research gaps, counterarguments, and hypotheses.', dependsOn: ['nlp_analysis', 'data_analysis'] },
  { id: 'citation', name: 'Citation Agent', shortName: 'Citations', stage: 4, role: 'Reference Hygiene', description: 'Deduplicates sources, checks DOI/URL validity, computes credibility rubric.', dependsOn: ['web_research', 'academic_research'] },
  { id: 'report_writer', name: 'Report Writer Agent', shortName: 'Report Writer', stage: 5, role: 'Grounded Synthesis', description: 'Compiles structured Markdown report with inline [n] citations and tables.', dependsOn: ['fact_verification', 'critical_thinking', 'citation'] },
  { id: 'reviewer', name: 'Reviewer Agent', shortName: 'Reviewer', stage: 6, role: 'Quality Audit', description: 'Audits evidence support, citation grounding, readability, and missing caveats.', dependsOn: ['report_writer'] },
  { id: 'translation', name: 'Translation Agent', shortName: 'Translation', stage: 7, role: 'Localization', description: 'Translates final report to target language (e.g., Telugu, Hindi, Spanish).', dependsOn: ['reviewer'] },
];

export const RESEARCH_MODES: Array<{
  id: ResearchMode;
  label: string;
  description: string;
  defaultDepth: 'concise' | 'balanced' | 'comprehensive';
  defaultMaxSources: number;
  defaultSources: Array<'web' | 'arxiv' | 'openalex' | 'crossref' | 'pubmed' | 'semantic_scholar'>;
}> = [
  { id: 'quick', label: 'Quick Research', description: 'Fast executive brief with focused retrieval.', defaultDepth: 'concise', defaultMaxSources: 8, defaultSources: ['web', 'openalex'] },
  { id: 'standard', label: 'Standard Research', description: 'Balanced web and scholarly synthesis.', defaultDepth: 'balanced', defaultMaxSources: 14, defaultSources: ['web', 'arxiv', 'openalex'] },
  { id: 'deep', label: 'Deep Research', description: 'Multi-source deep dive with full verification.', defaultDepth: 'comprehensive', defaultMaxSources: 24, defaultSources: ['web', 'arxiv', 'openalex', 'crossref', 'semantic_scholar'] },
  { id: 'academic', label: 'Academic Research', description: 'Scholarly focus prioritizing peer-reviewed papers.', defaultDepth: 'comprehensive', defaultMaxSources: 20, defaultSources: ['arxiv', 'openalex', 'crossref', 'pubmed', 'semantic_scholar'] },
  { id: 'literature_review', label: 'Scientific Literature Review', description: 'Structured review with methodologies, gaps, and hypotheses.', defaultDepth: 'comprehensive', defaultMaxSources: 24, defaultSources: ['arxiv', 'openalex', 'pubmed', 'crossref', 'semantic_scholar'] },
  { id: 'comparative', label: 'Comparative Research', description: 'Side-by-side matrix of approaches, models, or systems.', defaultDepth: 'balanced', defaultMaxSources: 16, defaultSources: ['web', 'arxiv', 'openalex'] },
  { id: 'market', label: 'Market Research', description: 'Industry trends, competitive landscape, and adoption.', defaultDepth: 'balanced', defaultMaxSources: 16, defaultSources: ['web', 'crossref', 'openalex'] },
  { id: 'technical', label: 'Technical Research', description: 'Architecture, benchmarks, implementation trade-offs.', defaultDepth: 'comprehensive', defaultMaxSources: 18, defaultSources: ['web', 'arxiv', 'semantic_scholar'] },
  { id: 'fact_check', label: 'Fact-Checking', description: 'Claim-by-claim evidence testing and contradiction audit.', defaultDepth: 'balanced', defaultMaxSources: 16, defaultSources: ['web', 'pubmed', 'crossref', 'openalex'] },
  { id: 'custom', label: 'Custom Research', description: 'Full control over sources, depth, and instructions.', defaultDepth: 'balanced', defaultMaxSources: 16, defaultSources: ['web', 'arxiv', 'openalex'] },
];
