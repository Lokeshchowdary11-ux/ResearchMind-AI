import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import type { AuthSessionInfo } from '../types';

interface SecurityPanelProps {
  authToken: string | null;
  authSession: AuthSessionInfo | null;
  onSessionUpdate: (token: string | null, session: AuthSessionInfo | null) => void;
}

interface AgentPermissionEntry {
  tools: string[];
  networkAccess: boolean;
  writesExternal: boolean;
  description?: string;
}

interface SecurityStatusResponse {
  sessionActive: boolean;
  role: string;
  isGuest: boolean;
  mfaEnabled: boolean;
  googleSignInConfigured: boolean;
  googleSignInNote: string;
  cspEnabled: boolean;
  corsMode: string;
  csrfOriginGuard: boolean;
  rateLimitPerMin: number;
  ssrfGuardEnabled: boolean;
  promptInjectionGuard: string;
  maxUploadBytes: number;
  geminiKeyServerOnly: boolean;
  agentPermissions: Record<string, AgentPermissionEntry | string[]>;
}

interface SecurityEventItem {
  id: string;
  timestamp: string;
  category: string;
  severity: 'info' | 'warning' | 'blocked';
  message: string;
  actorId?: string;
}

interface VaultDocument {
  id: string;
  ownerId: string;
  title: string;
  sizeBytes: number;
  mimeType: string;
  createdAt: string;
}

