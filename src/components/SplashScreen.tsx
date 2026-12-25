import React from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { BRANDING } from '../config/branding';
import { BrandLogoMark } from './BrandLogo';
import { DeveloperCredit } from './DeveloperCredit';

export interface SplashCheckItem {
  label: string;
  status: 'checking' | 'ok' | 'warn';
}

interface SplashScreenProps {
  visible: boolean;
  checks: SplashCheckItem[];
  onDismiss: () => void;
  onRetry?: () => void;
  dismissLabel?: string;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  visible,
  checks,
  onDismiss,
  onRetry,
  dismissLabel = 'Continue',
}) => {
  if (!visible) return null;
  const hasWarn = checks.some((c) => c.status === 'warn');

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-[#080F20]/45 backdrop-blur-sm transition-opacity duration-300"
    >
      <div className="relative w-full max-w-[380px] rounded-[26px] border border-[#C0C8D4]/25 bg-[rgba(8,15,32,0.85)] backdrop-blur-[14px] p-7 text-center shadow-[0_24px_64px_rgba(0,0,0,0.62)] space-y-5">
        <div className="flex flex-col items-center space-y-1.5">
          <BrandLogoMark width={86} height={80} transparent animated />
          <h1 className="text-[28px] font-bold tracking-tight text-white">
            ResearchMind <span className="text-[#00D9FF]">AI</span>
          </h1>
          <p className="text-[15px] font-normal tracking-wide text-[#C0C8D4]">
            {BRANDING.tagline}
          </p>
        </div>

        <div className="space-y-2 text-left rounded-2xl border border-white/10 bg-[#080F20]/55 p-3.5 text-xs">
          {checks.map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-3">
              <span className="text-slate-300">{item.label}</span>
              {item.status === 'checking' && (
                <Loader2 className="w-3.5 h-3.5 text-[#00D9FF] animate-spin shrink-0" />
              )}
              {item.status === 'ok' && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )}
              {item.status === 'warn' && (
                <XCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-center gap-2.5">
          {hasWarn && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2 rounded-xl border border-cyan-400/40 text-xs font-medium text-cyan-200 hover:bg-cyan-400/10"
            >
              Retry Checks
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white"
          >
            {dismissLabel}
          </button>
        </div>

        <div className="pt-2 border-t border-white/10 flex flex-col items-center gap-0.5">
          <DeveloperCredit size="xs" theme="dark" />
          <div className="text-[10px] text-[#C0C8D4]/60">{BRANDING.copyrightLine()}</div>
        </div>
      </div>
    </div>
  );
};
