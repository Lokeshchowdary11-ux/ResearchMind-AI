import React from 'react';
import { BRANDING } from '../config/branding';
import { DeveloperCredit } from './DeveloperCredit';

interface AppFooterProps {
  compact?: boolean;
  theme?: 'auto' | 'dark' | 'light';
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  className?: string;
}

export const AppFooter: React.FC<AppFooterProps> = ({
  compact = false,
  theme = 'auto',
  onOpenTerms,
  onOpenPrivacy,
  className = '',
}) => {
  const mutedColor =
    theme === 'dark'
      ? 'text-[#C0C8D4]/70'
      : theme === 'light'
        ? 'text-slate-600'
        : 'text-slate-600 dark:text-[#C0C8D4]/70';

  if (compact) {
    return (
      <footer className={`flex flex-col items-center gap-0.5 text-center ${className}`}>
        <div className={`text-[10px] ${mutedColor}`}>{BRANDING.copyrightLine()}</div>
        <DeveloperCredit size="xs" theme={theme} />
      </footer>
    );
  }

  return (
    <footer
      className={`w-full border-t border-slate-300/40 dark:border-slate-700/40 pt-4 pb-2 px-2 sm:px-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] ${mutedColor} ${className}`}
    >
      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1">
        <span>{BRANDING.copyrightLine()}</span>
        {onOpenTerms && (
          <button type="button" onClick={onOpenTerms} className="hover:underline hover:text-cyan-500">
            Terms of Service
          </button>
        )}
        {onOpenPrivacy && (
          <button type="button" onClick={onOpenPrivacy} className="hover:underline hover:text-cyan-500">
            Privacy Policy
          </button>
        )}
      </div>
      <DeveloperCredit size="sm" align="right" theme={theme} />
    </footer>
  );
};
