import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, RefreshCw, X, Ban } from 'lucide-react';
import {
  cancelAllActiveApiRequests,
  dismissRateLimitNotification,
  subscribeRateLimitNotifications,
  type ClientRateLimitSource,
  type RateLimitNotification,
} from '../lib/rateLimitClient';

const SOURCE_LABELS: Record<ClientRateLimitSource, string> = {
  gemini_daily_quota: 'Gemini Daily Quota Exhausted',
  gemini_rate_limit: 'Gemini Rate Limit (HTTP 429)',
  backend_rate_limit: 'Server Request Limit',
  academic_rate_limit: 'Academic API Rate Limit',
  firebase_auth: 'Firebase Auth Rate Limit',
  transient_upstream: 'Upstream Temporarily Busy',
  non_retryable: 'API Request Error',
};

export const RateLimitBanner: React.FC = () => {
  const [note, setNote] = useState<RateLimitNotification | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    return subscribeRateLimitNotifications(setNote);
  }, []);

  useEffect(() => {
    if (!note?.expiresAt) {
      setSecondsLeft(note?.retryAfterSeconds ?? 0);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((note.expiresAt! - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [note]);

  if (!note) return null;

  const isDaily = note.isDailyQuota;
  const accentBorder = isDaily
    ? 'border-amber-500/45'
    : note.retrying
      ? 'border-cyan-500/45'
      : 'border-orange-500/45';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 right-4 z-[80] w-[min(92vw,420px)] rounded-2xl border ${accentBorder} bg-[#080F20]/95 backdrop-blur-xl shadow-2xl p-4 text-white`}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 shrink-0">
          {isDaily ? (
            <AlertTriangle className="w-5 h-5 text-amber-400" />
          ) : (
            <Clock className={`w-5 h-5 ${note.retrying ? 'text-[#00D9FF]' : 'text-orange-400'}`} />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#00D9FF]">
              {SOURCE_LABELS[note.source] || 'Rate Limit'}
            </span>
            <button
              type="button"
              onClick={dismissRateLimitNotification}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs leading-relaxed text-slate-200">{note.message}</p>
          {(note.model || note.quotaId || note.quotaType || note.project) && (
            <div className="text-[10.5px] font-mono text-slate-300 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 space-y-0.5">
              {note.model && <div>Model: {note.model}</div>}
              {(note.quotaId || note.quotaType) && (
                <div>Quota: {note.quotaId || note.quotaType}</div>
              )}
              {note.project && <div>Consumer: {note.project}</div>}
              {note.suggestedModel && (
                <div className="text-cyan-300">Suggested: {note.suggestedModel}</div>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {secondsLeft > 0 && (
              <span className="text-[11px] font-mono text-slate-300">
                Wait: {secondsLeft}s
              </span>
            )}
            {note.retrying && (
              <button
                type="button"
                onClick={cancelAllActiveApiRequests}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 transition"
              >
                <Ban className="w-3 h-3" />
                Cancel
              </button>
            )}
            {!note.retrying && note.onRetry && note.retryable && (
              <button
                type="button"
                onClick={note.onRetry}
                className="inline-flex items-center gap-1 rounded-lg bg-[#155E75] hover:bg-[#19708B] px-2.5 py-1 text-[11px] font-semibold text-white transition"
              >
                <RefreshCw className="w-3 h-3" />
                Retry Now
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
