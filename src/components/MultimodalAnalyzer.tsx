import React, { useState } from 'react';
import { Database, FileUp, Globe, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { KnowledgeCollection, ModelSettings } from '../types';

interface MultimodalAnalyzerProps {
  collections: KnowledgeCollection[];
  settings: ModelSettings;
  onAddTextToRag: (collectionId: string, title: string, text: string, sourceType: 'upload' | 'url') => void;
}

interface AnalysisOutput {
  title: string;
  extractionMethod: string;
  extractedText: string;
  analysis?: string;
  tablePreview?: { headers: string[]; rows: Array<Record<string, unknown>>; rowCount: number };
  note?: string;
  sourceType: 'upload' | 'url';
}

export const MultimodalAnalyzer: React.FC<MultimodalAnalyzerProps> = ({
  collections,
  settings,
  onAddTextToRag,
}) => {
  const [prompt, setPrompt] = useState('Extract key findings, quantitative metrics, entities, dates, and methodological caveats.');
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AnalysisOutput | null>(null);
  const [targetCollectionId, setTargetCollectionId] = useState(collections[0]?.id ?? '');
  const [savedNotice, setSavedNotice] = useState('');

  const handleFile = async (file: File) => {
    setBusy(true);
    setError('');
    setResult(null);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('prompt', prompt);
    fd.append('model', settings.defaultModel);

    try {
      const res = await fetch('/api/analyze-file', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Upload failed (HTTP ${res.status}).`);
      setResult({
        title: json.filename,
        extractionMethod: json.extractionMethod,
        extractedText: json.extractedText || '',
        analysis: json.analysis || '',
        tablePreview: json.tablePreview,
        note: json.note,
        sourceType: 'upload',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze file.');
    } finally {
      setBusy(false);
    }
  };

  const handleUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const res = await fetch('/api/fetch-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: urlInput.trim(),
          analyze: true,
          question: prompt,
          model: settings.defaultModel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'URL fetch failed.');
      setResult({
        title: json.title || json.url,
        extractionMethod: `Safe Public URL Fetcher (${json.contentType})`,
        extractedText: json.text || '',
        analysis: json.analysis || '',
        note: json.truncated ? 'Content truncated for safe processing.' : undefined,
        sourceType: 'url',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'URL analysis error.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Multimodal Intelligence Analyzer</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Supports PDF, DOCX, TXT, MD, CSV, XLSX/XLS, PNG/JPG/WEBP screenshots, MP3/WAV/M4A/WEBM audio, SRT/VTT video transcripts, and public website URLs (max 15 MB).
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Analysis Objective</label>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-6 flex flex-col items-center justify-center text-center gap-2 cursor-pointer hover:border-indigo-500 transition-colors"
          >
            <FileUp className="w-6 h-6 text-indigo-500" />
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">Drop a file or click to upload</div>
            <div className="text-xs text-slate-500">PDF · DOCX · TXT · CSV · XLSX · Image · Audio · Transcript</div>
            <input
              type="file"
              className="hidden"
              accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.xls,.json,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.webm,.ogg,.srt,.vtt"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
          </label>

          <form onSubmit={handleUrl} className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                <Globe className="w-4 h-4 text-indigo-500" /> Analyze Public Website URL
              </div>
              <p className="text-xs text-slate-500">
                Fetches public HTTP/HTTPS pages only with private/loopback IP blocking and prompt-injection filtering.
              </p>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://arxiv.org/abs/2005.11401"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !urlInput.trim()}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium disabled:opacity-50"
            >
              Fetch & Analyze URL
            </button>
          </form>
        </div>

        {busy && (
          <div className="flex items-center gap-2 text-sm text-indigo-600 dark:text-indigo-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Extracting content and running multimodal analysis...
          </div>
        )}
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </section>

      {result && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{result.title}</h2>
              <div className="text-xs text-slate-500">{result.extractionMethod}</div>
            </div>
            {collections.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={targetCollectionId || collections[0]?.id}
                  onChange={(e) => setTargetCollectionId(e.target.value)}
                  className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const colId = targetCollectionId || collections[0]?.id;
                    if (colId) {
                      onAddTextToRag(colId, result.title, result.extractedText || result.analysis || '', result.sourceType);
                      setSavedNotice('Added to RAG');
                      setTimeout(() => setSavedNotice(''), 2500);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  <Database className="w-3.5 h-3.5" /> Add to RAG
                </button>
                {savedNotice && <span className="text-xs text-emerald-600">{savedNotice}</span>}
              </div>
            )}
          </div>

          {result.note && <div className="text-xs text-amber-700 dark:text-amber-400">{result.note}</div>}

          {result.analysis && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">AI Multimodal Analysis</h3>
              <article className="report-prose text-sm text-slate-800 dark:text-slate-200">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.analysis}</ReactMarkdown>
              </article>
            </div>
          )}

          {result.tablePreview && result.tablePreview.rows.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Spreadsheet Preview ({result.tablePreview.rowCount} rows total)
              </h3>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-64">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70">
                    <tr>
                      {result.tablePreview.headers.slice(0, 10).map((h) => (
                        <th key={h} className="px-3 py-2 text-left font-semibold border-b border-slate-200 dark:border-slate-700">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.tablePreview.rows.slice(0, 20).map((row, idx) => (
                      <tr key={idx} className="border-b border-slate-100 dark:border-slate-800/60">
                        {result.tablePreview!.headers.slice(0, 10).map((h) => (
                          <td key={h} className="px-3 py-1.5 font-mono tabular-nums truncate max-w-[160px]">{String(row[h] ?? '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Extracted Text</h3>
            <pre className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs whitespace-pre-wrap max-h-64 overflow-y-auto font-mono text-slate-700 dark:text-slate-300">
              {result.extractedText.slice(0, 10000)}
            </pre>
          </div>
        </section>
      )}
    </div>
  );
};
