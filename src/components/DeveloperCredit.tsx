import React from 'react';
import { BRANDING } from '../config/branding';

interface DeveloperCreditProps {
  size?: 'xs' | 'sm' | 'md';
  align?: 'left' | 'center' | 'right';
  theme?: 'auto' | 'dark' | 'light';
  className?: string;
}

export const DeveloperCredit: React.FC<DeveloperCreditProps> = ({
  size = 'xs',
  align = 'center',
  theme = 'auto',
  className = '',
}) => {
  const alignClass =
    align === 'left'
      ? 'justify-start text-left'
      : align === 'right'
        ? 'justify-end text-right'
        : 'justify-center text-center';

  const sizeClass =
    size === 'md'
      ? 'text-[13px]'
      : size === 'sm'
        ? 'text-[11.5px]'
        : 'text-[10.5px]';

  const prefixColor =
    theme === 'dark'
      ? 'text-[#C0C8D4]/85'
      : theme === 'light'
        ? 'text-slate-600'
        : 'text-slate-600 dark:text-[#C0C8D4]/85';

  const nameGradient =
    theme === 'light'
      ? 'from-[#0284C7] via-[#2563EB] to-[#7C3AED]'
      : 'from-[#00D9FF] via-[#38BDF8] to-[#8B5CF6]';

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1.5 tracking-wide select-none ${alignClass} ${sizeClass} ${className}`}
      aria-label={BRANDING.developerCredit}
    >
      <span className={`font-medium ${prefixColor}`}>
        {BRANDING.developerCreditPrefix}
      </span>
      <span
        className={`font-bold uppercase tracking-[0.09em] bg-gradient-to-r ${nameGradient} bg-clip-text text-transparent ${
          theme === 'dark'
            ? 'drop-shadow-[0_0_10px_rgba(0,217,255,0.28)]'
            : 'dark:drop-shadow-[0_0_10px_rgba(0,217,255,0.25)]'
        }`}
      >
        {BRANDING.developerName}
      </span>
    </div>
  );
};
