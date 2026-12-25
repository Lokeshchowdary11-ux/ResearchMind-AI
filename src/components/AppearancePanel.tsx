import React, { useState } from 'react';
import {
  Box,
  Film,
  Maximize2,
  Minimize2,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  CINEMATIC_SCENES,
  DEFAULT_APPEARANCE,
  type AppearanceSettings,
  type BackgroundThemeId,
  type GraphicsQuality,
  type ThemeMode,
} from '../types';

interface AppearancePanelProps {
  appearance: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
  theme: ThemeMode;
  onThemeChange: (t: ThemeMode) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  currentPlayingSceneIndex?: number;
}

const LAB_3D_THEMES: Array<{ id: BackgroundThemeId; name: string; desc: string; swatch: string }> = [
  { id: 'lab_ai', name: 'Realistic AI Research Lab', desc: 'Glass lab walls, server racks, neural core & workstations.', swatch: 'from-slate-950 via-blue-900 to-cyan-900' },
  { id: 'lab_molecular', name: 'Molecular Laboratory', desc: 'Rotating DNA double-helix, glass cylinder & orbital atoms.', swatch: 'from-teal-950 via-cyan-900 to-slate-950' },
  { id: 'lab_supercomputer', name: 'AI Supercomputer Center', desc: 'Perspective rack corridor, optical conduits & LED arrays.', swatch: 'from-slate-950 via-indigo-950 to-sky-950' },
  { id: 'lab_holographic', name: 'Holographic Workspace', desc: 'Concentric holographic rings & floating neural lattice.', swatch: 'from-indigo-950 via-violet-900 to-cyan-950' },
  { id: 'lab_library', name: 'Academic Research Library', desc: 'Architectural shelves, rotunda columns & knowledge globe.', swatch: 'from-slate-900 via-slate-800 to-indigo-950' },
  { id: 'lab_space', name: 'Space Research Station', desc: 'Orbital observation ring, planetary limb & control deck.', swatch: 'from-black via-sky-950 to-purple-950' },
];

const CANVAS_2D_THEMES: Array<{ id: BackgroundThemeId; name: string; desc: string; swatch: string }> = [
  { id: 'neural', name: 'Neural Intelligence', desc: 'Deep navy, glowing cyan & purple neural nodes.', swatch: 'from-slate-950 via-blue-900 to-violet-900' },
  { id: 'scientific', name: 'Scientific Discovery', desc: 'Molecular double-helix structures & cyan glow.', swatch: 'from-teal-950 via-cyan-900 to-slate-950' },
  { id: 'data', name: 'Data Universe', desc: 'Animated digital waves & electric blue streams.', swatch: 'from-slate-950 via-sky-900 to-indigo-950' },
  { id: 'knowledge', name: 'Knowledge Network', desc: 'Interconnected entity hubs & graph clusters.', swatch: 'from-indigo-950 via-violet-900 to-slate-950' },
  { id: 'cosmic', name: 'Cosmic Research', desc: 'Subtle galaxies, stars & discovery particles.', swatch: 'from-black via-purple-950 to-sky-950' },
  { id: 'minimal', name: 'Minimal Research', desc: 'Calm academic light-mode geometric backdrop.', swatch: 'from-slate-100 via-sky-100 to-violet-100' },
];

