import React, { useEffect, useState } from 'react';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import { Download, FileEdit } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BRANDING } from '../config/branding';
import type { ResearchReport } from '../types';

const SECTIONS = [
  'Abstract',
  'Keywords',
  'Introduction',
  'Related Work',
  'Methodology',
  'Experimental Setup',
  'Results',
  'Discussion',
  'Limitations',
  'Conclusion',
  'Future Work',
  'AI-Use Disclosure',
  'References',
] as const;

const PAPER_KEY = 'researchmind_paper_draft_v1';

export const PaperStudio: React.FC<{ reports: ResearchReport[] }> = ({ reports }) => {
  const [title, setTitle] = useState('Untitled Academic Manuscript');
  const [authors, setAuthors] = useState('Author Name, Institution');
  const [activeSec, setActiveSec] = useState<(typeof SECTIONS)[number]>('Abstract');
  const [preview, setPreview] = useState(false);
  const [includeBranding, setIncludeBranding] = useState(false);
  const [content, setContent] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem(PAPER_KEY);
      if (saved) return JSON.parse(saved) as Record<string, string>;
    } catch {
      // ignore
    }
    return {
      'AI-Use Disclosure': 'ResearchMind AI was used for literature discovery, drafting organization, and citation formatting. All references and metrics were verified by the authors.',
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem(PAPER_KEY, JSON.stringify(content));
    } catch {
      // ignore
    }
  }, [content]);

  const assembleMarkdown = () => {
    const body = SECTIONS.map((s) => (content[s]?.trim() ? `## ${s}\n\n${content[s].trim()}` : '')).filter(Boolean).join('\n\n');
    const footer = includeBranding
      ? `\n\n---\n*Formatted with ${BRANDING.appName} — ${BRANDING.tagline} · ${BRANDING.developerCredit}*`
      : '';
    return `# ${title}\n\n*${authors}*\n\n${body}${footer}`;
  };

  const loadFromReport = (id: string) => {
    const r = reports.find((x) => x.id === id);
    if (!r) return;
    setTitle(r.title);
    setContent((prev) => ({
      ...prev,
      Abstract: r.executiveSummary || prev.Abstract || '',
      'Related Work': r.markdown.slice(0, 6000),
      References: r.sources
        .filter((s) => !s.isDuplicate)
        .map((s, i) => `[${i + 1}] ${s.title} (${s.year ?? 'n.d.'}). ${s.url ?? s.doi ?? ''}`)
        .join('\n'),
    }));
  };

  const exportMd = () => {
    const blob = new Blob([assembleMarkdown()], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'paper'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(title, 14, 18, { maxWidth: 180 });
    doc.setFontSize(10);
    doc.text(authors, 14, 28, { maxWidth: 180 });
    let y = 38;
    for (const s of SECTIONS) {
      const txt = content[s]?.trim();
      if (!txt) continue;
      if (y > 265) { doc.addPage(); y = 18; }
      doc.setFontSize(12);
      doc.text(s, 14, y);
      y += 6;
      doc.setFontSize(10);
      const lines = doc.splitTextToSize(txt, 180) as string[];
      for (const line of lines) {
        if (y > 280) { doc.addPage(); y = 18; }
        doc.text(line, 14, y);
        y += 5;
      }
      y += 4;
    }
    if (includeBranding) {
      if (y > 275) { doc.addPage(); y = 18; }
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`${BRANDING.appName} — ${BRANDING.tagline} · ${BRANDING.developerCredit}`, 14, 287);
    }
    doc.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'paper'}.pdf`);
  };

  const exportDocx = async () => {
    const children: Paragraph[] = [
      new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
      new Paragraph({ children: [new TextRun({ text: authors, italics: true })] }),
    ];
    for (const s of SECTIONS) {
      const txt = content[s]?.trim();
      if (!txt) continue;
      children.push(new Paragraph({ text: s, heading: HeadingLevel.HEADING_1 }));
      for (const line of txt.split('\n')) {
        children.push(new Paragraph({ text: line }));
      }
    }
    if (includeBranding) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: `${BRANDING.appName} — ${BRANDING.tagline} · ${BRANDING.developerCredit}`, italics: true, size: 18 })],
        })
      );
    }
    const docx = new Document({ sections: [{ children }] });
    const blob = await Packer.toBlob(docx);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'paper'}.docx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <FileEdit className="w-5 h-5 text-cyan-500" />
              Academic Research Paper Studio
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Structured manuscript editor with autosave, IEEE/academic sections, AI-use disclosure, Markdown/PDF/DOCX export.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {reports.length > 0 && (
              <select defaultValue="" onChange={(e) => loadFromReport(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900">
                <option value="">Import report...</option>
                {reports.map((r) => <option key={r.id} value={r.id}>{r.title.slice(0, 40)}</option>)}
              </select>
            )}
            <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer px-2">
              <input
                type="checkbox"
                checked={includeBranding}
                onChange={(e) => setIncludeBranding(e.target.checked)}
                className="accent-cyan-500 rounded"
              />
              Attribution
            </label>
            <button type="button" onClick={() => setPreview((p) => !p)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 glass-subtle font-medium">
              {preview ? 'Edit Mode' : 'Preview'}
            </button>
            <button type="button" onClick={exportMd} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 glass-subtle"><Download className="w-3.5 h-3.5" /> .md</button>
            <button type="button" onClick={exportPdf} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 glass-subtle"><Download className="w-3.5 h-3.5" /> PDF</button>
            <button type="button" onClick={() => void exportDocx()} className="btn-aurora inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-medium"><Download className="w-3.5 h-3.5" /> DOCX</button>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Paper title" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-medium" />
          <input value={authors} onChange={(e) => setAuthors(e.target.value)} placeholder="Authors & affiliation" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
        </div>

        {preview ? (
          <article className="report-prose p-5 rounded-xl glass-subtle text-sm max-h-[65dvh] overflow-y-auto">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{assembleMarkdown()}</ReactMarkdown>
          </article>
        ) : (
          <div className="grid md:grid-cols-4 gap-4">
            <div className="space-y-1 text-xs">
              {SECTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setActiveSec(s)}
                  className={`w-full text-left px-3 py-1.5 rounded-lg flex justify-between ${activeSec === s ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 font-semibold border border-cyan-500/30' : 'hover:bg-slate-200/40 dark:hover:bg-slate-800/40'}`}
                >
                  <span>{s}</span>
                  {content[s]?.trim() ? <span className="text-[10px] opacity-70">✓</span> : null}
                </button>
              ))}
            </div>
            <div className="md:col-span-3 space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">{activeSec}</div>
              <textarea
                rows={14}
                value={content[activeSec] ?? ''}
                onChange={(e) => setContent((p) => ({ ...p, [activeSec]: e.target.value }))}
                placeholder={`Write your ${activeSec} section (Markdown supported; never invent experimental results)...`}
                className="w-full p-3.5 rounded-xl border border-slate-300/70 dark:border-slate-700 bg-white/85 dark:bg-slate-900 text-sm font-sans"
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
