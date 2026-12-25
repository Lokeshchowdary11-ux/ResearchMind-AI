import React, { useState } from 'react';
import { Download, Loader2, Presentation } from 'lucide-react';
import PptxGenJS from 'pptxgenjs';
import { BRANDING } from '../config/branding';
import type { ModelSettings, ResearchReport } from '../types';

interface SlideItem {
  title: string;
  subtitle?: string;
  bullets: string[];
  speakerNotes?: string;
  citationRef?: string;
  layout?: string;
}

export const PresentationStudio: React.FC<{
  reports: ResearchReport[];
  settings: ModelSettings;
}> = ({ reports, settings }) => {
  const [title, setTitle] = useState(reports[0]?.title ?? '');
  const [sourceText, setSourceText] = useState(reports[0]?.markdown.slice(0, 12000) ?? '');
  const [slideCount, setSlideCount] = useState(8);
  const [slides, setSlides] = useState<SlideItem[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [includeBranding, setIncludeBranding] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    if (!title.trim() || sourceText.trim().length < 20) {
      setError('Select a saved report or enter a title and content.');
      return;
    }
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/slides/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), sourceText, slideCount, model: settings.defaultModel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate slides.');
      setSlides(data.slides || []);
      setActiveIdx(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation error.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportPptx = async () => {
    if (slides.length === 0) return;
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';
    slides.forEach((s, idx) => {
      const slide = pptx.addSlide();
      slide.background = { color: '0A1128' };
      slide.addText(s.title, {
        x: 0.6, y: 0.5, w: 8.8, h: 0.9,
        fontSize: idx === 0 ? 30 : 24, bold: true, color: 'E2E8F0',
      });
      if (s.subtitle) {
        slide.addText(s.subtitle, { x: 0.6, y: 1.35, w: 8.8, h: 0.5, fontSize: 14, color: '38BDF8' });
      }
      if (s.bullets.length > 0) {
        slide.addText(
          s.bullets.map((b) => ({ text: b, options: { bullet: true, color: 'CBD5E1', fontSize: 15 } })),
          { x: 0.6, y: 1.9, w: 8.8, h: 3.1 }
        );
      }
      if (s.citationRef) {
        slide.addText(`Ref: ${s.citationRef}`, { x: 0.6, y: 4.9, w: 8.8, h: 0.3, fontSize: 10, color: '94A3B8' });
      }
      if (includeBranding) {
        slide.addText(
          `${BRANDING.appName} · ${BRANDING.tagline} · ${BRANDING.developerCredit}`,
          { x: 0.6, y: 5.25, w: 8.8, h: 0.25, fontSize: 8.5, color: '64748B' }
        );
      }
      if (s.speakerNotes) slide.addNotes(s.speakerNotes);
    });
    await pptx.writeFile({ fileName: `${title.replace(/[^a-z0-9]/gi, '_').slice(0, 40) || 'ResearchMind'}_Deck.pptx` });
  };

  const current = slides[activeIdx];

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Presentation className="w-5 h-5 text-violet-600 dark:text-violet-400" />
              AI Presentation Studio
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Transform any research report into an editable slide deck with speaker notes, citations, and one-click PPTX export.
            </p>
          </div>
          {slides.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeBranding}
                  onChange={(e) => setIncludeBranding(e.target.checked)}
                  className="accent-cyan-500 rounded"
                />
                Include branding footer
              </label>
              <button type="button" onClick={handleExportPptx} className="btn-aurora inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <Download className="w-3.5 h-3.5" /> Export PPTX
              </button>
            </div>
          )}
        </div>

        <div className="grid sm:grid-cols-12 gap-3 text-xs">
          <select
            onChange={(e) => {
              const rep = reports.find((r) => r.id === e.target.value);
              if (rep) { setTitle(rep.title); setSourceText(rep.markdown.slice(0, 12000)); }
            }}
            defaultValue=""
            className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
          >
            <option value="" disabled>Load saved report...</option>
            {reports.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Presentation Title"
            className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
          />
          <select value={slideCount} onChange={(e) => setSlideCount(Number(e.target.value))} className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60">
            {[5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n} slides</option>)}
          </select>
          <button type="button" onClick={handleGenerate} disabled={busy} className="sm:col-span-2 btn-aurora inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg font-medium disabled:opacity-60">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Generate'}
          </button>
        </div>

        <textarea
          rows={3}
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          placeholder="Paste report or findings to convert into slides..."
          className="w-full px-3 py-2 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60 text-xs"
        />
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </section>

      {current && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-3 glass-card rounded-2xl p-3 space-y-2 max-h-[60dvh] overflow-y-auto">
            {slides.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`w-full text-left p-2.5 rounded-xl text-xs transition-colors ${
                  idx === activeIdx
                    ? 'bg-cyan-500/15 border border-cyan-400/50 text-slate-900 dark:text-slate-100'
                    : 'glass-subtle hover:opacity-90 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="font-mono text-[10px] text-cyan-600 dark:text-cyan-400">Slide {idx + 1}</div>
                <div className="font-medium truncate">{s.title}</div>
              </button>
            ))}
          </div>

          <section className="lg:col-span-9 glass-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="rounded-xl p-6 sm:p-8 bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 border border-cyan-400/25 text-slate-100 space-y-4 min-h-[260px]">
              <input
                type="text"
                value={current.title}
                onChange={(e) => {
                  const val = e.target.value;
                  setSlides((prev) => prev.map((sl, i) => (i === activeIdx ? { ...sl, title: val } : sl)));
                }}
                className="w-full bg-transparent text-xl sm:text-2xl font-bold focus:outline-none"
              />
              {current.subtitle !== undefined && (
                <input
                  type="text"
                  value={current.subtitle}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSlides((prev) => prev.map((sl, i) => (i === activeIdx ? { ...sl, subtitle: val } : sl)));
                  }}
                  placeholder="Subtitle..."
                  className="w-full bg-transparent text-sm text-cyan-300 focus:outline-none"
                />
              )}
              <ul className="list-disc pl-5 space-y-2 text-sm text-slate-200">
                {current.bullets.map((b, bi) => (
                  <li key={bi}>{b}</li>
                ))}
              </ul>
              {current.citationRef && (
                <div className="pt-3 text-[11px] font-mono text-slate-400">Citation: {current.citationRef}</div>
              )}
            </div>
            <div className="space-y-1 text-xs">
              <label className="font-medium text-slate-700 dark:text-slate-300">Speaker Notes (editable)</label>
              <textarea
                rows={2}
                value={current.speakerNotes ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setSlides((prev) => prev.map((sl, i) => (i === activeIdx ? { ...sl, speakerNotes: val } : sl)));
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
