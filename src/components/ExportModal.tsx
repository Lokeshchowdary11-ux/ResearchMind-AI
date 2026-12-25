import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { exportReport, type ExportFormat, type ExportSections } from '../lib/exports';
import type { CitationStyle, ResearchReport } from '../types';

interface ExportModalProps {
  report: ResearchReport;
  onClose: () => void;
}

const FORMATS: Array<{ id: ExportFormat; label: string; detail: string }> = [
  { id: 'pdf', label: 'PDF', detail: 'Formatted headings + references table' },
  { id: 'docx', label: 'DOCX', detail: 'Editable Microsoft Word document' },
  { id: 'pptx', label: 'PPTX', detail: 'Presentation slide deck' },
  { id: 'md', label: 'Markdown', detail: 'Clean .md with citations' },
  { id: 'txt', label: 'Plain Text', detail: 'Universal .txt dossier' },
  { id: 'json', label: 'JSON', detail: 'Full structured data + metrics' },
  { id: 'csv', label: 'CSV', detail: 'Sources & credibility table' },
];

export const ExportModal: React.FC<ExportModalProps> = ({ report, onClose }) => {
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('APA');
  const [sections, setSections] = useState<ExportSections>({
    summary: true,
    body: true,
    claims: true,
    gapsAndHypotheses: true,
    references: true,
    agentMetrics: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleExport = async () => {
    setBusy(true);
    setError('');
    try {
      await exportReport(report, format, sections, citationStyle);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[3px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl glass-modal p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Export Research Report</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{report.title}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">Format</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFormat(f.id)}
                className={`p-2.5 rounded-lg border text-left transition-colors ${
                  format === f.id
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15 dark:border-indigo-400'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{f.label}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">{f.detail}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">Sections to Include</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['summary', 'Executive Summary'],
                ['body', 'Main Report Body'],
                ['claims', 'Fact Verification'],
                ['gapsAndHypotheses', 'Gaps & Hypotheses'],
                ['references', 'References'],
                ['agentMetrics', 'Agent Execution Metrics'],
              ] as Array<[keyof ExportSections, string]>
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sections[key]}
                  onChange={(e) => setSections((prev) => ({ ...prev, [key]: e.target.checked }))}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Citation Style</label>
          <select
            value={citationStyle}
            onChange={(e) => setCitationStyle(e.target.value as CitationStyle)}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            <option value="APA">APA 7th</option>
            <option value="IEEE">IEEE</option>
            <option value="MLA">MLA 9th</option>
            <option value="Harvard">Harvard</option>
          </select>
        </div>

        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors"
          >
            <Download className="w-4 h-4" />
            {busy ? 'Generating...' : `Download ${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
};
