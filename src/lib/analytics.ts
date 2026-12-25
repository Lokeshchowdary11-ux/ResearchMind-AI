import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { cosineSimilarityStrings, extractNerHeuristic } from './nlp';
import type { SourceItem } from '../types';

export interface ColumnStats {
  name: string;
  type: 'numeric' | 'categorical';
  totalCount: number;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  mean?: number;
  median?: number;
  std?: number;
  min?: number;
  max?: number;
  topValues: Array<{ value: string; count: number }>;
}

export interface ParsedDataset {
  name: string;
  headers: string[];
  rows: Array<Record<string, unknown>>;
  columnStats: ColumnStats[];
}

export async function parseTabularFile(file: File): Promise<ParsedDataset> {
  const ext = file.name.toLowerCase().split('.').pop();
  let rows: Array<Record<string, unknown>> = [];

  if (ext === 'csv') {
    const text = await file.text();
    const res = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      dynamicTyping: true,
      skipEmptyLines: true,
    });
    rows = res.data;
  } else if (ext === 'xlsx' || ext === 'xls') {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
  } else {
    throw new Error(`Unsupported tabular format: .${ext}. Upload .csv, .xlsx, or .xls.`);
  }

  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  const columnStats = computeColumnStats(headers, rows);
  return { name: file.name, headers, rows, columnStats };
}

export function computeColumnStats(headers: string[], rows: Array<Record<string, unknown>>): ColumnStats[] {
  return headers.map((name) => {
    const rawValues = rows.map((r) => r[name]);
    const nonNull = rawValues.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
    const missingCount = rawValues.length - nonNull.length;
    const nums = nonNull
      .map((v) => (typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''))))
      .filter((n) => Number.isFinite(n));

    const isNumeric = nonNull.length > 0 && nums.length / nonNull.length >= 0.75;
    const freq = new Map<string, number>();
    for (const v of nonNull) {
      const k = String(v).slice(0, 48);
      freq.set(k, (freq.get(k) ?? 0) + 1);
    }
    const topValues = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([value, count]) => ({ value, count }));

    const base: ColumnStats = {
      name,
      type: isNumeric ? 'numeric' : 'categorical',
      totalCount: rawValues.length,
      missingCount,
      missingPct: Number(((missingCount / Math.max(rawValues.length, 1)) * 100).toFixed(1)),
      uniqueCount: freq.size,
      topValues,
    };

    if (isNumeric && nums.length > 0) {
      const sorted = [...nums].sort((a, b) => a - b);
      const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const variance = nums.reduce((s, n) => s + Math.pow(n - mean, 2), 0) / nums.length;
      base.mean = Number(mean.toFixed(3));
      base.median = Number(median.toFixed(3));
      base.std = Number(Math.sqrt(variance).toFixed(3));
      base.min = sorted[0];
      base.max = sorted[sorted.length - 1];
    }

    return base;
  });
}

export function buildEntityGraphFromTexts(texts: string[]): {
  nodes: Array<{ id: string; label: string; type: string; count: number; x: number; y: number }>;
  edges: Array<{ source: string; target: string; weight: number }>;
} {
  const entPerDoc = texts.map((t) => extractNerHeuristic(t).slice(0, 10));
  const counts = new Map<string, { type: string; count: number }>();
  const pairWeights = new Map<string, number>();

  for (const docEnts of entPerDoc) {
    for (const e of docEnts) {
      const prev = counts.get(e.text);
      counts.set(e.text, { type: e.type, count: (prev?.count ?? 0) + e.count });
    }
    for (let i = 0; i < docEnts.length; i++) {
      for (let j = i + 1; j < docEnts.length; j++) {
        const a = docEnts[i].text;
        const b = docEnts[j].text;
        const key = a < b ? `${a}|||${b}` : `${b}|||${a}`;
        pairWeights.set(key, (pairWeights.get(key) ?? 0) + 1);
      }
    }
  }

  const topNodes = Array.from(counts.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 16);
  const idSet = new Set(topNodes.map(([k]) => k));
  const nodes = topNodes.map(([label, info], idx) => {
    const angle = (idx / Math.max(topNodes.length, 1)) * Math.PI * 2;
    const radius = 125 + (idx % 2 === 0 ? 18 : -18);
    return {
      id: label,
      label,
      type: info.type,
      count: info.count,
      x: 240 + Math.cos(angle) * radius,
      y: 165 + Math.sin(angle) * radius,
    };
  });

  const edges = Array.from(pairWeights.entries())
    .map(([k, weight]) => {
      const [source, target] = k.split('|||');
      return { source, target, weight };
    })
    .filter((e) => idSet.has(e.source) && idSet.has(e.target))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 28);

  return { nodes, edges };
}

export function buildSimilarityMatrix(sources: SourceItem[]): {
  labels: string[];
  matrix: number[][];
} {
  const subset = sources.filter((s) => !s.isDuplicate).slice(0, 8);
  const labels = subset.map((s) => s.title.slice(0, 24));
  const texts = subset.map((s) => `${s.title} ${s.abstract || s.snippet || ''}`);
  const matrix = texts.map((a, i) =>
    texts.map((b, j) => (i === j ? 1 : Number(cosineSimilarityStrings(a, b).similarity.toFixed(2))))
  );
  return { labels, matrix };
}