export const AppearancePanel: React.FC<AppearancePanelProps> = ({
  appearance,
  onChange,
  theme,
  onThemeChange,
  isFullscreen = false,
  onToggleFullscreen,
  currentPlayingSceneIndex,
}) => {
  const [uploadError, setUploadError] = useState('');

  const handleCustomBg = (file: File | undefined) => {
    setUploadError('');
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError('Only PNG, JPEG, or WebP images are permitted.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setUploadError('Custom background image must be 4 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({ ...appearance, customBgDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const prefersReducedMotion =
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const staticFallbackReason = !appearance.videoEnabled
    ? ''
    : appearance.customBgDataUrl
      ? 'Custom background image is active. Remove it to restore cinematic video playback.'
      : appearance.batterySaver
        ? 'Battery saver mode is active — displaying a static high-resolution scene poster.'
        : appearance.performanceMode
          ? 'Performance mode is active — displaying a static high-resolution scene poster.'
          : appearance.reducedMotionOverride || prefersReducedMotion
            ? 'Reduced-motion preference is active — displaying a static high-resolution scene poster.'
            : !appearance.animationsEnabled
              ? 'Background animation is paused globally — displaying a static scene poster.'
              : '';

  const highlightedSceneIndex =
    appearance.videoEnabled && appearance.videoAutoRotate && typeof currentPlayingSceneIndex === 'number'
      ? currentPlayingSceneIndex
      : appearance.videoSceneIndex;

  const renderThemeCard = (t: { id: BackgroundThemeId; name: string; desc: string; swatch: string }, is3D: boolean) => {
    const active = !appearance.videoEnabled && appearance.backgroundTheme === t.id;
    return (
      <button
        key={t.id}
        type="button"
        onClick={() => {
          onChange({
            ...appearance,
            videoEnabled: false,
            backgroundTheme: t.id,
            ...(is3D ? { enable3D: true } : {}),
          });
          if (t.id === 'minimal') onThemeChange('light');
        }}
        className={`rounded-xl border p-3 text-left transition-all ${
          active
            ? 'border-cyan-400 ring-1 ring-cyan-400/60 glass-subtle'
            : 'border-slate-300/50 dark:border-slate-700/60 hover:border-cyan-400/50 glass-subtle'
        }`}
      >
        <div className={`h-14 rounded-lg bg-gradient-to-br ${t.swatch} mb-2.5 border border-white/15 relative overflow-hidden`}>
          {is3D && (
            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/50 text-[10px] font-mono text-cyan-300">
              3D
            </span>
          )}
        </div>
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{t.name}</div>
        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{t.desc}</div>
      </button>
    );
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Film className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
              Cinematic Research Background Video
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 max-w-2xl">
              Seamless looping silent 8-scene scientific backdrop (97.5s continuous H.264 stream) across the authenticated workspace. Sign-in, registration, and verification pages keep their dedicated backgrounds unchanged.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle whitespace-nowrap"
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Mode'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onChange({ ...DEFAULT_APPEARANCE });
                onThemeChange('dark');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset to Default
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-center text-xs">
          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-300/60 dark:border-slate-700/70 glass-subtle cursor-pointer">
            <span className="font-medium text-slate-800 dark:text-slate-200">Cinematic Video Background</span>
            <input
              type="checkbox"
              checked={appearance.videoEnabled}
              onChange={(e) => onChange({ ...appearance, videoEnabled: e.target.checked })}
              className="rounded border-slate-300 accent-cyan-500"
            />
          </label>

          <button
            type="button"
            disabled={!appearance.videoEnabled || Boolean(staticFallbackReason)}
            onClick={() => onChange({ ...appearance, videoPaused: !appearance.videoPaused })}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300/60 dark:border-slate-700/70 glass-subtle font-medium text-slate-800 dark:text-slate-200 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {appearance.videoPaused ? <Play className="w-3.5 h-3.5 text-cyan-500" /> : <Pause className="w-3.5 h-3.5 text-cyan-500" />}
            {appearance.videoPaused ? 'Resume Video' : 'Pause Video'}
          </button>

          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-300/60 dark:border-slate-700/70 glass-subtle cursor-pointer">
            <span className="font-medium text-slate-800 dark:text-slate-200">Auto Scene Rotation</span>
            <input
              type="checkbox"
              checked={appearance.videoAutoRotate}
              onChange={(e) => {
                const autoRotate = e.target.checked;
                onChange({
                  ...appearance,
                  videoAutoRotate: autoRotate,
                  ...(!autoRotate && typeof currentPlayingSceneIndex === 'number'
                    ? { videoSceneIndex: currentPlayingSceneIndex }
                    : {}),
                });
              }}
              className="rounded border-slate-300 accent-cyan-500"
            />
          </label>

          <div className="space-y-1 px-3.5 py-2 rounded-xl border border-slate-300/60 dark:border-slate-700/70 glass-subtle">
            <div className="flex justify-between">
              <label htmlFor="video-speed-slider" className="font-medium text-slate-700 dark:text-slate-300">
                Playback Speed
              </label>
              <span className="font-mono tabular-nums text-cyan-600 dark:text-cyan-400">
                {appearance.videoPlaybackRate.toFixed(2)}×
              </span>
            </div>
            <input
              id="video-speed-slider"
              type="range"
              min={0.25}
              max={2}
              step={0.05}
              value={appearance.videoPlaybackRate}
              onChange={(e) => onChange({ ...appearance, videoPlaybackRate: Number(e.target.value) })}
              className="w-full accent-cyan-500"
            />
          </div>
        </div>

        {staticFallbackReason && (
          <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3.5 py-2">
            {staticFallbackReason}
          </p>
        )}

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Select Individual Scene (8 Environments)
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              {appearance.videoEnabled
                ? appearance.videoAutoRotate
                  ? 'Rotating continuously across all 8 scenes'
                  : `Looping Scene ${appearance.videoSceneIndex + 1}`
                : 'Click any scene to re-enable video'}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {CINEMATIC_SCENES.map((scene) => {
              const isSelected = appearance.videoEnabled && highlightedSceneIndex === scene.index;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...appearance,
                      videoEnabled: true,
                      videoSceneIndex: scene.index,
                    })
                  }
                  className={`group rounded-xl border overflow-hidden text-left transition-all glass-subtle ${
                    isSelected
                      ? 'border-cyan-400 ring-1 ring-cyan-400/70'
                      : 'border-slate-300/50 dark:border-slate-700/60 hover:border-cyan-400/60'
                  }`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                    <img
                      src={scene.poster}
                      alt={scene.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
                    <span className="absolute bottom-1.5 left-2 text-[10px] font-mono text-slate-200/95">
                      Scene {scene.index + 1}
                    </span>
                    {isSelected && (
                      <span className="absolute top-1.5 right-2 text-[10px] font-semibold uppercase tracking-wider text-cyan-300 drop-shadow">
                        {appearance.videoAutoRotate ? 'Active' : 'Locked'}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {scene.title}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-1 mt-0.5">
                      {scene.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Palette className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            Alternative 3D &amp; 2D Research Environments
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Selecting a Three.js 3D laboratory or lightweight 2D canvas switches off the background video. You can switch back to the video above anytime.
          </p>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Box className="w-4 h-4 text-cyan-500" />
            Realistic 3D Research Laboratories (Three.js PBR)
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {LAB_3D_THEMES.map((t) => renderThemeCard(t, true))}
          </div>
        </div>

        <div className="space-y-2.5 pt-2">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Lightweight 2D Dynamic Themes (Low-Power &amp; Minimal)
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {CANVAS_2D_THEMES.map((t) => renderThemeCard(t, false))}
          </div>
        </div>
      </section>

      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-5 text-xs">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">3D Graphics, Lighting &amp; Glass Controls</h2>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">Color Mode</label>
            <div className="flex gap-1 p-1 rounded-lg bg-slate-200/60 dark:bg-slate-800/70">
              {(['light', 'dark', 'system'] as ThemeMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onThemeChange(m)}
                  className={`flex-1 py-1.5 rounded-md capitalize font-medium ${
                    theme === m ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">3D Graphics Quality</label>
            <select
              value={appearance.graphicsQuality}
              onChange={(e) => onChange({ ...appearance, graphicsQuality: e.target.value as GraphicsQuality })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80"
            >
              <option value="auto">Auto (Recommended)</option>
              <option value="low">Low (0.75× res, no shadows)</option>
              <option value="medium">Medium (1.0× res)</option>
              <option value="high">High (1.5× res, shadows)</option>
              <option value="ultra">Ultra (2.0× res, full PBR)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label className="font-medium text-slate-700 dark:text-slate-300">Backdrop Blur</label>
              <span className="font-mono tabular-nums text-cyan-600 dark:text-cyan-400">{appearance.blurPx}px</span>
            </div>
            <input type="range" min={12} max={24} step={1} value={appearance.blurPx} onChange={(e) => onChange({ ...appearance, blurPx: Number(e.target.value) })} className="w-full accent-cyan-500" />
            <div className="flex justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
              <span>12px</span><span>16px</span><span>24px</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label className="font-medium text-slate-700 dark:text-slate-300">Glass Opacity</label>
              <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">{Math.round(appearance.opacity * 100)}%</span>
            </div>
            <input type="range" min={0.1} max={0.85} step={0.02} value={appearance.opacity} onChange={(e) => onChange({ ...appearance, opacity: Number(e.target.value) })} className="w-full accent-blue-500" />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                { label: 'Crystal 14%', blurPx: 14, opacity: 0.14 },
                { label: '3D Glass 18%', blurPx: 16, opacity: 0.18 },
                { label: 'Frosted 34%', blurPx: 18, opacity: 0.34 },
                { label: 'Readable 56%', blurPx: 20, opacity: 0.56 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onChange({ ...appearance, blurPx: preset.blurPx, opacity: preset.opacity, glassVersion: 2 })}
                  className={`px-2 py-0.5 rounded-lg text-[10.5px] font-medium border transition-colors ${
                    Math.abs(appearance.opacity - preset.opacity) < 0.025
                      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-800 dark:text-cyan-200'
                      : 'border-white/25 dark:border-white/15 glass-subtle text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label className="font-medium text-slate-700 dark:text-slate-300">Reflection Intensity (3D)</label>
              <span className="font-mono tabular-nums">{appearance.reflectionIntensity.toFixed(2)}</span>
            </div>
            <input type="range" min={0.1} max={1.5} step={0.05} value={appearance.reflectionIntensity} onChange={(e) => onChange({ ...appearance, reflectionIntensity: Number(e.target.value) })} className="w-full accent-cyan-500" />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label className="font-medium text-slate-700 dark:text-slate-300">Lighting Intensity (3D)</label>
              <span className="font-mono tabular-nums">{appearance.lightingIntensity.toFixed(2)}</span>
            </div>
            <input type="range" min={0.3} max={1.6} step={0.05} value={appearance.lightingIntensity} onChange={(e) => onChange({ ...appearance, lightingIntensity: Number(e.target.value) })} className="w-full accent-violet-500" />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label className="font-medium text-slate-700 dark:text-slate-300">Particle Density</label>
              <span className="font-mono tabular-nums">{appearance.particleDensity}%</span>
            </div>
            <input type="range" min={10} max={100} step={5} value={appearance.particleDensity} onChange={(e) => onChange({ ...appearance, particleDensity: Number(e.target.value) })} className="w-full accent-cyan-500" />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label className="font-medium text-slate-700 dark:text-slate-300">Animation Speed</label>
              <span className="font-mono tabular-nums">{appearance.animationSpeed.toFixed(1)}×</span>
            </div>
            <input type="range" min={0.2} max={2} step={0.1} value={appearance.animationSpeed} onChange={(e) => onChange({ ...appearance, animationSpeed: Number(e.target.value) })} className="w-full accent-violet-500" />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label className="font-medium text-slate-700 dark:text-slate-300">Background Brightness</label>
              <span className="font-mono tabular-nums">{Math.round(appearance.brightness * 100)}%</span>
            </div>
            <input type="range" min={0.5} max={1.3} step={0.05} value={appearance.brightness} onChange={(e) => onChange({ ...appearance, brightness: Number(e.target.value) })} className="w-full accent-cyan-500" />
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-slate-700 dark:text-slate-300">Accent Lighting Color</label>
            <div className="flex items-center gap-2">
              {['#06b6d4', '#3b82f6', '#8b5cf6', '#14b8a6', '#6366f1'].map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Accent ${hex}`}
                  onClick={() => onChange({ ...appearance, accentColor: hex })}
                  className={`w-7 h-7 rounded-lg border-2 ${appearance.accentColor === hex ? 'border-white scale-110' : 'border-transparent'}`}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <input
                type="color"
                value={appearance.accentColor}
                onChange={(e) => onChange({ ...appearance, accentColor: e.target.value })}
                className="w-7 h-7 rounded cursor-pointer bg-transparent"
              />
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-200/50 dark:border-slate-800/60">
          {(
            [
              ['enable3D', 'Enable 3D WebGL environments'],
              ['cameraMovement', 'Subtle 3D camera movement'],
              ['animationsEnabled', 'Enable background animation'],
              ['autoContextBg', 'Auto context-aware theme switching'],
              ['mouseInteraction', 'Mouse parallax & ambient lighting'],
              ['batterySaver', 'Battery saver (static poster / 2D fallback)'],
              ['performanceMode', 'Performance mode (lower CPU/GPU use)'],
              ['reducedMotionOverride', 'Force reduced-motion static backdrop'],
              ['glowBorders', 'Subtle glowing card borders'],
            ] as Array<[keyof AppearanceSettings, string]>
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(appearance[key])}
                onChange={(e) => onChange({ ...appearance, [key]: e.target.checked })}
                className="rounded border-slate-300 accent-cyan-500"
              />
              {label}
            </label>
          ))}
        </div>

        <div className="pt-3 border-t border-slate-200/50 dark:border-slate-800/60 flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle cursor-pointer font-medium">
            <Upload className="w-3.5 h-3.5" /> Upload Custom Background (PNG/JPG/WebP ≤ 4MB)
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => handleCustomBg(e.target.files?.[0])} />
          </label>
          {appearance.customBgDataUrl && (
            <button
              type="button"
              onClick={() => onChange({ ...appearance, customBgDataUrl: undefined })}
              className="text-rose-600 dark:text-rose-400 hover:underline font-medium"
            >
              Remove Custom Background
            </button>
          )}
          {uploadError && <span className="text-rose-600 dark:text-rose-400">{uploadError}</span>}
        </div>
      </section>
    </div>
  );
};
