import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Bell, ExternalLink, Info, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { listUserCloudMonitors, syncMonitorToFirestore } from '../lib/firebaseSync';
import type { SourceItem, TopicMonitor } from '../types';

const LOCAL_MONITORS_KEY = 'researchmind_monitors_v1';

interface ResearchMonitoringProps {
  user: User | null;
  onStartResearchWithPrompt: (prompt: string) => void;
}

const PROVIDER_OPTIONS: Array<{ id: TopicMonitor['providers'][number]; label: string }> = [
  { id: 'arxiv', label: 'arXiv' },
  { id: 'openalex', label: 'OpenAlex' },
  { id: 'crossref', label: 'Crossref' },
  { id: 'pubmed', label: 'PubMed' },
  { id: 'semantic_scholar', label: 'Semantic Scholar' },
];

export const ResearchMonitoring: React.FC<ResearchMonitoringProps> = ({
  user,
  onStartResearchWithPrompt,
}) => {
  const [monitors, setMonitors] = useState<TopicMonitor[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_MONITORS_KEY);
      if (raw) return JSON.parse(raw) as TopicMonitor[];
    } catch {
      // ignore
    }
    return [];
  });
  const [topic, setTopic] = useState('');
  const [selectedProviders, setSelectedProviders] = useState<TopicMonitor['providers']>(['arxiv', 'openalex']);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [resultsByMonitor, setResultsByMonitor] = useState<Record<string, SourceItem[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [syncMessage, setSyncMessage] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_MONITORS_KEY, JSON.stringify(monitors));
    } catch {
      // ignore
    }
  }, [monitors]);

  useEffect(() => {
    if (!user?.emailVerified) return;
    listUserCloudMonitors(user)
      .then((cloud) => {
        if (!cloud || cloud.length === 0) return;
        setMonitors((prev) => {
          const map = new Map<string, TopicMonitor>();
          prev.forEach((m) => map.set(m.id, m));
          cloud.forEach((c) => {
            if (!map.has(c.id)) {
              map.set(c.id, {
                id: c.id,
                topic: c.topic,
                enabled: c.enabled,
                providers: c.providers.filter((p): p is TopicMonitor['providers'][number] =>
                  ['arxiv', 'openalex', 'crossref', 'pubmed', 'semantic_scholar'].includes(p)
                ),
                lastCheckedAt: c.lastCheckedAt,
                createdAt: new Date().toISOString(),
              });
            }
          });
          return Array.from(map.values());
        });
      })
      .catch(() => {
        // non-fatal
      });
  }, [user]);

  const toggleProvider = (id: TopicMonitor['providers'][number]) => {
    setSelectedProviders((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((p) => p !== id) : prev) : [...prev, id]
    );
  };

  const addMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = topic.trim();
    if (cleaned.length < 3) return;
    const item: TopicMonitor = {
      id: `mon_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      topic: cleaned,
      providers: selectedProviders,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    setMonitors((prev) => [item, ...prev]);
    setTopic('');
    if (user?.emailVerified) {
      try {
        await syncMonitorToFirestore(user, item);
        setSyncMessage('Monitor synced to your cloud account.');
      } catch {
        setSyncMessage('Saved locally (cloud sync failed).');
      }
    }
  };

  const removeMonitor = (id: string) => {
    setMonitors((prev) => prev.filter((m) => m.id !== id));
    setResultsByMonitor((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const checkNow = async (monitor: TopicMonitor) => {
    setCheckingId(monitor.id);
    setErrors((prev) => ({ ...prev, [monitor.id]: '' }));
    try {
      const res = await fetch('/api/academic/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: monitor.topic,
          providers: monitor.providers,
          limitPerProvider: 4,
          yearFrom: new Date().getFullYear() - 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Academic search failed.');
      const papers = (data.papers ?? []) as SourceItem[];
      setResultsByMonitor((prev) => ({ ...prev, [monitor.id]: papers.slice(0, 8) }));
      const updated: TopicMonitor = {
        ...monitor,
        lastCheckedAt: new Date().toISOString(),
        lastResultCount: papers.length,
      };
      setMonitors((prev) => prev.map((m) => (m.id === monitor.id ? updated : m)));
      if (user?.emailVerified) {
        syncMonitorToFirestore(user, updated).catch(() => {});
      }
    } catch (err) {
      setErrors((prev) => ({ ...prev, [monitor.id]: err instanceof Error ? err.message : 'Check failed.' }));
    } finally {
      setCheckingId(null);
    }
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Bell className="w-5 h-5 text-cyan-500" />
              Research Monitoring
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Track scholarly topics and pull real recent papers from arXiv, OpenAlex, Crossref, PubMed, and Semantic Scholar on demand.
            </p>
          </div>
          {syncMessage && <span className="text-xs text-emerald-600 dark:text-emerald-400">{syncMessage}</span>}
        </div>

        <div className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-400/35 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <strong>Manual on-demand checks:</strong> This app does not run an always-on background cron daemon or send automatic email alerts. Click <strong>Check Now</strong> on any topic to query live academic APIs.
            {!user?.emailVerified && ' Sign in with a verified email to sync topic lists across devices.'}
          </span>
        </div>

        <form onSubmit={addMonitor} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Retrieval-Augmented Generation evaluation benchmarks"
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/70 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
            />
            <button
              type="submit"
              className="btn-aurora inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Topic
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {PROVIDER_OPTIONS.map((p) => {
              const active = selectedProviders.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleProvider(p.id)}
                  className={`px-2.5 py-1 rounded-lg border transition-colors ${
                    active
                      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'border-slate-300/60 dark:border-slate-700/60 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </form>
      </section>

      {monitors.length === 0 ? (
        <section className="glass-card rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No monitored topics yet. Add a research topic above to check recent scholarly publications.
        </section>
      ) : (
        <div className="grid gap-4">
          {monitors.map((m) => {
            const papers = resultsByMonitor[m.id] ?? [];
            const busy = checkingId === m.id;
            return (
              <section key={m.id} className="glass-card rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{m.topic}</h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Providers: {m.providers.join(', ')}
                      {m.lastCheckedAt && ` · Last checked ${new Date(m.lastCheckedAt).toLocaleString()} (${m.lastResultCount ?? 0} found)`}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => checkNow(m)}
                      disabled={busy}
                      className="btn-aurora inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      Check Now
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartResearchWithPrompt(`Synthesize recent developments and open gaps in: ${m.topic}`)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300/70 dark:border-slate-700/70 glass-subtle text-xs font-medium hover:opacity-90"
                    >
                      Deep Research
                    </button>
                    <button
                      type="button"
                      onClick={() => removeMonitor(m.id)}
                      aria-label={`Remove ${m.topic}`}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {errors[m.id] && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{errors[m.id]}</p>
                )}

                {papers.length > 0 && (
                  <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
                    {papers.map((p) => (
                      <div key={p.id} className="p-3 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-1">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 line-clamp-2">{p.title}</div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate">{p.origin} · {p.year ?? 'n.d.'}</span>
                          {p.url && (
                            <a
                              href={p.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-cyan-700 dark:text-cyan-400 hover:underline shrink-0"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
