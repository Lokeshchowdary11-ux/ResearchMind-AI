import React, { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, LayoutTemplate } from 'lucide-react';
import QRCode from 'qrcode';
import { BRANDING } from '../config/branding';
import { BrandLogo } from './BrandLogo';
import { DeveloperCredit } from './DeveloperCredit';

export const PosterGenerator: React.FC = () => {
  const [size, setSize] = useState<'a0' | 'a1' | 'a2'>('a1');
  const [title, setTitle] = useState('ResearchMind AI: Multi-Agent Scientific Research');
  const [authors, setAuthors] = useState('Author Name · Department · Institution');
  const [abstract, setAbstract] = useState('Concise overview of the research problem, methods, and verified findings.');
  const [methodology, setMethodology] = useState('Describe experimental setup, dataset sources, and analytical approach.');
  const [results, setResults] = useState('Summarize verified empirical observations and statistical metrics.');
  const [conclusion, setConclusion] = useState('Key takeaways, limitations, and future directions.');
  const [qrUrl, setQrUrl] = useState('');
  const [qrImg, setQrImg] = useState('');
  const [includeBranding, setIncludeBranding] = useState(true);

  useEffect(() => {
    if (!qrUrl.trim().startsWith('http')) {
      setQrImg('');
      return;
    }
    QRCode.toDataURL(qrUrl.trim(), { width: 160, margin: 1 })
      .then(setQrImg)
      .catch(() => setQrImg(''));
  }, [qrUrl]);

  const exportPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: size });
    const w = doc.internal.pageSize.getWidth();
    doc.setFillColor(10, 22, 48);
    doc.rect(0, 0, w, 58, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(size === 'a0' ? 40 : 28);
    doc.text(title, 20, 26, { maxWidth: w - 80 });
    doc.setFontSize(14);
    doc.text(authors, 20, 46, { maxWidth: w - 80 });
    if (qrImg) {
      doc.addImage(qrImg, 'PNG', w - 50, 10, 38, 38);
    }
    doc.setTextColor(15, 23, 42);
    const boxes = [
      ['Abstract', abstract, 20, 72],
      ['Methodology', methodology, w / 2 + 5, 72],
      ['Results', results, 20, 170],
      ['Conclusion & Limitations', conclusion, w / 2 + 5, 170],
    ] as const;
    boxes.forEach(([h, body, x, y]) => {
      doc.setFontSize(16);
      doc.text(h, x, y);
      doc.setFontSize(11);
      doc.text(body, x, y + 10, { maxWidth: w / 2 - 28 });
    });
    if (includeBranding) {
      const h = doc.internal.pageSize.getHeight();
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      doc.text(`${BRANDING.appName} — ${BRANDING.tagline} · ${BRANDING.developerCredit}`, 20, h - 12);
    }
    doc.save(`poster-${size}.pdf`);
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <LayoutTemplate className="w-5 h-5 text-cyan-500" />
              Academic Research Poster Generator
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Design A0, A1, or A2 conference posters with live QR code generation for verified URLs/DOIs and PDF export.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer mr-1">
              <input
                type="checkbox"
                checked={includeBranding}
                onChange={(e) => setIncludeBranding(e.target.checked)}
                className="accent-cyan-500 rounded"
              />
              Brand mark
            </label>
            <select value={size} onChange={(e) => setSize(e.target.value as 'a0' | 'a1' | 'a2')} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 uppercase">
              <option value="a0">A0</option>
              <option value="a1">A1</option>
              <option value="a2">A2</option>
            </select>
            <button type="button" onClick={exportPdf} className="btn-aurora inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium">
              <Download className="w-3.5 h-3.5" /> Export PDF
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-3 text-xs">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Poster Title" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={authors} onChange={(e) => setAuthors(e.target.value)} placeholder="Authors & Institution" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <textarea rows={2} value={abstract} onChange={(e) => setAbstract(e.target.value)} placeholder="Abstract" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <textarea rows={2} value={methodology} onChange={(e) => setMethodology(e.target.value)} placeholder="Methodology" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <textarea rows={2} value={results} onChange={(e) => setResults(e.target.value)} placeholder="Results" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <textarea rows={2} value={conclusion} onChange={(e) => setConclusion(e.target.value)} placeholder="Conclusion" className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900" />
          <input value={qrUrl} onChange={(e) => setQrUrl(e.target.value)} placeholder="Optional QR URL (https://doi.org/...)" className="md:col-span-2 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
        </div>
      </section>

      {/* Live Poster Preview */}
      <section className="rounded-2xl overflow-hidden border border-slate-300/60 dark:border-slate-700/60 bg-white text-slate-900 shadow-xl">
        <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 text-white p-6 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">{size.toUpperCase()} Conference Poster</div>
            <h2 className="text-xl sm:text-2xl font-bold leading-tight">{title}</h2>
            <p className="text-xs text-slate-300">{authors}</p>
          </div>
          {qrImg && <img src={qrImg} alt="Resource QR code" className="w-20 h-20 rounded-lg bg-white p-1 shrink-0" />}
        </div>
        <div className="p-6 grid sm:grid-cols-2 gap-4 text-xs">
          {[['Abstract', abstract], ['Methodology', methodology], ['Results', results], ['Conclusion & Limitations', conclusion]].map(([h, b]) => (
            <div key={h} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <h3 className="font-bold text-blue-900 uppercase tracking-wide text-[11px]">{h}</h3>
              <p className="text-slate-700 whitespace-pre-wrap">{b}</p>
            </div>
          ))}
        </div>
        {includeBranding && (
          <div className="px-6 py-3 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <BrandLogo variant="horizontal" size={24} theme="light" showTagline />
            <DeveloperCredit size="xs" theme="light" align="right" />
          </div>
        )}
      </section>
    </div>
  );
};
