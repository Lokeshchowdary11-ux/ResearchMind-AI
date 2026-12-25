import React, { useMemo, useState } from 'react';
import { Download, Loader2, Network, ZoomIn, ZoomOut } from 'lucide-react';
import type { ModelSettings, ResearchReport } from '../types';

interface GraphNode {
  id: string;
  label: string;
  group: string;
  importance?: number;
}
interface GraphEdge {
  source: string;
  target: string;
  relation: string;
}

const GROUP_COLORS: Record<string, string> = {
  concept: '#06b6d4',
  method: '#3b82f6',
  model: '#8b5cf6',
  metric: '#10b981',
  dataset: '#f59e0b',
  org: '#ec4899',
  author: '#f97316',
};

export const KnowledgeGraphView: React.FC<{
  reports: ResearchReport[];
  settings: ModelSettings;
}> = ({ reports, settings }) => {
  const [text, setText] = useState(reports[0]?.markdown.slice(0, 6000) ?? '');
  const [selectedReportId, setSelectedReportId] = useState(reports[0]?.id ?? '');
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [search, setSearch] = useState('');
  const [filterGroup, setFilterGroup] = useState('all');
  const [zoom, setZoom] = useState(1);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleExtract = async () => {
    if (text.trim().length < 20) {
      setError('Paste text or choose a saved report (at least 20 characters).');
      return;
    }
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/graph/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 14000), model: settings.defaultModel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Extraction failed.');
      setNodes(data.nodes || []);
      setEdges(data.edges || []);
      setSelectedNodeId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Graph extraction error.');
    } finally {
      setBusy(false);
    }
  };

  const groups = useMemo(() => Array.from(new Set(nodes.map((n) => n.group))), [nodes]);

  const layout = useMemo(() => {
    const visible = nodes.filter(
      (n) =>
        (filterGroup === 'all' || n.group === filterGroup) &&
        (!search.trim() || n.label.toLowerCase().includes(search.toLowerCase()))
    );
    const W = 820;
    const H = 500;
    const cx = W / 2;
    const cy = H / 2;
    const pos = new Map<string, { x: number; y: number }>();
    visible.forEach((n, i) => {
      const ring = i === 0 ? 0 : i < 7 ? 135 : 215;
      const angle = (i / Math.max(1, visible.length)) * Math.PI * 2;
      pos.set(n.id, {
        x: cx + Math.cos(angle) * ring * (ring > 0 ? 1.25 : 1),
        y: cy + Math.sin(angle) * ring * 0.92,
      });
    });
    const visibleEdges = edges.filter((e) => pos.has(e.source) && pos.has(e.target));
    return { visible, visibleEdges, pos, W, H };
  }, [nodes, edges, filterGroup, search]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ nodes, edges }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'knowledge-graph.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Network className="w-5 h-5 text-violet-600 dark:text-violet-400" />
              Knowledge Graph &amp; Mind Map Explorer
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Extract structured entities and directed relationships from any report or text. Filter, zoom, inspect connections, and export JSON.
            </p>
          </div>
          {nodes.length > 0 && (
            <button type="button" onClick={exportJson} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle">
              <Download className="w-3.5 h-3.5" /> Export JSON
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <select
            value={selectedReportId}
            onChange={(e) => {
              setSelectedReportId(e.target.value);
              const rep = reports.find((r) => r.id === e.target.value);
              if (rep) setText(rep.markdown.slice(0, 8000));
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
          >
            <option value="">Custom text...</option>
            {reports.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
          <button type="button" onClick={handleExtract} disabled={busy} className="btn-aurora inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-medium disabled:opacity-60">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Network className="w-3.5 h-3.5" />}
            {busy ? 'Extracting...' : 'Generate Knowledge Graph'}
          </button>
        </div>

        <textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste research abstract, paper notes, or select a saved report above..."
          className="w-full px-3 py-2 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60 text-xs"
        />
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </section>

      {nodes.length > 0 && (
        <div className="grid lg:grid-cols-12 gap-5">
          <section className="lg:col-span-9 glass-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter node label..."
                  className="px-2.5 py-1 rounded-lg border border-slate-300/70 dark:border-slate-700 bg-white/60 dark:bg-slate-950/50"
                />
                <select
                  value={filterGroup}
                  onChange={(e) => setFilterGroup(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-300/70 dark:border-slate-700 bg-white/60 dark:bg-slate-950/50"
                >
                  <option value="all">All groups</option>
                  {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))} className="p-1.5 rounded border border-slate-300/70 dark:border-slate-700"><ZoomOut className="w-3.5 h-3.5" /></button>
                <span className="font-mono tabular-nums px-1.5">{Math.round(zoom * 100)}%</span>
                <button type="button" onClick={() => setZoom((z) => Math.min(1.9, +(z + 0.15).toFixed(2)))} className="p-1.5 rounded border border-slate-300/70 dark:border-slate-700"><ZoomIn className="w-3.5 h-3.5" /></button>
              </div>
            </div>

            <div className="overflow-auto rounded-xl border border-slate-300/40 dark:border-slate-700/50 bg-slate-950/40 min-h-[340px] max-h-[60dvh]">
              <svg
                viewBox={`0 0 ${layout.W} ${layout.H}`}
                style={{ width: `${Math.round(zoom * 100)}%`, minWidth: '520px' }}
                className="h-auto block mx-auto"
              >
                {layout.visibleEdges.map((e, i) => {
                  const s = layout.pos.get(e.source)!;
                  const t = layout.pos.get(e.target)!;
                  const highlight = selectedNodeId && (e.source === selectedNodeId || e.target === selectedNodeId);
                  return (
                    <g key={i}>
                      <line
                        x1={s.x} y1={s.y} x2={t.x} y2={t.y}
                        stroke={highlight ? '#22d3ee' : 'rgba(148,163,184,0.38)'}
                        strokeWidth={highlight ? 2.2 : 1.1}
                      />
                      <text
                        x={(s.x + t.x) / 2}
                        y={(s.y + t.y) / 2 - 4}
                        fill="rgba(226,232,240,0.68)"
                        fontSize="9"
                        textAnchor="middle"
                      >
                        {e.relation}
                      </text>
                    </g>
                  );
                })}
                {layout.visible.map((n) => {
                  const p = layout.pos.get(n.id)!;
                  const color = GROUP_COLORS[n.group.toLowerCase()] || '#06b6d4';
                  const active = selectedNodeId === n.id;
                  return (
                    <g key={n.id} onClick={() => setSelectedNodeId(n.id)} className="cursor-pointer">
                      <circle
                        cx={p.x} cy={p.y}
                        r={active ? 20 : 14 + (n.importance ?? 1) * 1.4}
                        fill={color} fillOpacity={active ? 0.92 : 0.72}
                        stroke="#ffffff" strokeWidth={active ? 2.5 : 1}
                      />
                      <text x={p.x} y={p.y + 30} fill="#f1f5f9" fontSize="11" fontWeight="600" textAnchor="middle">
                        {n.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>

          <aside className="lg:col-span-3 glass-card rounded-2xl p-4 space-y-3 text-xs">
            <h2 className="font-semibold text-sm text-slate-900 dark:text-slate-100">Inspector</h2>
            {selectedNode ? (
              <div className="space-y-2">
                <div className="font-semibold text-cyan-700 dark:text-cyan-400">{selectedNode.label}</div>
                <div className="text-slate-500">Group: {selectedNode.group}</div>
                <div className="pt-2 border-t border-slate-200/50 dark:border-slate-800/60 space-y-1">
                  <div className="font-medium">Connected Relations</div>
                  {edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id).map((e, i) => (
                    <div key={i} className="text-slate-600 dark:text-slate-300">
                      {nodes.find((n) => n.id === e.source)?.label} → <em>{e.relation}</em> → {nodes.find((n) => n.id === e.target)?.label}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-slate-500 dark:text-slate-400">Click any node in the graph to inspect its entity group and relationships.</p>
            )}
            <div className="pt-2 border-t border-slate-200/50 dark:border-slate-800/60 text-[11px] font-mono tabular-nums text-slate-500">
              {nodes.length} entities · {edges.length} edges
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
