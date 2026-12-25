import type {
  ConversationMessage,
  KnowledgeChunk,
  KnowledgeCollection,
  ModelSettings,
  ResearchFolder,
  ResearchNote,
  ResearchProject,
  ResearchReport,
  SourceItem,
  TokenUsageRecord,
} from '../types';

export interface WorkspaceSnapshot {
  version: number;
  projects: ResearchProject[];
  folders: ResearchFolder[];
  reports: ResearchReport[];
  notes: ResearchNote[];
  bookmarks: SourceItem[];
  collections: KnowledgeCollection[];
  chunks: KnowledgeChunk[];
  ragConversations: Record<string, ConversationMessage[]>;
  settings: ModelSettings;
  tokenUsage: TokenUsageRecord[];
}

export const DEFAULT_SETTINGS: ModelSettings = {
  defaultModel: 'gemini-helium',
  thinkingLevel: 'medium',
  defaultLanguage: 'English',
  defaultDepth: 'balanced',
  defaultOutputLength: 'medium',
  maxRetries: 1,
  requestTimeoutMs: 60000,
  agentModels: {},
};

const DB_NAME = 'researchmind_ai_db_v1';
const STORE_NAME = 'workspace';
const SNAPSHOT_KEY = 'main_snapshot';
const LS_FALLBACK_KEY = 'researchmind_ai_backup_v1';

export function createEmptyWorkspace(): WorkspaceSnapshot {
  const now = new Date().toISOString();
  return {
    version: 1,
    projects: [
      {
        id: 'default',
        name: 'General Research',
        description: 'Default workspace project for quick and deep multi-agent investigations.',
        createdAt: now,
        updatedAt: now,
      },
    ],
    folders: [],
    reports: [],
    notes: [],
    bookmarks: [],
    collections: [],
    chunks: [],
    ragConversations: {},
    settings: { ...DEFAULT_SETTINGS },
    tokenUsage: [],
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadWorkspace(): Promise<WorkspaceSnapshot> {
  try {
    const db = await openDb();
    const data = await new Promise<WorkspaceSnapshot | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve(req.result as WorkspaceSnapshot | undefined);
      req.onerror = () => reject(req.error);
    });
    if (data && Array.isArray(data.projects)) {
      return {
        ...createEmptyWorkspace(),
        ...data,
        settings: { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) },
      };
    }
  } catch {
    // Fallback to localStorage if IndexedDB is blocked
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
        return {
          ...createEmptyWorkspace(),
          ...parsed,
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
        };
      }
    } catch {
      // Ignore corrupt backup
    }
  }
  return createEmptyWorkspace();
}

export async function saveWorkspace(snapshot: WorkspaceSnapshot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(snapshot, SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(snapshot));
    } catch {
      // Quota full; silently skip
    }
  }
}

export async function clearAllWorkspaceData(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(LS_FALLBACK_KEY);
  } catch {
    // ignore
  }
}

export function exportWorkspaceJson(snapshot: WorkspaceSnapshot): void {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `researchmind-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
