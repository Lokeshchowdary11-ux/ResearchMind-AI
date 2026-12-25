import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Download,
  ExternalLink,
  FolderPlus,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { WorkspaceSnapshot } from '../lib/storage';
import { exportWorkspaceJson } from '../lib/storage';
import type { ResearchFolder, ResearchNote, ResearchProject, ResearchReport, SourceItem } from '../types';

interface WorkspaceManagerProps {
  workspace: WorkspaceSnapshot;
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string, description: string, folderId?: string) => void;
  onCreateFolder: (name: string) => void;
  onOpenReport: (reportId: string) => void;
  onDeleteReport: (reportId: string) => void;
  onRemoveBookmark: (id: string) => void;
  onAddNote: (note: Omit<ResearchNote, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onDeleteNote: (id: string) => void;
  onImportWorkspace: (snapshot: WorkspaceSnapshot) => void;
  onClearAll: () => void;
}

export const WorkspaceManager: React.FC<WorkspaceManagerProps> = ({
  workspace,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onCreateFolder,
  onOpenReport,
  onDeleteReport,
  onRemoveBookmark,
  onAddNote,
  onDeleteNote,
  onImportWorkspace,
  onClearAll,
}) => {
  const [tab, setTab] = useState<'reports' | 'projects' | 'bookmarks' | 'notes'>('reports');
  const [search, setSearch] = useState('');
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [folderName, setFolderName] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [importMsg, setImportMsg] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.reports.filter(
      (r: ResearchReport) => !q || r.title.toLowerCase().includes(q) || r.query.toLowerCase().includes(q)
    );
  }, [workspace.reports, search]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as WorkspaceSnapshot;
      if (!Array.isArray(parsed.projects)) throw new Error('Invalid backup format.');
      onImportWorkspace(parsed);
      setImportMsg('Workspace imported successfully.');
    } catch {
      setImportMsg('Could not import file. Ensure it is a valid ResearchMind JSON backup.');
    }
    e.target.value = '';
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Projects, History & Notes</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Stored locally in your browser (IndexedDB guest storage). Export JSON backups anytime or delete all stored data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => exportWorkspaceJson(workspace)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" /> Backup JSON
          </button>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
            <Upload className="w-3.5 h-3.5" /> Restore JSON
            <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
          </label>
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear Data
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
                className="px-3 py-2 rounded-lg bg-rose-600 text-white font-medium"
              >
                Confirm Delete All
              </button>
              <button type="button" onClick={() => setConfirmClear(false)} className="px-2 py-2 text-slate-500">Cancel</button>
            </div>
          )}
        </div>
        {importMsg && <div className="w-full text-xs text-indigo-600 dark:text-indigo-400">{importMsg}</div>}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          {(
            [
              ['reports', `Saved Reports (${workspace.reports.length})`],
              ['projects', `Projects & Folders (${workspace.projects.length})`],
              ['bookmarks', `Bookmarks (${workspace.bookmarks.length})`],
              ['notes', `Notes (${workspace.notes.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'reports' && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search history..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
        )}
      </div>

      {tab === 'reports' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          {filteredReports.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No matching reports found.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredReports.map((r) => (
                <div key={r.id} className="py-3 flex items-start justify-between gap-4">
                  <button type="button" onClick={() => onOpenReport(r.id)} className="text-left min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 truncate">{r.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {r.mode.replace('_', ' ')} · {r.sources.filter((s) => !s.isDuplicate).length} sources · {r.language} · {new Date(r.createdAt).toLocaleString()}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteReport(r.id)}
                    aria-label="Delete report"
                    className="p-1.5 text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'projects' && (
        <div className="grid md:grid-cols-2 gap-5">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold">Research Projects</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!projName.trim()) return;
                onCreateProject(projName.trim(), projDesc.trim());
                setProjName('');
                setProjDesc('');
              }}
              className="space-y-2"
            >
              <input value={projName} onChange={(e) => setProjName(e.target.value)} placeholder="Project name..." className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input value={projDesc} onChange={(e) => setProjDesc(e.target.value)} placeholder="Description..." className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <button type="submit" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium">
                <Plus className="w-3.5 h-3.5" /> New Project
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {workspace.projects.map((p: ResearchProject) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProject(p.id)}
                  className={`w-full py-2.5 text-left px-2 rounded-lg ${activeProjectId === p.id ? 'bg-indigo-50/70 dark:bg-indigo-500/15' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}
                >
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {p.name} {activeProjectId === p.id && <span className="text-xs text-indigo-600 ml-1">(Active)</span>}
                  </div>
                  <div className="text-xs text-slate-500">{p.description || 'Research project'}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold">Research Folders</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!folderName.trim()) return;
                onCreateFolder(folderName.trim());
                setFolderName('');
              }}
              className="flex gap-2"
            >
              <input value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="Folder name..." className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <button type="submit" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium">
                <FolderPlus className="w-3.5 h-3.5" /> Add
              </button>
            </form>
            <div className="space-y-1.5 text-xs">
              {workspace.folders.length === 0 ? (
                <p className="text-slate-500">No folders created yet.</p>
              ) : (
                workspace.folders.map((f: ResearchFolder) => (
                  <div key={f.id} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 flex justify-between">
                    <span className="font-medium">{f.name}</span>
                    <span className="text-slate-400">{new Date(f.createdAt).toLocaleDateString()}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {tab === 'bookmarks' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          {workspace.bookmarks.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No bookmarked sources yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {workspace.bookmarks.map((s: SourceItem) => (
                <div key={s.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium flex items-center gap-1.5">
                      <Bookmark className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span className="truncate">{s.title}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">{s.origin} · {s.year ?? 'n.d.'}{s.doi ? ` · DOI: ${s.doi}` : ''}</div>
                    {s.url && (
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 hover:underline mt-1">
                        Open link <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <button type="button" onClick={() => onRemoveBookmark(s.id)} className="p-1.5 text-slate-400 hover:text-rose-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'notes' && (
        <div className="grid md:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!noteTitle.trim() || !noteContent.trim()) return;
              onAddNote({
                projectId: activeProjectId,
                title: noteTitle.trim(),
                content: noteContent.trim(),
                tags: noteTags.split(',').map((t) => t.trim()).filter(Boolean),
              });
              setNoteTitle('');
              setNoteContent('');
              setNoteTags('');
            }}
            className="md:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
          >
            <h2 className="text-sm font-semibold">New Research Note</h2>
            <input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Title..." className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <textarea rows={5} value={noteContent} onChange={(e) => setNoteContent(e.target.value)} placeholder="Write observations, citations, or follow-up hypotheses..." className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input value={noteTags} onChange={(e) => setNoteTags(e.target.value)} placeholder="Tags (comma-separated)" className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <button type="submit" className="w-full py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700">Save Note</button>
          </form>

          <div className="md:col-span-7 space-y-3">
            {workspace.notes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">No personal notes yet.</div>
            ) : (
              workspace.notes.map((n) => (
                <div key={n.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold">{n.title}</h3>
                    <button type="button" onClick={() => onDeleteNote(n.id)} className="text-slate-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap">{n.content}</p>
                  <div className="text-[11px] text-slate-400">
                    {new Date(n.createdAt).toLocaleString()}
                    {n.tags.length > 0 ? ` · ${n.tags.join(', ')}` : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
