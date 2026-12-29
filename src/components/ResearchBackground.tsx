import React, { Suspense, useEffect, useRef, useState } from 'react';
import {
  CINEMATIC_SCENES,
  CINEMATIC_VIDEO_SRC,
  THREE_D_THEMES,
  type AppRoute,
  type AppearanceSettings,
  type BackgroundThemeId,
} from '../types';
import { lazyNamed } from '../lib/lazyRetry';

const ResearchLab3D = lazyNamed(() => import('./ResearchLab3D'), 'ResearchLab3D');

interface ResearchBackgroundProps {
  appearance: AppearanceSettings;
  activeRoute: AppRoute;
  isDark: boolean;
  isAgentActive?: boolean;
  onActiveSceneChange?: (sceneIndex: number) => void;
}

interface NodePt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  sym?: string;
}

const MATH_SYMBOLS = ['∑', 'λ', 'Δ', '∇', 'π', 'σ', '∞', 'θ', 'μ', '∫'];
const NLP_TOKENS = ['BERT', 'RAG', 'TF-IDF', 'NER', 'LLM', 'BM25', 'NLP', 'F1', 'MRR', 'cos(θ)'];

function resolveContextTheme(base: BackgroundThemeId, route: AppRoute, auto: boolean): BackgroundThemeId {
  if (!auto) return base;
  const is3D = THREE_D_THEMES.includes(base);
  switch (route) {
    case 'academic':
    case 'gaps':
    case 'slr':
    case 'hypothesis':
      return is3D ? 'lab_molecular' : 'scientific';
    case 'nlp':
    case 'analytics':
    case 'evaluation':
    case 'playground':
    case 'stats':
    case 'equations':
    case 'trends':
      return is3D ? 'lab_supercomputer' : 'data';
    case 'graph':
    case 'rag':
    case 'citations':
    case 'journals':
    case 'datasets':
      return is3D ? 'lab_holographic' : 'knowledge';
    case 'debate':
    case 'slides':
    case 'poster':
    case 'study':
    case 'viva':
      return is3D ? 'lab_space' : 'cosmic';
    case 'docs':
    case 'paper':
    case 'methodology':
    case 'supervisor':
    case 'ethics':
      return base === 'minimal' ? 'minimal' : is3D ? 'lab_library' : 'neural';
    default:
      return base;
  }
}

