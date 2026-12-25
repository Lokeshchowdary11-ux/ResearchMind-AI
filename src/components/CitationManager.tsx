import React, { useEffect, useState } from 'react';
import { BookMarked, Download, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import {
  formatCitation,
  parseBibTeX,
  toBibTeX,
  toRIS,
  type CitationEntry,
  type CitationStyle,
} from '../lib/citationFormats';

const CIT_KEY = 'researchmind_citations_v1';
const STYLES: CitationStyle[] = ['APA', 'IEEE', 'MLA', 'Harvard', 'Chicago', 'Vancouver'];

export const CitationManager: React.FC = () => {
  const [entries, setEntries] = useState<CitationEntry[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(CIT_KEY) || '[]') as CitationEntry[];
    } catch {
      return [];
    }
  });
  const [style, setStyle] = useState<CitationStyle>('APA');
  const [doi, setDoi] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [bibImport, setBibImport] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualAuthors, setManualAuthors] = useState('');
  const [manualYear, setManualYear] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(CIT_KEY, JSON.stringify(entries));
    } catch {
      // ignore
    }
  }, [entries]);

  const lookupDoi = async () => {
    if (!doi.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/citations/doi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doi }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'DOI lookup failed.');
      const entry = json.entry as CitationEntry;
      setEntries((p) => (p.some((e) => e.doi && e.doi === entry.doi) ? p : [entry, ...p]));
      setDoi('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lookup failed.');
    } finally {
      setBusy(false);
    }
  };

  const addManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) return;
    setEntries((p) => [
      {
        id: `cit_${Date.now()}`,
        title: manualTitle.trim(),
        authors: manualAuthors.split(',').map((s) => s.trim()).filter(Boolean),
        year: /^\d{4}$/.test(manualYear) ? Number(manualYear) : undefined,
      },
      ...p,
    ]);
    setManualTitle('');
    setManualAuthors('');
    setManualYear('');
  };

  const importBib = () => {
    const parsed = parseBibTeX(bibImport);
    if (!parsed.length) {
      setError('No valid BibTeX entries found.');
      return;
    }
    setError('');
    setEntries((p) => [...parsed, ...p]);
    setBibImport('');
  };

  const exportFile = (format: 'bib' | 'ris') => {
    const text =
      format === 'bib'
        ? entries.map(toBibTeX).join('\n\n')
        : entries.map(toRIS).join('\n\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `references.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <BookMarked className="w-5 h-5 text-cyan-500" />
              Citation Manager &amp; Crossref DOI Lookup
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Verify real references via Crossref REST API, format in APA/IEEE/MLA/Harvard/Chicago/Vancouver, and import/export BibTeX &amp; RIS.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <select value={style} onChange={(e) => setStyle(e.target.value as CitationStyle)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-medium">
              {STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="button" onClick={() => exportFile('bib')} disabled={!entries.length} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 glass-subtle disabled:opacity-50"><Download className="w-3.5 h-3.5" /> BibTeX</button>
            <button type="button" onClick={() => exportFile('ris')} disabled={!entries.length} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 glass-subtle disabled:opacity-50"><Download className="w-3.5 h-3.5" /> RIS</button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 text-xs">
          <input value={doi} onChange={(e) => setDoi(e.target.value)} placeholder="Lookup verified DOI (e.g., 10.1038/s41586-021-03819-2)" className="flex-1 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
          <button type="button" onClick={lookupDoi} disabled={busy} className="btn-aurora inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-medium disabled:opacity-60">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Lookup DOI
          </button>
        </div>
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <form onSubmit={addManual} className="grid sm:grid-cols-4 gap-2 text-xs pt-2 border-t border-slate-200/50 dark:border-slate-800">
          <input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} placeholder="Paper title" className="sm:col-span-2 p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={manualAuthors} onChange={(e) => setManualAuthors(e.target.value)} placeholder="Authors (comma sep)" className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <div className="flex gap-1">
            <input value={manualYear} onChange={(e) => setManualYear(e.target.value)} placeholder="Year" className="w-20 p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
            <button type="submit" className="flex-1 btn-aurora rounded-lg px-2 font-medium inline-flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Add</button>
          </div>
        </form>

        <div className="space-y-2 text-xs pt-2 border-t border-slate-200/50 dark:border-slate-800">
          <textarea rows={2} value={bibImport} onChange={(e) => setBibImport(e.target.value)} placeholder="Paste BibTeX entries to import..." className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono text-[11px]" />
          <button type="button" onClick={importBib} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 glass-subtle font-medium">Import BibTeX</button>
        </div>
      </section>

      <section className="space-y-2.5">
        {entries.length === 0 ? (
          <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-500">No references saved yet. Lookup a real DOI or import BibTeX above.</div>
        ) : entries.map((e, i) => (
          <div key={e.id} className="glass-card rounded-xl p-4 flex items-start justify-between gap-3 text-xs">
            <div className="space-y-1 min-w-0">
              <div className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">{style}</div>
              <p className="text-slate-800 dark:text-slate-200 break-words">{formatCitation(e, style, i + 1)}</p>
            </div>
            <button type="button" onClick={() => setEntries((p) => p.filter((x) => x.id !== e.id))} className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg shrink-0"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
      </section>
    </div>
  );
};