interface SelfTestCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export const SecurityPanel: React.FC<SecurityPanelProps> = ({
  authToken,
  authSession,
  onSessionUpdate,
}) => {
  const [status, setStatus] = useState<SecurityStatusResponse | null>(null);
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [vaultDocs, setVaultDocs] = useState<VaultDocument[]>([]);
  const [selfTest, setSelfTest] = useState<{ checks: SelfTestCheck[]; timestamp: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Auth form state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaPrompted, setMfaPrompted] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // MFA enrollment state
  const [mfaSetupData, setMfaSetupData] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = useState('');
  const [mfaMsg, setMfaMsg] = useState('');

  // Private vault test record input
  const [vaultTitle, setVaultTitle] = useState('');

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const stRes = await fetch('/api/security/status', { headers: authHeaders() });
      if (stRes.ok) {
        setStatus((await stRes.json()) as SecurityStatusResponse);
      }
      if (authToken) {
        const [evRes, vRes] = await Promise.all([
          fetch('/api/security/events', { headers: authHeaders() }),
          fetch('/api/vault/documents', { headers: authHeaders() }),
        ]);
        if (evRes.ok) {
          const evData = await evRes.json();
          setEvents(Array.isArray(evData.events) ? evData.events : []);
        }
        if (vRes.ok) {
          const vData = await vRes.json();
          setVaultDocs(Array.isArray(vData.documents) ? vData.documents : []);
        }
      } else {
        setEvents([]);
        setVaultDocs([]);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [authHeaders, authToken]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        authMode === 'register'
          ? { email, password, displayName: displayName || undefined }
          : { email, password, totpCode: mfaPrompted ? totpCode : undefined };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();

      if (res.status === 202 && data.mfaRequired) {
        setMfaPrompted(true);
        setAuthNotice(data.message || 'Enter your 6-digit authenticator code.');
        return;
      }
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      onSessionUpdate(data.token, data.session);
      setPassword('');
      setTotpCode('');
      setMfaPrompted(false);
      setAuthNotice(
        authMode === 'register'
          ? `Registered as ${data.session.role} (${data.session.email}).`
          : `Signed in as ${data.session.displayName}.`
      );
    } catch {
      setAuthError('Network error while contacting authentication server.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    setAuthError('');
    setMfaSetupData(null);
    setMfaMsg('');
    try {
      await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
    } catch {
      // ignore
    }
    onSessionUpdate(null, null);
    setAuthNotice('Signed out. Session token cleared from memory and revoked on server.');
  };

  const handleStartMfa = async () => {
    setMfaMsg('');
    const res = await fetch('/api/auth/mfa/setup', { method: 'POST', headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) {
      setMfaMsg(data.error || 'Could not start MFA setup.');
      return;
    }
    setMfaSetupData(data);
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaMsg('');
    const res = await fetch('/api/auth/mfa/confirm', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ code: mfaConfirmCode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMfaMsg(data.error || 'Invalid verification code.');
      return;
    }
    onSessionUpdate(data.token, data.session);
    setMfaSetupData(null);
    setMfaConfirmCode('');
    setMfaMsg('TOTP MFA enabled and verified for this account.');
  };

  const handleDisableMfa = async () => {
    setMfaMsg('');
    const res = await fetch('/api/auth/mfa/disable', { method: 'POST', headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) {
      setMfaMsg(data.error || 'Could not disable MFA.');
      return;
    }
    if (authSession) {
      onSessionUpdate(authToken, { ...authSession, mfaEnabled: false, mfaVerified: false });
    }
    setMfaMsg('TOTP MFA disabled.');
  };

  const handleDeleteVaultData = async () => {
    setAuthNotice('');
    setAuthError('');
    const res = await fetch('/api/auth/delete-data', { method: 'DELETE', headers: authHeaders() });
    if (!res.ok) {
      setAuthError('Could not delete server vault data.');
      return;
    }
    setVaultDocs([]);
    setAuthNotice('Deleted all server-side private vault metadata scoped to your account.');
    refreshData();
  };

  const handleAddVaultDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = vaultTitle.trim();
    if (!title) return;
    const res = await fetch('/api/vault/documents', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        title,
        sizeBytes: title.length * 128,
        mimeType: 'application/pdf',
      }),
    });
    if (res.ok) {
      setVaultTitle('');
      refreshData();
    }
  };

  const handleSelfTest = async () => {
    const res = await fetch('/api/security/self-test', { method: 'POST', headers: authHeaders() });
    if (res.ok) {
      setSelfTest(await res.json());
      refreshData();
    }
  };

  const permissionEntries = Object.entries(status?.agentPermissions ?? {});

  return (
    <div className="fluid-stage space-y-5">
      {/* Header & Security Posture Overview */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Shield className="w-5 h-5 text-cyan-600 dark:text-cyan-400 shrink-0" />
              Security, Access Control &amp; Privacy
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 max-w-2xl">
              Verified Firebase Authentication, scrypt-hashed optional server vault accounts, RFC-6238 TOTP MFA, server-side RBAC, strict same-origin CORS/CSRF, CSP headers, and per-user vault isolation. Session Bearer tokens stay strictly in memory and are never saved to localStorage.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={refreshData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700/80 glass-subtle text-slate-800 dark:text-slate-200 hover:opacity-90"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleSelfTest}
              className="btn-aurora inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-opacity"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Run Security Self-Test
            </button>
          </div>
        </div>

        <div className="adaptive-kpi-grid pt-1">
          {[
            {
              label: 'Session Role',
              value: authSession ? authSession.role.toUpperCase() : 'NONE',
              detail: authSession ? (authSession.isGuest ? 'Isolated guest sandbox' : authSession.email || 'Authenticated') : 'Not initialized',
            },
            {
              label: 'MFA Status',
              value: authSession?.mfaEnabled ? 'ENABLED' : 'OPTIONAL',
              detail: authSession?.isGuest ? 'Email account required' : 'RFC-6238 TOTP ready',
            },
            {
              label: 'API Key Isolation',
              value: status?.geminiKeyServerOnly ? 'SERVER ONLY' : 'CHECKING',
              detail: 'Never bundled in client JS',
            },
            {
              label: 'Rate Limit',
              value: `${status?.rateLimitPerMin ?? 90}/min`,
              detail: 'Sliding-window IP throttle',
            },
          ].map((k) => (
            <div key={k.label} className="glass-subtle rounded-xl p-3.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{k.label}</div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {k.value}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{k.detail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Self-test live output */}
      {selfTest && (
        <section className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Live Security Self-Test Results</h2>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {selfTest.checks.filter((c) => c.passed).length}/{selfTest.checks.length} passed · {new Date(selfTest.timestamp).toLocaleTimeString()}
            </span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {selfTest.checks.map((chk) => (
              <div key={chk.name} className="glass-subtle rounded-xl p-3 flex items-start gap-2.5">
                {chk.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{chk.name}</div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{chk.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Auth + MFA + Google Sign-In Disclosure */}
      <div className="grid lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 glass-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
              Authentication &amp; Session
            </h2>
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 text-xs">
              <button
                type="button"
                onClick={() => { setAuthMode('login'); setMfaPrompted(false); setAuthError(''); }}
                className={`px-2.5 py-1 rounded-md font-medium ${authMode === 'login' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('register'); setMfaPrompted(false); setAuthError(''); }}
                className={`px-2.5 py-1 rounded-md font-medium ${authMode === 'register' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
              >
                Register
              </button>
            </div>
          </div>

          {authSession && (
            <div className="glass-subtle rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {authSession.displayName} ({authSession.role})
                </div>
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  ID: {authSession.userId}
                  {authSession.email ? ` · ${authSession.email}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/40 dark:hover:bg-slate-800/60"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3 text-xs">
            {authMode === 'register' && (
              <div className="space-y-1">
                <label className="font-medium text-slate-700 dark:text-slate-300">Display Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Dr. A. Rao"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
            <div className="space-y-1">
              <label className="font-medium text-slate-700 dark:text-slate-300">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="researcher@example.edu"
                className="w-full px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-slate-700 dark:text-slate-300">
                Password {authMode === 'register' ? '(min 8 chars)' : ''}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
              />
            </div>

            {mfaPrompted && (
              <div className="space-y-1">
                <label className="font-medium text-slate-700 dark:text-slate-300">6-Digit TOTP Authenticator Code</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-full px-3 py-2 rounded-lg border border-cyan-500/70 bg-white/70 dark:bg-slate-950/60 font-mono tracking-widest text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            {authError && (
              <div className="text-xs text-rose-700 dark:text-rose-400 flex items-start gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}
            {authNotice && (
              <div className="text-xs text-emerald-700 dark:text-emerald-400">{authNotice}</div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                disabled={authBusy}
                className="btn-aurora inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-medium disabled:opacity-60"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {authBusy ? 'Processing...' : authMode === 'register' ? 'Create Account' : mfaPrompted ? 'Verify & Sign In' : 'Sign In with Email'}
              </button>
            </div>
          </form>

          <div className="pt-3 border-t border-slate-300/40 dark:border-slate-700/50 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Google Sign-In Status: {status?.googleSignInConfigured ? 'Configured (Firebase Auth)' : 'Checking Configuration'}
            </div>
            <p>
              {status?.googleSignInNote ?? 'Firebase Authentication protects access to ResearchMind AI.'}{' '}
              Guest access is disabled. Optional server-vault accounts and vault metadata live in server memory for this runtime and reset on server restart; research reports persist in Firestore (for verified accounts) and browser IndexedDB.
            </p>
          </div>
        </section>

        {/* TOTP MFA + Vault */}
        <div className="lg:col-span-6 space-y-5">
          <section className="glass-card rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Lock className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              Two-Factor Authentication (RFC-6238 TOTP)
            </h2>
            {authSession?.isGuest || !authSession ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Sign in with an optional server-vault email account above to enroll an authenticator app (Google Authenticator, Authy, 1Password, etc.) for TOTP MFA.
              </p>
            ) : authSession.mfaEnabled ? (
              <div className="space-y-3 text-xs">
                <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                  TOTP MFA is active for {authSession.email}. Future sign-ins will require a 6-digit code.
                </p>
                <button
                  type="button"
                  onClick={handleDisableMfa}
                  className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  Disable MFA
                </button>
              </div>
            ) : mfaSetupData ? (
              <form onSubmit={handleConfirmMfa} className="space-y-3 text-xs">
                <p className="text-slate-600 dark:text-slate-400">
                  Add this Base32 secret to your authenticator app, then enter the 6-digit verification code to confirm:
                </p>
                <div className="glass-subtle rounded-lg p-2.5 font-mono text-[11px] break-all text-slate-900 dark:text-slate-100">
                  <div><strong>Secret:</strong> {mfaSetupData.secret}</div>
                  <div className="mt-1 text-slate-500 dark:text-slate-400">{mfaSetupData.otpauthUri}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={mfaConfirmCode}
                    onChange={(e) => setMfaConfirmCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-32 px-3 py-1.5 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60 font-mono tracking-widest"
                  />
                  <button type="submit" className="btn-aurora px-3.5 py-1.5 rounded-lg font-medium">
                    Confirm &amp; Enable
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={handleStartMfa}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle text-slate-800 dark:text-slate-200 hover:opacity-90"
              >
                Start TOTP MFA Setup
              </button>
            )}
            {mfaMsg && <div className="text-xs text-slate-700 dark:text-slate-300">{mfaMsg}</div>}
          </section>

          <section className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                User-Isolated Document Vault Metadata
              </h2>
              <button
                type="button"
                onClick={handleDeleteVaultData}
                disabled={!authToken}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-rose-300/70 dark:border-rose-800/70 text-rose-700 dark:text-rose-400 disabled:opacity-50"
              >
                <Trash2 className="w-3 h-3" /> Delete My Vault Data
              </button>
            </div>

            <form onSubmit={handleAddVaultDoc} className="flex flex-wrap gap-2 text-xs">
              <input
                type="text"
                value={vaultTitle}
                onChange={(e) => setVaultTitle(e.target.value)}
                placeholder="Record private document title..."
                className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
              />
              <button
                type="submit"
                disabled={!authToken}
                className="px-3 py-1.5 rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle font-medium disabled:opacity-50"
              >
                Add Entry
              </button>
            </form>

            {vaultDocs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No private vault metadata recorded for this session yet. Entries stored here are strictly isolated by <code className="font-mono">userId</code>.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70 max-h-40 overflow-y-auto text-xs">
                {vaultDocs.map((d) => (
                  <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">{d.title}</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                      {(d.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Security Event Log & Least-Privilege 12-Agent Matrix */}
      <div className="grid lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 glass-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Security Event Log</h2>
          {events.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auth, RBAC, CORS, rate-limit, and MFA events appear here when a session is active.
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-800/70 text-[11.5px]">
              {events.map((ev) => (
                <div key={ev.id} className="py-2 space-y-0.5">
                  <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                    <span className={
                      ev.severity === 'blocked'
                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                        : ev.severity === 'warning'
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : 'text-cyan-700 dark:text-cyan-400 font-semibold'
                    }>
                      {ev.category.toUpperCase()} · {ev.severity}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-300">{ev.message}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 glass-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Least-Privilege 12-Agent Permission Matrix
          </h2>
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-xs">
              <thead className="bg-slate-200/50 dark:bg-slate-800/60 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left">Agent ID</th>
                  <th className="px-3 py-2 text-left">Allowed Capabilities</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/60">
                {permissionEntries.map(([agentId, perm]) => {
                  const summary = Array.isArray(perm)
                    ? perm.join(', ')
                    : `${perm.tools.join(', ')}${perm.networkAccess ? ' · network' : ' · local-only'}${perm.writesExternal ? ' · external-write' : ''}`;
                  return (
                    <tr key={agentId}>
                      <td className="px-3 py-2 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {agentId}
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                        {summary}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