export const ResearchBackground: React.FC<ResearchBackgroundProps> = ({
  appearance,
  activeRoute,
  isDark,
  isAgentActive = false,
  onActiveSceneChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const parallaxRef = useRef<HTMLDivElement | null>(null);
  const mouseRef = useRef({ x: 0.5, y: 0.5, active: false });
  const prevSceneIdxRef = useRef<number>(appearance.videoSceneIndex ?? 0);
  const lastReportedSceneRef = useRef<number>(-1);
  const onActiveSceneChangeRef = useRef(onActiveSceneChange);
  onActiveSceneChangeRef.current = onActiveSceneChange;

  const [fallback2D, setFallback2D] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [prefersReducedMedia, setPrefersReducedMedia] = useState<boolean>(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMedia(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const clampedSceneIndex = Math.max(
    0,
    Math.min(CINEMATIC_SCENES.length - 1, Math.round(appearance.videoSceneIndex ?? 0))
  );
  const activeScene = CINEMATIC_SCENES[clampedSceneIndex] ?? CINEMATIC_SCENES[0];
  const videoAllowed =
    Boolean(appearance.videoEnabled) &&
    !appearance.customBgDataUrl &&
    !appearance.batterySaver &&
    !appearance.performanceMode &&
    !appearance.reducedMotionOverride &&
    !prefersReducedMedia &&
    appearance.animationsEnabled &&
    !videoError;

  const wantsStaticPoster =
    Boolean(appearance.videoEnabled) &&
    !appearance.customBgDataUrl &&
    !videoAllowed;

  const resolvedTheme = resolveContextTheme(appearance.backgroundTheme, activeRoute, appearance.autoContextBg);
  const wants3D =
    !videoAllowed &&
    !wantsStaticPoster &&
    THREE_D_THEMES.includes(resolvedTheme) &&
    appearance.enable3D &&
    !appearance.batterySaver &&
    !appearance.performanceMode &&
    !appearance.reducedMotionOverride &&
    !fallback2D &&
    !appearance.customBgDataUrl;

  const themeId: BackgroundThemeId = wants3D
    ? resolvedTheme
    : THREE_D_THEMES.includes(resolvedTheme)
      ? resolvedTheme === 'lab_molecular'
        ? 'scientific'
        : resolvedTheme === 'lab_supercomputer'
          ? 'data'
          : resolvedTheme === 'lab_holographic'
            ? 'knowledge'
            : resolvedTheme === 'lab_space'
              ? 'cosmic'
              : 'neural'
      : resolvedTheme;

  useEffect(() => {
    setFallback2D(false);
  }, [appearance.backgroundTheme, appearance.enable3D]);

  useEffect(() => {
    if (appearance.videoEnabled) {
      setVideoError(false);
    }
  }, [appearance.videoEnabled]);

  // Synchronize video playback rate, pause/resume, tab visibility, and unmount cleanup
  useEffect(() => {
    if (!videoAllowed) {
      setVideoReady(false);
      return;
    }
    const video = videoRef.current;
    if (!video) return;

    const rate = Math.min(2.0, Math.max(0.25, Number(appearance.videoPlaybackRate) || 1.0));
    video.playbackRate = rate;

    const syncPlayState = () => {
      if (appearance.videoPaused || document.hidden) {
        video.pause();
      } else {
        const p = video.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            // Autoplay may be deferred until interaction in strict browsers; poster remains visible.
          });
        }
      }
    };

    syncPlayState();
    document.addEventListener('visibilitychange', syncPlayState);

    return () => {
      document.removeEventListener('visibilitychange', syncPlayState);
    };
  }, [videoAllowed, appearance.videoPaused, appearance.videoPlaybackRate]);

  // Release video decoder resources when video layer unmounts or is disabled
  useEffect(() => {
    if (!videoAllowed) return;
    const video = videoRef.current;
    return () => {
      if (!video) return;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [videoAllowed]);

  // Seek immediately when the user chooses a scene
  useEffect(() => {
    if (!videoAllowed) {
      prevSceneIdxRef.current = clampedSceneIndex;
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    if (prevSceneIdxRef.current !== clampedSceneIndex || !appearance.videoAutoRotate) {
      const target = CINEMATIC_SCENES[clampedSceneIndex]?.startSec ?? 0;
      const seekNow = () => {
        try {
          if (Math.abs(video.currentTime - target) > 0.6 || prevSceneIdxRef.current !== clampedSceneIndex) {
            video.currentTime = target;
          }
        } catch {
          // ignore if metadata not yet loaded
        }
      };
      if (video.readyState >= 1) {
        seekNow();
      } else {
        video.addEventListener('loadedmetadata', seekNow, { once: true });
      }
    }
    prevSceneIdxRef.current = clampedSceneIndex;
  }, [videoAllowed, clampedSceneIndex, appearance.videoAutoRotate]);

  useEffect(() => {
    if (!appearance.mouseInteraction || wants3D || videoAllowed || wantsStaticPoster) return;
    const onMove = (e: PointerEvent) => {
      mouseRef.current = {
        x: e.clientX / Math.max(1, window.innerWidth),
        y: e.clientY / Math.max(1, window.innerHeight),
        active: true,
      };
    };
    const onLeave = () => {
      mouseRef.current.active = false;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, [appearance.mouseInteraction, wants3D, videoAllowed, wantsStaticPoster]);

  useEffect(() => {
    if (videoAllowed || wantsStaticPoster || wants3D || themeId === 'minimal') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      appearance.reducedMotionOverride ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimate = appearance.animationsEnabled && !prefersReduced;

    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const densityScale = appearance.performanceMode ? 0.45 : 1;
    const baseCount = Math.round(((appearance.particleDensity / 100) * 68 + 14) * densityScale);
    const nodeCount = Math.max(12, Math.min(84, baseCount));
    const symbols = activeRoute === 'nlp' ? NLP_TOKENS : MATH_SYMBOLS;

    const nodes: NodePt[] = Array.from({ length: nodeCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45,
      r: 1.4 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      sym: i % 8 === 0 ? symbols[i % symbols.length] : undefined,
    }));

    const isLightMinimal = themeId === 'minimal' || !isDark;
    const primary = appearance.accentColor || '#06b6d4';
    const secondary = themeId === 'scientific' ? '#14b8a6' : activeRoute === 'debate' ? '#f43f5e' : '#8b5cf6';

    let tick = 0;
    let hidden = document.hidden;
    const onVisibility = () => {
      hidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibility);

    const render = () => {
      if (!hidden) {
        tick += 0.012 * appearance.animationSpeed * (isAgentActive ? 1.55 : 1);
        ctx.clearRect(0, 0, width, height);

        const mx = mouseRef.current.x * width;
        const my = mouseRef.current.y * height;

        // Subtle route-specific background overlays
        if (activeRoute === 'security' || activeRoute === 'diagnostics') {
          ctx.strokeStyle = isLightMinimal ? 'rgba(15, 23, 42, 0.05)' : 'rgba(34, 211, 238, 0.07)';
          ctx.lineWidth = 1;
          const step = 48;
          for (let x = 0; x < width; x += step) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
          }
          for (let y = 0; y < height; y += step) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
          }
        }

        // Theme-specific layers
        if (themeId === 'data') {
          ctx.lineWidth = 1.4;
          for (let w = 0; w < 3; w++) {
            ctx.beginPath();
            ctx.strokeStyle = isLightMinimal
              ? `rgba(37, 99, 235, ${0.09 + w * 0.03})`
              : `rgba(56, 189, 248, ${0.12 + w * 0.05})`;
            for (let x = 0; x <= width; x += 24) {
              const y = height * (0.28 + w * 0.22) + Math.sin(x * 0.005 + tick * 1.4 + w) * (26 + w * 10);
              if (x === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
        }

        if (activeRoute === 'debate') {
          ctx.lineWidth = 1.6;
          for (let side = 0; side < 2; side++) {
            ctx.beginPath();
            ctx.strokeStyle = side === 0 ? 'rgba(34, 211, 238, 0.16)' : 'rgba(167, 139, 250, 0.16)';
            for (let x = 0; x <= width; x += 20) {
              const y = height * 0.5 + Math.sin(x * 0.007 + tick * (side === 0 ? 1.5 : -1.5)) * (58 + side * 14);
              if (x === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
        }

        if (activeRoute === 'voice') {
          ctx.lineWidth = 1.5;
          for (let ring = 1; ring <= 4; ring++) {
            ctx.beginPath();
            ctx.strokeStyle = isLightMinimal
              ? `rgba(37, 99, 235, ${0.08 - ring * 0.014})`
              : `rgba(34, 211, 238, ${0.14 - ring * 0.025})`;
            const baseR = 80 + ring * 58 + Math.sin(tick * 2.2 + ring) * 10;
            ctx.arc(width * 0.5, height * 0.5, baseR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        if (themeId === 'scientific') {
          ctx.strokeStyle = isLightMinimal ? 'rgba(13, 148, 136, 0.12)' : 'rgba(45, 212, 191, 0.14)';
          ctx.lineWidth = 1.2;
          const cx = width * 0.78;
          for (let y = 0; y < height; y += 34) {
            const x1 = cx + Math.sin(y * 0.018 + tick * 1.2) * 54;
            const x2 = cx - Math.sin(y * 0.018 + tick * 1.2) * 54;
            ctx.beginPath();
            ctx.moveTo(x1, y);
            ctx.lineTo(x2, y);
            ctx.stroke();
            ctx.fillStyle = isLightMinimal ? 'rgba(13, 148, 136, 0.25)' : 'rgba(45, 212, 191, 0.35)';
            ctx.beginPath();
            ctx.arc(x1, y, 2.5, 0, Math.PI * 2);
            ctx.arc(x2, y, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Nodes & Connections
        const maxDist = themeId === 'knowledge' ? 165 : themeId === 'cosmic' ? 0 : themeId === 'minimal' ? 110 : 140;
        const speedMul = shouldAnimate ? appearance.animationSpeed * (isAgentActive ? 1.55 : 1) : 0;

        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          n.x += n.vx * speedMul;
          n.y += n.vy * speedMul;
          if (n.x < 0 || n.x > width) n.vx *= -1;
          if (n.y < 0 || n.y > height) n.vy *= -1;

          // Parallax offset toward cursor
          let px = n.x;
          let py = n.y;
          if (appearance.mouseInteraction && mouseRef.current.active) {
            px += (mx - width * 0.5) * 0.015;
            py += (my - height * 0.5) * 0.015;
          }

          if (maxDist > 0) {
            for (let j = i + 1; j < nodes.length; j++) {
              const m = nodes[j];
              const d = Math.hypot(n.x - m.x, n.y - m.y);
              if (d < maxDist) {
                const alpha = (1 - d / maxDist) * (isLightMinimal ? 0.14 : 0.26);
                ctx.strokeStyle = themeId === 'scientific'
                  ? `rgba(20, 184, 166, ${alpha})`
                  : themeId === 'knowledge'
                  ? `rgba(139, 92, 246, ${alpha})`
                  : `rgba(56, 189, 248, ${alpha})`;
                ctx.lineWidth = themeId === 'knowledge' ? 1.15 : 0.85;
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(m.x, m.y);
                ctx.stroke();
              }
            }
          }

          const pulse = 0.72 + Math.sin(tick * 1.8 + n.phase) * 0.28;
          ctx.fillStyle = isLightMinimal
            ? `rgba(37, 99, 235, ${0.28 * pulse})`
            : i % 3 === 0
            ? primary
            : i % 3 === 1
            ? secondary
            : 'rgba(226, 232, 240, 0.75)';
          ctx.globalAlpha = themeId === 'cosmic' ? 0.65 * pulse : isLightMinimal ? 0.45 : 0.72 * pulse;
          ctx.beginPath();
          ctx.arc(px, py, themeId === 'cosmic' ? n.r * 0.85 : n.r, 0, Math.PI * 2);
          ctx.fill();

          if (n.sym && !appearance.performanceMode && themeId !== 'cosmic') {
            ctx.globalAlpha = isLightMinimal ? 0.14 : 0.16;
            ctx.font = activeRoute === 'nlp' ? '600 10px "JetBrains Mono", monospace' : '500 13px "JetBrains Mono", monospace';
            ctx.fillText(n.sym, px + 8, py - 6);
          }
          ctx.globalAlpha = 1;
        }

        // Cursor-reactive ambient glow
        if (appearance.mouseInteraction && mouseRef.current.active && !isLightMinimal) {
          const grad = ctx.createRadialGradient(mx, my, 0, mx, my, 240);
          grad.addColorStop(0, 'rgba(34, 211, 238, 0.11)');
          grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height);
        }
      }

      if (shouldAnimate) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    themeId,
    activeRoute,
    isDark,
    isAgentActive,
    appearance.animationsEnabled,
    appearance.particleDensity,
    appearance.animationSpeed,
    appearance.mouseInteraction,
    appearance.performanceMode,
    appearance.reducedMotionOverride,
    appearance.accentColor,
    wants3D,
    videoAllowed,
    wantsStaticPoster,
  ]);

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    const t = video.currentTime;
    if (!appearance.videoAutoRotate) {
      if (t >= activeScene.endSec || t < activeScene.startSec - 0.5) {
        video.currentTime = activeScene.startSec;
      }
      if (lastReportedSceneRef.current !== activeScene.index) {
        lastReportedSceneRef.current = activeScene.index;
        onActiveSceneChangeRef.current?.(activeScene.index);
      }
      return;
    }
    const idx = Math.floor(t / 12) % CINEMATIC_SCENES.length;
    if (idx !== lastReportedSceneRef.current) {
      lastReportedSceneRef.current = idx;
      onActiveSceneChangeRef.current?.(idx);
    }
  };

  useEffect(() => {
    const el = parallaxRef.current;
    if (!el || !videoAllowed) return;
    const parallaxEnabled =
      appearance.mouseInteraction &&
      appearance.animationsEnabled &&
      !appearance.performanceMode &&
      !appearance.batterySaver &&
      !appearance.reducedMotionOverride &&
      !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

    if (!parallaxEnabled) {
      el.style.transform = 'scale(1.03) translate3d(0px, 0px, 0px)';
      return;
    }

    let rafId = 0;
    let curX = 0;
    let curY = 0;
    let targetX = 0;
    let targetY = 0;
    let running = true;

    const onMove = (e: PointerEvent) => {
      targetX = ((e.clientX / Math.max(1, window.innerWidth)) - 0.5) * -18;
      targetY = ((e.clientY / Math.max(1, window.innerHeight)) - 0.5) * -14;
    };

    const tick = () => {
      if (!running) return;
      curX += (targetX - curX) * 0.06;
      curY += (targetY - curY) * 0.06;
      el.style.transform = `scale(1.04) translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0px)`;
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    rafId = window.requestAnimationFrame(tick);
    return () => {
      running = false;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
    };
  }, [
    videoAllowed,
    appearance.mouseInteraction,
    appearance.animationsEnabled,
    appearance.performanceMode,
    appearance.batterySaver,
    appearance.reducedMotionOverride,
  ]);

  if (videoAllowed) {
    const scrimStyle: React.CSSProperties = isDark
      ? {
          background:
            'radial-gradient(ellipse 95% 80% at 50% 45%, rgba(4, 10, 26, 0.06) 0%, rgba(2, 6, 20, 0.28) 100%), radial-gradient(ellipse 55% 45% at 10% 12%, rgba(6, 182, 212, 0.1) 0%, transparent 70%), radial-gradient(ellipse 55% 45% at 90% 88%, rgba(139, 92, 246, 0.12) 0%, transparent 70%)',
        }
      : {
          background:
            'linear-gradient(180deg, rgba(226, 236, 250, 0.24) 0%, rgba(226, 236, 250, 0.14) 50%, rgba(233, 229, 252, 0.26) 100%), radial-gradient(ellipse 55% 45% at 12% 10%, rgba(6, 182, 212, 0.12) 0%, transparent 70%)',
        };

    return (
      <div
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
        style={{ backgroundColor: isDark ? '#040814' : '#dce7f7' }}
        aria-hidden="true"
      >
        <div
          ref={parallaxRef}
          className="absolute inset-0 will-change-transform"
          style={{ transform: 'scale(1.03) translate3d(0px, 0px, 0px)' }}
        >
          <img
            src={activeScene.poster}
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
            style={{
              filter: `brightness(${appearance.brightness})`,
            }}
          />
          <video
            ref={videoRef}
            src={CINEMATIC_VIDEO_SRC}
            poster={activeScene.poster}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            disablePictureInPicture
            disableRemotePlayback
            onLoadedMetadata={() => {
              const video = videoRef.current;
              if (!video) return;
              video.playbackRate = Math.min(2.0, Math.max(0.25, Number(appearance.videoPlaybackRate) || 1.0));
              if (clampedSceneIndex > 0) {
                try {
                  video.currentTime = activeScene.startSec;
                } catch {
                  // ignore seek error before buffer ready
                }
              }
            }}
            onCanPlay={() => setVideoReady(true)}
            onLoadedData={() => setVideoReady(true)}
            onTimeUpdate={handleVideoTimeUpdate}
            onError={() => setVideoError(true)}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${
              videoReady ? 'opacity-100' : 'opacity-0'
            }`}
            style={{
              filter: `brightness(${appearance.brightness})`,
            }}
          />
        </div>
        <div className="absolute inset-0 transition-[background] duration-500" style={scrimStyle} />
      </div>
    );
  }

  if (wantsStaticPoster) {
    const scrimStyle: React.CSSProperties = isDark
      ? {
          background:
            'radial-gradient(ellipse 95% 80% at 50% 45%, rgba(4, 10, 26, 0.08) 0%, rgba(2, 6, 20, 0.3) 100%)',
        }
      : {
          background:
            'linear-gradient(180deg, rgba(226, 236, 250, 0.28) 0%, rgba(226, 236, 250, 0.18) 100%)',
        };
    return (
      <div
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
        style={{ backgroundColor: isDark ? '#040814' : '#dce7f7' }}
        aria-hidden="true"
      >
        <img
          src={activeScene.poster}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
          style={{
            filter: `brightness(${appearance.brightness})`,
          }}
        />
        <div className="absolute inset-0 transition-[background] duration-500" style={scrimStyle} />
      </div>
    );
  }

  if (wants3D) {
    return (
      <Suspense fallback={null}>
        <ResearchLab3D
          themeId={resolvedTheme}
          appearance={appearance}
          isDark={isDark}
          isAgentActive={isAgentActive}
          onFallbackTo2D={() => setFallback2D(true)}
        />
      </Suspense>
    );
  }

  const bgGradient = (() => {
    if (themeId === 'minimal') {
      return isDark ? '#0d1524' : '#f4f6fa';
    }
    if (!isDark) {
      return 'linear-gradient(135deg, #f4f7fc 0%, #e7eef9 48%, #ede9fe 100%)';
    }
    switch (themeId) {
      case 'scientific':
        return 'radial-gradient(ellipse 80% 60% at 18% 18%, rgba(20,184,166,0.22), transparent 60%), radial-gradient(ellipse 70% 55% at 85% 25%, rgba(6,182,212,0.18), transparent 58%), linear-gradient(160deg, #021218 0%, #061826 52%, #0a1026 100%)';
      case 'data':
        return 'radial-gradient(ellipse 80% 60% at 20% 20%, rgba(37,99,235,0.26), transparent 60%), radial-gradient(ellipse 70% 55% at 80% 80%, rgba(6,182,212,0.22), transparent 58%), linear-gradient(160deg, #020817 0%, #06132c 55%, #090e24 100%)';
      case 'knowledge':
        return 'radial-gradient(ellipse 75% 60% at 50% 15%, rgba(139,92,246,0.24), transparent 60%), radial-gradient(ellipse 70% 55% at 20% 80%, rgba(59,130,246,0.20), transparent 58%), linear-gradient(160deg, #070516 0%, #0d0f2a 55%, #091326 100%)';
      case 'cosmic':
        return 'radial-gradient(ellipse 80% 50% at 75% 20%, rgba(168,85,247,0.24), transparent 55%), radial-gradient(ellipse 65% 55% at 15% 75%, rgba(14,165,233,0.18), transparent 58%), linear-gradient(165deg, #03010a 0%, #090521 55%, #020b1b 100%)';
      default: // neural
        return 'radial-gradient(ellipse 80% 60% at 12% 12%, rgba(59,130,246,0.25), transparent 58%), radial-gradient(ellipse 70% 55% at 88% 18%, rgba(6,182,212,0.19), transparent 55%), radial-gradient(ellipse 75% 60% at 52% 92%, rgba(139,92,246,0.23), transparent 58%), linear-gradient(160deg, #040816 0%, #070f24 55%, #0b0a20 100%)';
    }
  })();

  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden transition-[background] duration-500"
      style={{
        background: bgGradient,
        filter: `brightness(${appearance.brightness})`,
      }}
      aria-hidden="true"
    >
      {appearance.customBgDataUrl && (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-45"
          style={{ backgroundImage: `url(${appearance.customBgDataUrl})` }}
        />
      )}
      {themeId !== 'minimal' && <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />}
    </div>
  );
};
