import React, { useMemo, useState } from 'react';
import { Database, Loader2, Plus, Search, Send, Trash2, Upload } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { chunkText, retrieveChunks, type RetrievalHit } from '../lib/rag';
import type { ConversationMessage, KnowledgeChunk, KnowledgeCollection, ModelSettings } from '../types';

interface RagKnowledgeBaseProps {
  collections: KnowledgeCollection[];
  chunks: KnowledgeChunk[];
  conversations: Record<string, ConversationMessage[]>;
  settings: ModelSettings;
  onCreateCollection: (name: string, description: string) => void;
  onDeleteCollection: (id: string) => void;
  onAddChunks: (collectionId: string, newChunks: KnowledgeChunk[]) => void;
  onDeleteDocument: (collectionId: string, documentId: string) => void;
  onAppendMessage: (collectionId: string, msg: ConversationMessage) => void;
}

export const RagKnowledgeBase: React.FC<RagKnowledgeBaseProps> = ({
  collections,
  chunks,
  conversations,
  settings,
  onCreateCollection,
  onDeleteCollection,
  onAddChunks,
  onDeleteDocument,
  onAppendMessage,
}) => {
  const [selectedId, setSelectedId] = useState<string>(collections[0]?.id ?? '');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [docTitle, setDocTitle] = useState('');
  const [docText, setDocText] = useState('');
  const [docSourceType, setDocSourceType] = useState<KnowledgeChunk['sourceType']>('note');
  const [embeddingBusy, setEmbeddingBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const [strategy, setStrategy] = useState<'hybrid' | 'keyword' | 'semantic'>('hybrid');
  const [useExpansion, setUseExpansion] = useState(true);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hits, setHits] = useState<RetrievalHit[]>([]);
  const [lastLatency, setLastLatency] = useState<number | null>(null);
  const [expandedTerms, setExpandedTerms] = useState<string[]>([]);

  const [question, setQuestion] = useState('');
  const [answering, setAnswering] = useState(false);
  const [error, setError] = useState('');

  const activeCollection = collections.find((c) => c.id === selectedId) ?? collections[0] ?? null;
  const activeChunks = useMemo(
    () => (activeCollection ? chunks.filter((c) => c.collectionId === activeCollection.id) : []),
    [chunks, activeCollection]
  );

  const uniqueDocs = useMemo(() => {
    const map = new Map<string, { id: string; title: string; type: string; count: number; embedded: boolean }>();
    for (const c of activeChunks) {
      const prev = map.get(c.documentId);
      map.set(c.documentId, {
        id: c.documentId,
        title: c.documentTitle,
        type: c.sourceType,
        count: (prev?.count ?? 0) + 1,
        embedded: Boolean(prev?.embedded || c.embedding?.length),
      });
    }
    return Array.from(map.values());
  }, [activeChunks]);

  const activeHistory = activeCollection ? conversations[activeCollection.id] ?? [] : [];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreateCollection(newName.trim(), newDesc.trim() || 'Personal RAG knowledge collection');
    setNewName('');
    setNewDesc('');
  };

  const ingestDocument = async (title: string, rawText: string, sourceType: KnowledgeChunk['sourceType']) => {
    if (!activeCollection || !rawText.trim()) return;
    setEmbeddingBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const pieces = chunkText(rawText, { chunkSize: 850, overlap: 140 }).slice(0, 32);
      const docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let embeddings: number[][] = [];
      let embSource: 'gemini-embedding-2' | 'none' = 'none';

      try {
        const embRes = await fetch('/api/rag/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts: pieces }),
        });
        if (embRes.ok) {
          const embJson = await embRes.json();
          embeddings = embJson.embeddings ?? [];
          embSource = 'gemini-embedding-2';
        }
      } catch {
        // Fallback to deterministic cosine/BM25 retrieval without remote vectors
      }

      const newChunks: KnowledgeChunk[] = pieces.map((text, idx) => ({
        id: `ck_${docId}_${idx}`,
        collectionId: activeCollection.id,
        documentId: docId,
        documentTitle: title || 'Untitled Document',
        sourceType,
        text,
        chunkIndex: idx,
        metadata: { year: new Date().getFullYear() },
        embedding: embeddings[idx]?.length ? embeddings[idx] : undefined,
        embeddingSource: embeddings[idx]?.length ? embSource : 'none',
        createdAt: new Date().toISOString(),
      }));

      onAddChunks(activeCollection.id, newChunks);
      setDocTitle('');
      setDocText('');
      setStatusMsg(
        embSource === 'gemini-embedding-2'
          ? `Indexed ${newChunks.length} chunk(s) with gemini-embedding-2 vectors.`
          : `Indexed ${newChunks.length} chunk(s) for local hybrid BM25 + lexical cosine retrieval (add GEMINI_API_KEY for dense embeddings).`
      );
    } finally {
      setEmbeddingBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeCollection) return;
    if (file.type.startsWith('text/') || /\.(txt|md|csv|json|srt|vtt)$/i.test(file.name)) {
      const content = await file.text();
      await ingestDocument(file.name, content, 'upload');
    } else {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('prompt', 'Extract the complete structured content for RAG indexing.');
      setEmbeddingBusy(true);
      try {
        const res = await fetch('/api/analyze-file', { method: 'POST', body: fd });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Extraction failed.');
        await ingestDocument(file.name, json.extractedText || json.analysis || '', 'upload');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'File upload failed.');
        setEmbeddingBusy(false);
      }
    }
    e.target.value = '';
  };

  const handleSearch = async () => {
    if (!activeCollection || !searchQuery.trim()) return;
    let queryEmbedding: number[] | undefined;
    if (strategy !== 'keyword' && activeChunks.some((c) => c.embedding?.length)) {
      try {
        const res = await fetch('/api/rag/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts: [searchQuery.trim()] }),
        });
        if (res.ok) {
          const j = await res.json();
          queryEmbedding = j.embeddings?.[0];
        }
      } catch {
        // fallback to lexical cosine
      }
    }
    const result = retrieveChunks({
      query: searchQuery.trim(),
      chunks: activeChunks,
      queryEmbedding,
      strategy,
      useQueryExpansion: useExpansion,
      sourceTypeFilter: sourceFilter,
      topK: 8,
    });
    setHits(result.hits);
    setExpandedTerms(result.expandedTerms);
    setLastLatency(result.latencyMs);
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCollection || !question.trim() || activeChunks.length === 0) return;
    const q = question.trim();
    setQuestion('');
    setAnswering(true);
    setError('');

    let queryEmbedding: number[] | undefined;
    if (activeChunks.some((c) => c.embedding?.length)) {
      try {
        const res = await fetch('/api/rag/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts: [q] }),
        });
        if (res.ok) queryEmbedding = (await res.json()).embeddings?.[0];
      } catch {
        // ignore
      }
    }

    const retrieved = retrieveChunks({
      query: q,
      chunks: activeChunks,
      queryEmbedding,
      strategy,
      useQueryExpansion: useExpansion,
      sourceTypeFilter: sourceFilter,
      topK: 6,
    });
    setHits(retrieved.hits);
    setExpandedTerms(retrieved.expandedTerms);
    setLastLatency(retrieved.latencyMs);

    const userMsg: ConversationMessage = {
      id: `m_u_${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: new Date().toISOString(),
    };
    onAppendMessage(activeCollection.id, userMsg);

    try {
      const res = await fetch('/api/rag/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          model: settings.defaultModel,
          chunks: retrieved.hits.map((h) => ({
            chunkId: h.chunk.id,
            title: h.chunk.documentTitle,
            text: h.chunk.text,
            score: h.score,
          })),
          history: activeHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'RAG answer failed.');

      onAppendMessage(activeCollection.id, {
        id: `m_a_${Date.now()}`,
        role: 'assistant',
        content: json.answer,
        timestamp: new Date().toISOString(),
        citations: retrieved.hits.map((h) => ({
          chunkId: h.chunk.id,
          title: h.chunk.documentTitle,
          score: h.score,
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Q&A request failed.');
    } finally {
      setAnswering(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto grid lg:grid-cols-12 gap-5 items-start">
      {/* Collections sidebar */}
      <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-indigo-600" />
          <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">Knowledge Collections</h1>
        </div>

        <form onSubmit={handleCreate} className="space-y-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New collection name..."
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Short description (optional)"
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Plus className="w-3.5 h-3.5" /> Create Collection
          </button>
        </form>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {collections.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Create your first knowledge collection to upload documents and run hybrid RAG Q&A.</p>
          ) : (
            collections.map((c) => {
              const active = activeCollection?.id === c.id;
              return (
                <div
                  key={c.id}
                  className={`py-2.5 px-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer ${
                    active ? 'bg-indigo-50/80 dark:bg-indigo-500/15' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                  onClick={() => setSelectedId(c.id)}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{c.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {c.documentCount} docs · {c.chunkCount} chunks
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete collection"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCollection(c.id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Collection Workspace */}
      <div className="lg:col-span-8 space-y-5">
        {!activeCollection ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
            Select or create a collection on the left to ingest documents and query with citation-grounded Hybrid RAG.
          </div>
        ) : (
          <>
            {/* Ingest panel */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{activeCollection.name}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{activeCollection.description}</p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Upload className="w-3.5 h-3.5" /> Upload File
                  <input type="file" onChange={handleFileUpload} className="hidden" accept=".txt,.md,.pdf,.docx,.csv,.xlsx,.json" />
                </label>
              </div>

              <div className="grid sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Document / note title..."
                  className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <select
                  value={docSourceType}
                  onChange={(e) => setDocSourceType(e.target.value as KnowledgeChunk['sourceType'])}
                  className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="note">Note</option>
                  <option value="paper">Paper</option>
                  <option value="url">Web Excerpt</option>
                  <option value="report">Report</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={docText}
                onChange={(e) => setDocText(e.target.value)}
                placeholder="Paste research text to chunk, index, and optionally embed with gemini-embedding-2..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 resize-y"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400">{statusMsg}</span>
                <button
                  type="button"
                  disabled={embeddingBusy || !docText.trim()}
                  onClick={() => ingestDocument(docTitle, docText, docSourceType)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium disabled:opacity-50"
                >
                  {embeddingBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Chunk & Index
                </button>
              </div>

              {uniqueDocs.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                  {uniqueDocs.map((d) => (
                    <div key={d.id} className="inline-flex items-center gap-2 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300">
                      <span className="truncate max-w-[180px]">{d.title}</span>
                      <span className="font-mono text-slate-400">{d.count}ck{d.embedded ? ' · vec' : ''}</span>
                      <button type="button" onClick={() => onDeleteDocument(activeCollection.id, d.id)} className="text-slate-400 hover:text-rose-500">×</button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Hybrid retrieval controls */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select value={strategy} onChange={(e) => setStrategy(e.target.value as typeof strategy)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                  <option value="hybrid">Hybrid (BM25 + Vector RRF)</option>
                  <option value="keyword">Keyword (BM25)</option>
                  <option value="semantic">Semantic (Cosine Vector)</option>
                </select>
                <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                  <option value="all">All source types</option>
                  <option value="paper">Papers</option>
                  <option value="upload">Uploads</option>
                  <option value="note">Notes</option>
                  <option value="url">Web</option>
                </select>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-400">
                  <input type="checkbox" checked={useExpansion} onChange={(e) => setUseExpansion(e.target.checked)} className="rounded" />
                  Query expansion
                </label>
                {lastLatency !== null && (
                  <span className="ml-auto font-mono tabular-nums text-[11px] text-slate-500">
                    {lastLatency}ms
                  </span>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  placeholder="Test retrieval ranking across chunks..."
                  className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={handleSearch}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Search className="w-3.5 h-3.5" /> Retrieve
                </button>
              </div>

              {expandedTerms.length > 0 && (
                <div className="text-[11px] text-slate-500">Expanded terms: {expandedTerms.join(', ')}</div>
              )}

              {hits.length > 0 && (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {hits.map((h, i) => (
                    <div key={h.chunk.id} className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">[C{i + 1}] {h.chunk.documentTitle}</span>
                        <span className="font-mono tabular-nums text-[11px] text-indigo-600 dark:text-indigo-400 shrink-0">
                          score {h.score} (kw {h.keywordScore} · sem {h.semanticScore})
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 line-clamp-2">{h.chunk.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Citation-grounded Q&A with memory */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Multi-Document Q&A (Citation-Grounded)
              </h3>
              <div className="space-y-3 max-h-72 overflow-y-auto">
                {activeHistory.length === 0 ? (
                  <p className="text-xs text-slate-500">Ask a question grounded strictly in the indexed documents above. Follow-up turns preserve conversation memory.</p>
                ) : (
                  activeHistory.map((m) => (
                    <div key={m.id} className={`p-3 rounded-lg text-xs ${m.role === 'user' ? 'bg-slate-100 dark:bg-slate-800 ml-8' : 'border border-slate-200 dark:border-slate-800 mr-4'}`}>
                      <div className="font-semibold mb-1 text-slate-500">{m.role === 'user' ? 'You' : 'RAG Assistant'}</div>
                      <article className="report-prose text-[13px] text-slate-800 dark:text-slate-200">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                      </article>
                    </div>
                  ))
                )}
              </div>
              {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
              <form onSubmit={handleAsk} className="flex gap-2">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask a follow-up question across your collection..."
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={answering || activeChunks.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {answering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Ask
                </button>
              </form>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
