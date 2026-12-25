import React from 'react';
import { Shield } from 'lucide-react';
import { BRANDING } from '../config/branding';
import { BrandLogo } from './BrandLogo';
import { DeveloperCredit } from './DeveloperCredit';
import {
  AGENT_DEFINITIONS,
  type AgentId,
  type AppRoute,
  type GlassSettings,
  type ModelSettings,
  type ServerCapabilities,
  type ThemeMode,
  type TokenUsageRecord,
} from '../types';

interface SettingsPanelProps {
  settings: ModelSettings;
  onChange: (next: ModelSettings) => void;
  capabilities: ServerCapabilities | null;
  tokenUsage: TokenUsageRecord[];
  theme: ThemeMode;
  onThemeChange: (t: ThemeMode) => void;
  glass: GlassSettings;
  onGlassChange: (next: GlassSettings) => void;
  onNavigate?: (route: AppRoute) => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  onChange,
  capabilities,
  tokenUsage,
  theme,
  onThemeChange,
  glass,
  onGlassChange,
  onNavigate,
}) => {
  const models = capabilities?.supportedModels ?? [
    { id: 'gemini-helium', label: 'Gemini Helium (Default)', tier: 'standard' as const, purpose: 'General research', supportedThinkingLevels: ['minimal', 'low', 'medium', 'high'] },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', tier: 'standard' as const, purpose: 'Fast lightweight tasks', supportedThinkingLevels: ['minimal', 'low', 'medium', 'high'] },
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'standard' as const, purpose: 'Balanced agentic', supportedThinkingLevels: ['low', 'medium', 'high'] },
  ];

  const totalTokens = tokenUsage.reduce((s, t) => s + t.totalTokens, 0);
  const errorCount = tokenUsage.filter((t) => t.status === 'error').length;

  return (
    <div className="fluid-stage space-y-5">
      {/* Glassmorphism & Appearance Controls */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Glassmorphism &amp; Appearance</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Tune frosted backdrop blur (12px–24px), surface transparency (10%–85%), and light/dark/system themes. Saved locally on this device.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onGlassChange({ blurPx: 16, opacity: 0.18 })}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle text-slate-700 dark:text-slate-200 hover:opacity-90"
            >
              Reset Glass Defaults
            </button>
            {onNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('appearance')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle text-slate-700 dark:text-slate-200 hover:opacity-90"
                >
                  6 Dynamic Themes
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('account')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle text-slate-700 dark:text-slate-200 hover:opacity-90"
                >
                  Account Settings
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('security')}
                  className="btn-aurora inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg"
                >
                  <Shield className="w-3.5 h-3.5" />
                  Security &amp; Access
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 text-xs">
          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">Appearance Theme</label>
            <div className="flex gap-1 p-1 rounded-lg bg-slate-200/60 dark:bg-slate-800/70">
              {(['light', 'dark', 'system'] as ThemeMode[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onThemeChange(t)}
                  className={`flex-1 py-1.5 rounded-md capitalize font-medium ${
                    theme === t ? 'bg-white dark:bg-slate-900 shadow-xs text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="glass-blur-slider" className="font-medium text-slate-700 dark:text-slate-300">Backdrop Blur Intensity</label>
              <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-400">{glass.blurPx}px</span>
            </div>
            <input
              id="glass-blur-slider"
              type="range"
              min={12}
              max={24}
              step={1}
              value={glass.blurPx}
              onChange={(e) => onGlassChange({ ...glass, blurPx: Number(e.target.value) })}
              className="w-full accent-cyan-500 mt-1.5"
            />
            <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400 font-mono">
              <span>12px</span><span>16px</span><span>24px</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="glass-opacity-slider" className="font-medium text-slate-700 dark:text-slate-300">Surface Opacity</label>
              <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">{Math.round(glass.opacity * 100)}%</span>
            </div>
            <input
              id="glass-opacity-slider"
              type="range"
              min={0.1}
              max={0.85}
              step={0.02}
              value={glass.opacity}
              onChange={(e) => onGlassChange({ ...glass, opacity: Number(e.target.value) })}
              className="w-full accent-blue-600 mt-1.5"
            />
            <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400 font-mono">
              <span>Clear glass (10%)</span><span>3D Glass (18%)</span><span>Solid</span>
            </div>
          </div>
        </div>
      </section>

      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Model &amp; Platform Settings</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Configure supported Gemini models, reasoning depth, retries, and per-agent model overrides. Provider credentials are managed securely server-side in AI Studio Settings &gt; Secrets.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">Default Gemini Model</label>
            <select
              value={settings.defaultModel}
              onChange={(e) => onChange({ ...settings, defaultModel: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">Reasoning Depth (Thinking Level)</label>
            <select
              value={settings.thinkingLevel}
              onChange={(e) => onChange({ ...settings, thinkingLevel: e.target.value as ModelSettings['thinkingLevel'] })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="minimal">Minimal (Fastest)</option>
              <option value="low">Low</option>
              <option value="medium">Medium (Balanced)</option>
              <option value="high">High (Deep)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">Default Language</label>
            <select
              value={settings.defaultLanguage}
              onChange={(e) => onChange({ ...settings, defaultLanguage: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {['English', 'Telugu', 'Hindi', 'Spanish', 'French', 'German', 'Tamil', 'Japanese'].map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">Default Output Length</label>
            <select
              value={settings.defaultOutputLength}
              onChange={(e) => onChange({ ...settings, defaultOutputLength: e.target.value as ModelSettings['defaultOutputLength'] })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="short">Short</option>
              <option value="medium">Medium</option>
              <option value="long">Long</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">Max Bounded Retries ({settings.maxRetries})</label>
            <input
              type="range"
              min={0}
              max={3}
              value={settings.maxRetries}
              onChange={(e) => onChange({ ...settings, maxRetries: Number(e.target.value) })}
              className="w-full accent-indigo-600 mt-2"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">Appearance Theme</label>
            <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(['light', 'dark', 'system'] as ThemeMode[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onThemeChange(t)}
                  className={`flex-1 py-1.5 rounded-md capitalize font-medium ${
                    theme === t ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-slate-100' : 'text-slate-500'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Note: Gemini Helium and Gemini 4 models manage sampling internally and use <code className="font-mono">thinking_level</code> rather than deprecated temperature/top_p overrides.
        </p>
      </section>

      {/* Per-agent model overrides */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-sm font-semibold">Agent-Specific Model Routing</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {AGENT_DEFINITIONS.filter((a) => !['coordinator', 'nlp_analysis', 'data_analysis'].includes(a.id)).map((a) => (
            <div key={a.id} className="space-y-1">
              <label className="text-slate-600 dark:text-slate-400">{a.name}</label>
              <select
                value={settings.agentModels[a.id] ?? ''}
                onChange={(e) => {
                  const next = { ...settings.agentModels };
                  if (!e.target.value) delete next[a.id as AgentId];
                  else next[a.id as AgentId] = e.target.value;
                  onChange({ ...settings, agentModels: next });
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">Use Default ({settings.defaultModel})</option>
                {models.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
              </select>
            </div>
          ))}
        </div>
      </section>

      {/* Provider Quotas & Server Status */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Provider Availability & Genuine API Quotas</h2>
          <span className={`text-xs font-mono ${capabilities?.geminiConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
            Server Gemini key: {capabilities ? (capabilities.geminiConfigured ? 'Configured' : 'Not set') : 'Checking...'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70">
              <tr>
                <th className="px-3 py-2 text-left">Provider</th>
                <th className="px-3 py-2 text-left">Key Required</th>
                <th className="px-3 py-2 text-left">Public Quota / Rate-Limit Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <tr key="gemini">
                <td className="px-3 py-2 font-medium">Gemini API (Server Proxy)</td>
                <td className="px-3 py-2">Yes (AI Studio Secrets)</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">Free-tier limits apply per model; Gemini 4 Neon/Carbon require a billing-enabled key.</td>
              </tr>
              {(capabilities?.academicProviders ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2 font-medium">{p.name}</td>
                  <td className="px-3 py-2">{p.requiresKey ? 'Yes' : 'No (Public)'}</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{p.rateLimitNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Token Usage Ledger */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Observed Token Usage</h2>
          <div className="text-xs font-mono tabular-nums text-slate-500">
            {tokenUsage.length} calls · {totalTokens.toLocaleString()} total tokens · {errorCount} error(s)
          </div>
        </div>
        {tokenUsage.length === 0 ? (
          <p className="text-xs text-slate-500">Token usage entries appear here automatically after running research pipelines.</p>
        ) : (
          <div className="overflow-x-auto max-h-56">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70">
                <tr>
                  <th className="px-3 py-2 text-left">Time</th>
                  <th className="px-3 py-2 text-left">Feature</th>
                  <th className="px-3 py-2 text-left">Model</th>
                  <th className="px-3 py-2 text-right">Tokens</th>
                  <th className="px-3 py-2 text-right">Latency</th>
                  <th className="px-3 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {tokenUsage.slice(0, 20).map((t) => (
                  <tr key={t.id}>
                    <td className="px-3 py-1.5">{new Date(t.timestamp).toLocaleTimeString()}</td>
                    <td className="px-3 py-1.5 font-sans">{t.feature}</td>
                    <td className="px-3 py-1.5">{t.model}</td>
                    <td className="px-3 py-1.5 text-right">{t.totalTokens.toLocaleString()}</td>
                    <td className="px-3 py-1.5 text-right">{(t.elapsedMs / 1000).toFixed(1)}s</td>
                    <td className={`px-3 py-1.5 text-right ${t.status === 'ok' ? 'text-emerald-600' : 'text-rose-600'}`}>{t.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Official Project Identity & About Developer */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <BrandLogo variant="horizontal" size={38} showTagline />
          <DeveloperCredit size="sm" align="right" />
        </div>
        <div className="grid sm:grid-cols-2 gap-3 text-xs text-slate-700 dark:text-slate-300">
          <div className="glass-subtle rounded-xl p-3.5 space-y-1">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Official Project Identity</div>
            <div><strong>Application:</strong> {BRANDING.appName}</div>
            <div><strong>Title:</strong> {BRANDING.projectTitle}</div>
            <div><strong>Tagline:</strong> {BRANDING.tagline}</div>
          </div>
          <div className="glass-subtle rounded-xl p-3.5 space-y-1">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">About Developer</div>
            <div><strong>Developer:</strong> {BRANDING.developerName}</div>
            <div><strong>Category:</strong> {BRANDING.projectCategory}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">{BRANDING.copyrightLine()}</div>
          </div>
        </div>
      </section>
    </div>
  );
};
