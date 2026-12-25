import React, { useEffect, useRef, useState } from 'react';
import { THREE_D_THEMES, type AppRoute, type AppearanceSettings, type BackgroundThemeId } from '../types';
import { ResearchLab3D } from './ResearchLab3D';

interface ResearchBackgroundProps {
  appearance: AppearanceSettings;
  activeRoute: AppRoute;
  isDark: boolean;
  isAgentActive?: boolean;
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
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mouseRef = useRef({ x: 0.5, y: 0.5, active: false });
  const [fallback2D, setFallback2D] = useState(false);

  const resolvedTheme = resolveContextTheme(appearance.backgroundTheme, activeRoute, appearance.autoContextBg);
  const wants3D =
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
    if (!appearance.mouseInteraction || wants3D) return;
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
  }, [appearance.mouseInteraction]);

  useEffect(() => {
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
  ]);

  if (wants3D) {
    return (
      <ResearchLab3D
        themeId={resolvedTheme}
        appearance={appearance}
        isDark={isDark}
        isAgentActive={isAgentActive}
        onFallbackTo2D={() => setFallback2D(true)}
      />
    );
  }

  const bgGradient = (() => {
    if (themeId === 'minimal' || !isDark) {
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
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
};
