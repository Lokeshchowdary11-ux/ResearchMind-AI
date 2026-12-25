import React, { useId } from 'react';

export type BrandLogoVariant =
  | 'full'
  | 'horizontal'
  | 'vertical'
  | 'monogram'
  | 'monochrome'
  | 'animated';

export interface BrandLogoProps {
  variant?: BrandLogoVariant;
  size?: number;
  width?: number;
  height?: number;
  theme?: 'auto' | 'dark' | 'light';
  transparent?: boolean;
  showTagline?: boolean;
  tagline?: string;
  className?: string;
}

export const BRAND_COLORS = {
  midnightNavy: '#080F20',
  deepNavy: '#0B1728',
  darkGlass: '#101C2C',
  tealButton: '#155E75',
  cyan: '#00D9FF',
  softCyan: '#67E8F9',
  violet: '#8B5CF6',
  silver: '#C0C8D4',
  white: '#FFFFFF',
} as const;

/**
 * Exact angular geometric metallic M logo for ResearchMind AI.
 * Sharp upper corners, deep V-shaped central geometry, metallic beveled edges,
 * cyan left illumination, violet right illumination, thin silver-white outlines,
 * integrated neural circuit lines, small glowing white nodes, transparent background.
 */
export const BrandLogoMark: React.FC<{
  size?: number;
  width?: number;
  height?: number;
  transparent?: boolean;
  monochrome?: boolean;
  animated?: boolean;
  className?: string;
}> = ({
  size = 36,
  width,
  height,
  transparent = true,
  monochrome = false,
  animated = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const leftGlowGrad = `rm_left_${uid}`;
  const rightGlowGrad = `rm_right_${uid}`;
  const silverEdgeGrad = `rm_edge_${uid}`;
  const metalDarkLeft = `rm_mleft_${uid}`;
  const metalDarkRight = `rm_mright_${uid}`;
  const centerVGrad = `rm_v_${uid}`;
  const outerGlow = `rm_oglow_${uid}`;
  const nodeGlow = `rm_nglow_${uid}`;
  const mClip = `rm_mclip_${uid}`;

  const w = width ?? size;
  const h = height ?? Math.round((width ?? size) * (80 / 86));

  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 172 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="ResearchMind AI Logo"
      className={className}
    >
      <defs>
        <clipPath id={mClip}>
          <path d="M14 132 L14 16 L46 16 L86 86 L126 16 L158 16 L158 132 L140 144 L128 144 L128 68 L86 118 L44 68 L44 144 L32 144 Z" />
        </clipPath>
        {/* Cyan illumination on left side */}
        <linearGradient id={leftGlowGrad} x1="12" y1="16" x2="86" y2="144" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="45%" stopColor="#00D9FF" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
        {/* Violet illumination on right side */}
        <linearGradient id={rightGlowGrad} x1="86" y1="16" x2="160" y2="144" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="50%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#5B21B6" />
        </linearGradient>
        {/* Metallic bevel silver-white rim gradient */}
        <linearGradient id={silverEdgeGrad} x1="10" y1="12" x2="162" y2="148" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="28%" stopColor="#67E8F9" />
          <stop offset="50%" stopColor="#E2E8F0" />
          <stop offset="72%" stopColor="#C4B5FD" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>
        {/* Dark metallic facet shading */}
        <linearGradient id={metalDarkLeft} x1="16" y1="18" x2="64" y2="142" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0E344D" />
          <stop offset="55%" stopColor="#0B1728" />
          <stop offset="100%" stopColor="#062238" />
        </linearGradient>
        <linearGradient id={metalDarkRight} x1="108" y1="18" x2="156" y2="142" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#261B4A" />
          <stop offset="55%" stopColor="#12142B" />
          <stop offset="100%" stopColor="#1E143F" />
        </linearGradient>
        <linearGradient id={centerVGrad} x1="42" y1="16" x2="130" y2="118" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00D9FF" />
          <stop offset="50%" stopColor="#C0C8D4" />
          <stop offset="100%" stopColor="#8B5CF6" />
        </linearGradient>
        <filter id={outerGlow} x="-18%" y="-18%" width="136%" height="136%">
          <feGaussianBlur stdDeviation="3.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={nodeGlow} x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="2.1" result="nb" />
          <feMerge>
            <feMergeNode in="nb" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {!transparent && !monochrome && (
        <rect x="4" y="4" width="164" height="152" rx="28" fill="#080F20" />
      )}

      {/* Subtle ambient illumination behind left cyan & right violet wings */}
      {!monochrome && (
        <g opacity={animated ? 0.55 : 0.42}>
          <path d="M12 18 L46 18 L86 84 L86 116 L44 68 L44 142 L12 142 Z" fill="#00D9FF" filter={`url(#${outerGlow})`} opacity="0.22" />
          <path d="M160 18 L126 18 L86 84 L86 116 L128 68 L128 142 L160 142 Z" fill="#8B5CF6" filter={`url(#${outerGlow})`} opacity="0.22" />
        </g>
      )}

      {/* === CLIPPED METALLIC M FACETS === */}
      <g clipPath={`url(#${mClip})`}>
        {/* === LEFT HALF (CYAN ILLUMINATED METALLIC M) === */}
        <g>
        {/* Outer left metallic stem body */}
        <polygon
          points="14,16 32,16 32,144 14,132"
          fill={monochrome ? 'currentColor' : `url(#${metalDarkLeft})`}
          fillOpacity={monochrome ? 0.88 : 0.96}
        />
        {/* Outer left bright cyan bevel strip */}
        <polygon
          points="14,16 20,22 20,130 14,132"
          fill={monochrome ? 'currentColor' : `url(#${leftGlowGrad})`}
          opacity={monochrome ? 0.65 : 0.92}
        />
        {/* Inner left vertical bevel */}
        <polygon
          points="32,16 44,30 44,144 32,144"
          fill={monochrome ? 'currentColor' : '#102640'}
          opacity={monochrome ? 0.55 : 0.95}
        />
        {/* Left diagonal wing into sharp deep V */}
        <polygon
          points="14,16 46,16 86,86 86,118 32,54 32,32"
          fill={monochrome ? 'currentColor' : `url(#${metalDarkLeft})`}
        />
        {/* Top bright bevel of left diagonal */}
        <polygon
          points="46,16 86,86 80,94 40,26"
          fill={monochrome ? 'currentColor' : `url(#${leftGlowGrad})`}
          opacity={monochrome ? 0.72 : 0.88}
        />
        {/* Bottom bevel of left diagonal */}
        <polygon
          points="44,58 86,110 86,118 44,68"
          fill={monochrome ? 'currentColor' : '#00D9FF'}
          opacity={monochrome ? 0.45 : 0.68}
        />
      </g>

      {/* === RIGHT HALF (VIOLET ILLUMINATED METALLIC M) === */}
      <g>
        {/* Outer right metallic stem body */}
        <polygon
          points="158,16 140,16 140,144 158,132"
          fill={monochrome ? 'currentColor' : `url(#${metalDarkRight})`}
          fillOpacity={monochrome ? 0.88 : 0.96}
        />
        {/* Outer right bright violet bevel strip */}
        <polygon
          points="158,16 152,22 152,130 158,132"
          fill={monochrome ? 'currentColor' : `url(#${rightGlowGrad})`}
          opacity={monochrome ? 0.65 : 0.92}
        />
        {/* Inner right vertical bevel */}
        <polygon
          points="140,16 128,30 128,144 140,144"
          fill={monochrome ? 'currentColor' : '#1E1A3D'}
          opacity={monochrome ? 0.55 : 0.95}
        />
        {/* Right diagonal wing into sharp deep V */}
        <polygon
          points="158,16 126,16 86,86 86,118 140,54 140,32"
          fill={monochrome ? 'currentColor' : `url(#${metalDarkRight})`}
        />
        {/* Top bright bevel of right diagonal */}
        <polygon
          points="126,16 86,86 92,94 132,26"
          fill={monochrome ? 'currentColor' : `url(#${rightGlowGrad})`}
          opacity={monochrome ? 0.72 : 0.88}
        />
        {/* Bottom bevel of right diagonal */}
        <polygon
          points="128,58 86,110 86,118 128,68"
          fill={monochrome ? 'currentColor' : '#8B5CF6'}
          opacity={monochrome ? 0.45 : 0.68}
        />
      </g>

      {/* Central V metallic apex facet */}
      <polygon
        points="86,84 94,94 86,118 78,94"
        fill={monochrome ? 'currentColor' : `url(#${centerVGrad})`}
        opacity={monochrome ? 0.7 : 0.9}
      />

      {/* Inner metallic ridge lines */}
      <path
        d="M14 16 L32 34 L32 144 M158 16 L140 34 L140 144 M46 16 L44 58 L86 110 L128 58 L126 16"
        stroke={monochrome ? 'currentColor' : '#E2E8F0'}
        strokeOpacity={monochrome ? 0.4 : 0.55}
        strokeWidth="1"
        strokeLinejoin="miter"
      />

      {/* Integrated Neural Circuit Lines inside M geometry */}
      <g
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        opacity={monochrome ? 0.7 : 0.95}
      >
        {/* Left cyan neural circuits */}
        <path
          d="M26 122 L26 86 L34 78 L34 46"
          stroke={monochrome ? 'currentColor' : '#67E8F9'}
        />
        <path
          d="M26 52 L26 36 L44 36 L68 78"
          stroke={monochrome ? 'currentColor' : '#00D9FF'}
        />
        <path
          d="M44 60 L64 84 L74 96"
          stroke={monochrome ? 'currentColor' : '#FFFFFF'}
          strokeOpacity="0.85"
          strokeWidth="1.1"
        />

        {/* Right violet neural circuits */}
        <path
          d="M146 122 L146 86 L138 78 L138 46"
          stroke={monochrome ? 'currentColor' : '#C4B5FD'}
        />
        <path
          d="M146 52 L146 36 L128 36 L104 78"
          stroke={monochrome ? 'currentColor' : '#8B5CF6'}
        />
        <path
          d="M128 60 L108 84 L98 96"
          stroke={monochrome ? 'currentColor' : '#FFFFFF'}
          strokeOpacity="0.85"
          strokeWidth="1.1"
        />
      </g>
      </g>

      {/* Crisp thin silver-white structural outlines */}
      <path
        d="M14 132 L14 16 L46 16 L86 86 L126 16 L158 16 L158 132 L140 144 L128 144 L128 68 L86 118 L44 68 L44 144 L32 144 Z"
        stroke={monochrome ? 'currentColor' : `url(#${silverEdgeGrad})`}
        strokeWidth="2.1"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
      />

      {/* Small glowing white circuit nodes */}
      <g
        fill={monochrome ? 'currentColor' : '#FFFFFF'}
        filter={!monochrome ? `url(#${nodeGlow})` : undefined}
      >
        <circle cx="26" cy="122" r="2.6" />
        <circle cx="26" cy="86" r="2.1" />
        <circle cx="34" cy="46" r="2.4" />
        <circle cx="26" cy="36" r="2.3" />
        <circle cx="68" cy="78" r="2.4" />
        <circle cx="86" cy="94" r="3.1">
          {animated && (
            <animate attributeName="r" values="2.6;3.6;2.6" dur="2.4s" repeatCount="indefinite" />
          )}
        </circle>
        <circle cx="104" cy="78" r="2.4" />
        <circle cx="146" cy="36" r="2.3" />
        <circle cx="138" cy="46" r="2.4" />
        <circle cx="146" cy="86" r="2.1" />
        <circle cx="146" cy="122" r="2.6" />
      </g>
    </svg>
  );
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'horizontal',
  size = 36,
  width,
  height,
  theme = 'auto',
  transparent = true,
  showTagline = false,
  tagline = 'Discover. Analyze. Innovate.',
  className = '',
}) => {
  const isMonochrome = variant === 'monochrome';
  const isAnimated = variant === 'animated';
  const isVertical = variant === 'vertical' || variant === 'animated';

  const titleColor =
    theme === 'light'
      ? 'text-slate-900'
      : theme === 'dark'
        ? 'text-white'
        : 'text-slate-900 dark:text-white';

  const subColor =
    theme === 'light'
      ? 'text-slate-600'
      : theme === 'dark'
        ? 'text-[#C0C8D4]'
        : 'text-slate-600 dark:text-[#C0C8D4]';

  if (variant === 'monogram') {
    return (
      <BrandLogoMark
        size={size}
        width={width}
        height={height}
        transparent={transparent}
        monochrome={false}
        animated={false}
        className={className}
      />
    );
  }

  return (
    <div
      className={`inline-flex ${
        isVertical ? 'flex-col items-center text-center gap-2' : 'flex-row items-center gap-2.5'
      } ${className}`}
    >
      <BrandLogoMark
        size={size}
        width={width}
        height={height}
        transparent={transparent}
        monochrome={isMonochrome}
        animated={isAnimated}
        className={`shrink-0 ${isAnimated ? 'drop-shadow-[0_0_20px_rgba(0,217,255,0.32)]' : ''}`}
      />
      <div className={isVertical ? 'space-y-0.5' : 'leading-tight min-w-0'}>
        <div
          className={`font-bold tracking-tight whitespace-nowrap ${titleColor}`}
          style={{
            fontSize: isVertical
              ? Math.max(20, Math.round(size * 0.35))
              : Math.max(14, Math.round(size * 0.44)),
          }}
        >
          ResearchMind{' '}
          <span className={isMonochrome ? 'opacity-80' : 'text-[#00D9FF]'}>
            AI
          </span>
        </div>
        {(showTagline || variant === 'full' || variant === 'animated') && (
          <div
            className={`font-medium tracking-wide whitespace-nowrap ${subColor}`}
            style={{ fontSize: isVertical ? 13 : 10.5 }}
          >
            {tagline}
          </div>
        )}
      </div>
    </div>
  );
};
