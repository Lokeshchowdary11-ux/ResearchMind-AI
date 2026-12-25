import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import Papa from 'papaparse';
import PptxGenJS from 'pptxgenjs';
import type { CitationStyle, ResearchReport } from '../types';
import { formatCitation } from './citations';

export type ExportFormat = 'pdf' | 'docx' | 'md' | 'txt' | 'json' | 'csv' | 'pptx';

export interface ExportSections {
  summary: boolean;
  body: boolean;
  claims: boolean;
  gapsAndHypotheses: boolean;
  references: boolean;
  agentMetrics: boolean;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function safeSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'research-report';
}

export async function exportReport(
  report: ResearchReport,
  format: ExportFormat,
  sections: ExportSections,
  citationStyle: CitationStyle = 'APA'
): Promise<void> {
  const slug = safeSlug(report.title);
  const uniqueSources = report.sources.filter((s) => !s.isDuplicate);
  const useTranslated = Boolean(report.translatedMarkdown && report.language !== 'English');
  const bodyMarkdown = useTranslated ? report.translatedMarkdown! : report.markdown;

  if (format === 'json') {
    const payload: Record<string, unknown> = {
      title: report.title,
      query: report.query,
      mode: report.mode,
      language: report.language,
      createdAt: report.createdAt,
      modelUsed: report.modelUsed,
    };
    if (sections.summary) payload.executiveSummary = report.executiveSummary;
    if (sections.body) payload.markdown = bodyMarkdown;
    if (sections.claims) payload.claims = report.claims;
    if (sections.gapsAndHypotheses) {
      payload.researchGaps = report.researchGaps;
      payload.hypotheses = report.hypotheses;
      payload.critiques = report.critiques;
    }
    if (sections.references) payload.sources = uniqueSources;
    if (sections.agentMetrics) payload.agents = report.agents;
    triggerDownload(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `${slug}.json`);
    return;
  }

  if (format === 'csv') {
    const rows = uniqueSources.map((s, i) => ({
      index: i + 1,
      title: s.title,
      origin: s.origin,
      year: s.year ?? '',
      authors: (s.authors ?? []).join('; '),
      venue: s.venue ?? '',
      doi: s.doi ?? '',
      url: s.url ?? '',
      citationCount: s.citationCount ?? '',
      credibilityScore: s.credibilityScore ?? '',
      citationFormatted: formatCitation(s, citationStyle, i + 1),
    }));
    const csv = Papa.unparse(rows);
    triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${slug}-sources.csv`);
    return;
  }

  const buildPlainSections = (): Array<{ heading: string; content: string }> => {
    const out: Array<{ heading: string; content: string }> = [];
    if (sections.summary && report.executiveSummary) {
      out.push({ heading: 'Executive Summary', content: report.executiveSummary });
    }
    if (sections.body) {
      out.push({ heading: 'Research Report', content: bodyMarkdown });
    }
    if (sections.claims && report.claims.length > 0) {
      out.push({
        heading: 'Fact Verification Findings',
        content: report.claims
          .map((c, i) => `${i + 1}. [${c.status.toUpperCase()} | conf ${(c.confidence * 100).toFixed(0)}%] ${c.claim}\n   Basis: ${c.basis}`)
          .join('\n'),
      });
    }
    if (sections.gapsAndHypotheses) {
      const blocks: string[] = [];
      if (report.researchGaps.length) blocks.push('Research Gaps:\n' + report.researchGaps.map((g) => `- ${g}`).join('\n'));
      if (report.hypotheses.length) blocks.push('Suggested Hypotheses:\n' + report.hypotheses.map((h) => `- ${h}`).join('\n'));
      if (blocks.length) out.push({ heading: 'Research Gaps & Hypotheses', content: blocks.join('\n\n') });
    }
    if (sections.references && uniqueSources.length > 0) {
      out.push({
        heading: `References (${citationStyle})`,
        content: uniqueSources.map((s, i) => formatCitation(s, citationStyle, i + 1)).join('\n'),
      });
    }
    if (sections.agentMetrics) {
      out.push({
        heading: 'Agent Execution Telemetry',
        content: report.agents
          .map((a) => `- ${a.name}: ${a.status} (${a.elapsedMs}ms, retries=${a.retries}, evidence=${a.evidenceCount})`)
          .join('\n'),
      });
    }
    return out;
  };

  if (format === 'md') {
    const md = [
      `# ${report.title}`,
      `*Mode: ${report.mode} · Language: ${report.language} · Generated: ${new Date(report.createdAt).toLocaleString()} · Model: ${report.modelUsed}*`,
      '',
      ...buildPlainSections().flatMap((s) => [`## ${s.heading}`, '', s.content, '']),
    ].join('\n');
    triggerDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${slug}.md`);
    return;
  }

  if (format === 'txt') {
    const txt = [
      report.title.toUpperCase(),
      `Mode: ${report.mode} | Language: ${report.language} | Date: ${new Date(report.createdAt).toLocaleString()}`,
      '='.repeat(60),
      '',
      ...buildPlainSections().flatMap((s) => [s.heading.toUpperCase(), '-'.repeat(s.heading.length), s.content.replace(/[#*_`]/g, ''), '']),
    ].join('\n');
    triggerDownload(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${slug}.txt`);
    return;
  }

  if (format === 'pdf') {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    let y = 52;
    const margin = 44;
    const width = doc.internal.pageSize.getWidth() - margin * 2;
    const ensureSpace = (needed = 40) => {
      if (y + needed > doc.internal.pageSize.getHeight() - 48) {
        doc.addPage();
        y = 50;
      }
    };

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    const titleLines = doc.splitTextToSize(report.title, width);
    doc.text(titleLines, margin, y);
    y += titleLines.length * 22 + 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Mode: ${report.mode}  |  Date: ${new Date(report.createdAt).toLocaleDateString()}  |  Model: ${report.modelUsed}`, margin, y);
    doc.setTextColor(20);
    y += 22;

    for (const sec of buildPlainSections()) {
      ensureSpace(50);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(sec.heading, margin, y);
      y += 16;

      if (sec.heading.startsWith('References')) {
        autoTable(doc, {
          startY: y,
          head: [['#', 'Source', 'Origin', 'Year', 'Score']],
          body: uniqueSources.map((s, i) => [
            String(i + 1),
            s.title.slice(0, 72) + (s.url ? `\n${s.url}` : ''),
            s.origin,
            String(s.year ?? '—'),
            String(s.credibilityScore ?? '—'),
          ]),
          styles: { fontSize: 8, cellPadding: 4 },
          headStyles: { fillColor: [30, 41, 59] },
          margin: { left: margin, right: margin },
        });
        y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
        y += 18;
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        const cleanText = sec.content.replace(/[#*_`]/g, '');
        const lines = doc.splitTextToSize(cleanText, width);
        for (const line of lines) {
          ensureSpace(16);
          doc.text(line, margin, y);
          y += 13;
        }
        y += 14;
      }
    }

    doc.save(`${slug}.pdf`);
    return;
  }

  if (format === 'docx') {
    const children: Paragraph[] = [
      new Paragraph({ text: report.title, heading: HeadingLevel.TITLE }),
      new Paragraph({
        children: [
          new TextRun({
            text: `Mode: ${report.mode} · Language: ${report.language} · Generated: ${new Date(report.createdAt).toLocaleString()}`,
            italics: true,
            size: 18,
          }),
        ],
      }),
    ];

    for (const sec of buildPlainSections()) {
      children.push(new Paragraph({ text: sec.heading, heading: HeadingLevel.HEADING_1, spacing: { before: 280, after: 120 } }));
      for (const line of sec.content.split('\n')) {
        if (!line.trim()) continue;
        children.push(new Paragraph({ text: line.replace(/[#*_`]/g, ''), spacing: { after: 80 } }));
      }
    }

    const doc = new Document({ sections: [{ properties: {}, children }] });
    const blob = await Packer.toBlob(doc);
    triggerDownload(blob, `${slug}.docx`);
    return;
  }

  if (format === 'pptx') {
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';

    // Slide 1: Title
    const s1 = pptx.addSlide();
    s1.background = { color: '0F172A' };
    s1.addText(report.title, { x: 0.7, y: 1.8, w: 8.6, h: 1.6, fontSize: 28, bold: true, color: 'FFFFFF' });
    s1.addText(`ResearchMind AI  ·  ${report.mode.toUpperCase()}  ·  ${new Date(report.createdAt).toLocaleDateString()}`, {
      x: 0.7, y: 3.6, w: 8.6, h: 0.5, fontSize: 13, color: '94A3B8',
    });

    // Slide 2: Executive Summary
    if (sections.summary && report.executiveSummary) {
      const s2 = pptx.addSlide();
      s2.addText('Executive Summary', { x: 0.6, y: 0.5, w: 8.8, h: 0.6, fontSize: 22, bold: true, color: '0F172A' });
      s2.addText(report.executiveSummary.slice(0, 900), { x: 0.6, y: 1.3, w: 8.8, h: 3.6, fontSize: 14, color: '334155', valign: 'top' });
    }

    // Slide 3: Key Claims / Verification
    if (sections.claims && report.claims.length > 0) {
      const s3 = pptx.addSlide();
      s3.addText('Fact Verification Summary', { x: 0.6, y: 0.5, w: 8.8, h: 0.6, fontSize: 22, bold: true, color: '0F172A' });
      s3.addText(
        report.claims.slice(0, 5).map((c) => `• [${c.status}] ${c.claim}`).join('\n\n'),
        { x: 0.6, y: 1.25, w: 8.8, h: 3.8, fontSize: 12, color: '334155', valign: 'top' }
      );
    }

    // Slide 4: Gaps & Hypotheses
    if (sections.gapsAndHypotheses && (report.researchGaps.length > 0 || report.hypotheses.length > 0)) {
      const s4 = pptx.addSlide();
      s4.addText('Research Gaps & Future Hypotheses', { x: 0.6, y: 0.5, w: 8.8, h: 0.6, fontSize: 22, bold: true, color: '0F172A' });
      const txt = [
        ...report.researchGaps.slice(0, 3).map((g) => `Gap: ${g}`),
        ...report.hypotheses.slice(0, 3).map((h) => `Hypothesis: ${h}`),
      ].join('\n\n');
      s4.addText(txt, { x: 0.6, y: 1.25, w: 8.8, h: 3.8, fontSize: 12, color: '334155', valign: 'top' });
    }

    // Slide 5: References
    if (sections.references && uniqueSources.length > 0) {
      const s5 = pptx.addSlide();
      s5.addText(`Key References (${citationStyle})`, { x: 0.6, y: 0.5, w: 8.8, h: 0.6, fontSize: 22, bold: true, color: '0F172A' });
      s5.addText(
        uniqueSources.slice(0, 8).map((s, i) => `${i + 1}. ${s.title} (${s.year ?? 'n.d.'}) — ${s.origin}`).join('\n'),
        { x: 0.6, y: 1.25, w: 8.8, h: 3.9, fontSize: 11, color: '334155', valign: 'top' }
      );
    }

    await pptx.writeFile({ fileName: `${slug}.pptx` });
  }
}
