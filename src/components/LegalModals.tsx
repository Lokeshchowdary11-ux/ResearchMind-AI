import React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { BRANDING } from '../config/branding';
import { BrandLogo } from './BrandLogo';
import { DeveloperCredit } from './DeveloperCredit';

export type LegalDocKind = 'terms' | 'privacy' | 'about' | null;

interface LegalModalProps {
  kind: LegalDocKind;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ kind, onClose }) => {
  if (!kind) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        kind === 'terms'
          ? 'Terms of Service'
          : kind === 'privacy'
            ? 'Privacy Policy'
            : 'About ResearchMind AI'
      }
      className="fixed inset-0 z-[110] flex items-center justify-center p-4"
    >
      <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg max-h-[85dvh] overflow-y-auto glass-modal rounded-2xl p-6 space-y-4 shadow-2xl text-xs text-slate-700 dark:text-slate-300">
        <div className="flex items-start justify-between gap-3 border-b border-slate-300/40 dark:border-slate-700/50 pb-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#00D9FF]" />
              {kind === 'terms' && 'Terms of Service'}
              {kind === 'privacy' && 'Privacy Policy'}
              {kind === 'about' && `About ${BRANDING.appName}`}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {BRANDING.appName} — {BRANDING.tagline}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg hover:bg-slate-200/50 dark:hover:bg-slate-800/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {kind === 'terms' && (
          <div className="space-y-3 leading-relaxed">
            <p>
              <strong>{BRANDING.appName}</strong> provides multi-agent scientific research, NLP, RAG, statistical analysis, and academic drafting tools for authenticated users.
            </p>
            <p>
              <strong>Verification Responsibility:</strong> AI-generated syntheses, peer-review suggestions, and literature summaries assist research workflows and do not replace formal academic peer review or primary-source verification. Always validate citations, DOIs, and statistical results before publication.
            </p>
            <p>
              <strong>Acceptable Use &amp; Quotas:</strong> Users must respect external API limits (arXiv, OpenAlex, Crossref, PubMed, Semantic Scholar, Gemini, Firebase) and must not attempt to bypass authentication, authorization, or rate limits.
            </p>
            <p>
              <strong>Account Integrity:</strong> Protected workspace features require a verified email address or authorized Google account via Firebase Authentication.
            </p>
          </div>
        )}

        {kind === 'privacy' && (
          <div className="space-y-3 leading-relaxed">
            <p>
              <strong>Authentication &amp; Isolation:</strong> User sign-in, email verification, and password resets are handled directly by Google Firebase Authentication. Passwords are never stored or logged by this application.
            </p>
            <p>
              <strong>Data Storage:</strong> Research reports, notes, bookmarks, and profile preferences sync only under your authenticated user ID (<code className="font-mono">/users/{'{uid}'}/...</code>) in Firestore when signed in with a verified account, alongside browser-local IndexedDB storage.
            </p>
            <p>
              <strong>Secret Protection:</strong> Server-side API credentials (<code className="font-mono">GEMINI_API_KEY</code>) stay strictly on the Express server and are never exposed to client bundles.
            </p>
            <p>
              <strong>Deletion:</strong> Authenticated users can export their workspace or permanently delete their account and cloud records from <em>Account Settings</em>.
            </p>
          </div>
        )}

        {kind === 'about' && (
          <div className="space-y-4 leading-relaxed">
            <div className="flex justify-center py-2">
              <BrandLogo variant="vertical" size={64} showTagline />
            </div>
            <div className="glass-subtle rounded-xl p-4 space-y-1.5">
              <div><strong>Application:</strong> {BRANDING.appName}</div>
              <div><strong>Project Title:</strong> {BRANDING.projectTitle}</div>
              <div><strong>Tagline:</strong> {BRANDING.tagline}</div>
              <div><strong>Developer:</strong> {BRANDING.developerName}</div>
              <div><strong>Project Category:</strong> {BRANDING.projectCategory}</div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {BRANDING.copyrightLine()}
            </p>
          </div>
        )}

        <div className="pt-3 border-t border-slate-300/40 dark:border-slate-700/50 flex items-center justify-between">
          <DeveloperCredit size="xs" align="left" />
          <button
            type="button"
            onClick={onClose}
            className="btn-aurora px-3.5 py-1.5 rounded-lg font-medium text-xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
