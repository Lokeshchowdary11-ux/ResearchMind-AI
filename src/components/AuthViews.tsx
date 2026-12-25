import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getRedirectResult,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { BRANDING } from '../config/branding';
import {
  auth,
  extractAuthErrorCode,
  FIREBASE_AUTH_DOMAIN,
  formatFirebaseAuthError,
  googleProvider,
  isEmbeddedInIframe,
  isRecoverableGoogleAuthError,
  logAuthDebugEvent,
} from '../lib/firebase';
import { BrandLogoMark } from './BrandLogo';
import { DeveloperCredit } from './DeveloperCredit';
import { LegalModal, type LegalDocKind } from './LegalModals';

export type AuthViewMode = 'login' | 'register' | 'forgot' | 'verify' | 'reset';

interface AuthViewsProps {
  mode: AuthViewMode;
  onModeChange: (mode: AuthViewMode) => void;
  user: User | null;
  oobCode?: string | null;
  configError?: string | null;
  onAuthenticated: () => void;
  onClearOobCode?: () => void;
  fullPage?: boolean;
}

const GoogleGIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score, label: 'Weak', color: 'bg-rose-500' };
  if (score <= 3) return { score, label: 'Moderate', color: 'bg-amber-500' };
  if (score === 4) return { score, label: 'Strong', color: 'bg-cyan-500' };
  return { score, label: 'Very Strong', color: 'bg-emerald-500' };
}

export const AuthViews: React.FC<AuthViewsProps> = ({
  mode,
  onModeChange,
  user,
  oobCode,
  configError,
  onAuthenticated,
  onClearOobCode,
  fullPage = true,
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedHost, setCopiedHost] = useState(false);
  const [legalModal, setLegalModal] = useState<LegalDocKind>(null);

  const inFlightRef = useRef(false);
  const embedded = useMemo(() => isEmbeddedInIframe(), []);
  const currentHref = typeof window !== 'undefined' ? window.location.href : '/';
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  // Complete pending redirect sign-in if returning from signInWithRedirect
  useEffect(() => {
    if (!auth) return;
    let active = true;
    try {
      getRedirectResult(auth)
        .then((result) => {
          if (!active || !result?.user) return;
          logAuthDebugEvent('google_redirect_success', undefined, 'Completed redirect authentication');
          onAuthenticated();
        })
        .catch((err) => {
          if (!active) return;
          const code = extractAuthErrorCode(err);
          if (code) {
            logAuthDebugEvent('google_redirect_error', code, 'Redirect sign-in failed');
            setErrorCode(code);
            setError(formatFirebaseAuthError(err));
          }
        });
    } catch {
      // keep sign-in UI visible if redirect check throws in sandbox
    }
    return () => {
      active = false;
    };
  }, [onAuthenticated]);

  // 60-second cooldown for verification & password reset emails
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  // Verify reset code when entering reset mode
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [resetCodeStatus, setResetCodeStatus] = useState<'checking' | 'valid' | 'invalid'>('checking');
  useEffect(() => {
    if (mode !== 'reset' || !oobCode || !auth) return;
    let active = true;
    setResetCodeStatus('checking');
    verifyPasswordResetCode(auth, oobCode)
      .then((em) => {
        if (!active) return;
        setResetEmail(em);
        setResetCodeStatus('valid');
      })
      .catch((err) => {
        if (!active) return;
        const code = extractAuthErrorCode(err);
        setResetCodeStatus('invalid');
        setErrorCode(code);
        setError(formatFirebaseAuthError(err));
      });
    return () => {
      active = false;
    };
  }, [mode, oobCode]);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const handleCopyHostname = async () => {
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 1800);
    } catch {
      // clipboard API may be restricted in iframe
    }
  };

  const handleGoogleSignIn = async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setError('');
    setErrorCode('');
    setNotice('');
    setBusy(true);
    logAuthDebugEvent('google_popup_start', undefined, embedded ? 'embedded-iframe' : 'standalone-tab');
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      await signInWithPopup(auth, googleProvider);
      logAuthDebugEvent('google_popup_success');
      onAuthenticated();
    } catch (err) {
      const code = extractAuthErrorCode(err);
      logAuthDebugEvent('google_popup_error', code || 'unknown', embedded ? 'embedded-iframe' : 'standalone-tab');
      setErrorCode(code);
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  const handleGoogleRedirectSignIn = async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setError('');
    setErrorCode('');
    setNotice('Redirecting to Google Sign-In...');
    setBusy(true);
    logAuthDebugEvent('google_redirect_start', undefined, embedded ? 'embedded-iframe' : 'standalone-tab');
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const code = extractAuthErrorCode(err);
      logAuthDebugEvent('google_redirect_error', code || 'unknown');
      setErrorCode(code);
      setError(formatFirebaseAuthError(err));
      setNotice('');
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setError('');
    setErrorCode('');
    setNotice('');
    setBusy(true);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      logAuthDebugEvent('email_login_success');
      if (!cred.user.emailVerified) {
        onModeChange('verify');
        setNotice('Please verify your email address before accessing ResearchMind AI.');
      } else {
        onAuthenticated();
      }
    } catch (err) {
      const code = extractAuthErrorCode(err);
      logAuthDebugEvent('email_login_error', code || 'unknown');
      setErrorCode(code);
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current) return;
    setError('');
    setErrorCode('');
    setNotice('');
    if (!termsAccepted) {
      setError('Please acknowledge the Terms of Service & Privacy Policy to create an account.');
      return;
    }
    if (password !== confirmPw) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    try {
      await setPersistence(auth, browserLocalPersistence);
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (fullName.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim().slice(0, 80) });
      }
      await sendEmailVerification(cred.user);
      logAuthDebugEvent('email_register_success');
      setCooldown(60);
      setNotice('Verification link sent to your email address. Check your inbox and spam folder.');
      onModeChange('verify');
    } catch (err) {
      const code = extractAuthErrorCode(err);
      logAuthDebugEvent('email_register_error', code || 'unknown');
      setErrorCode(code);
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser || cooldown > 0 || inFlightRef.current) return;
    inFlightRef.current = true;
    setError('');
    setErrorCode('');
    setNotice('');
    setBusy(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setCooldown(60);
      setNotice('Fresh verification email dispatched. Please check your inbox.');
    } catch (err) {
      setErrorCode(extractAuthErrorCode(err));
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  const handleCheckVerified = async () => {
    if (!auth.currentUser || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    setError('');
    setErrorCode('');
    try {
      await reload(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        onAuthenticated();
      } else {
        setNotice('Email is not verified yet. Click the link in your email, then check again.');
      }
    } catch (err) {
      setErrorCode(extractAuthErrorCode(err));
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldown > 0 || inFlightRef.current) return;
    inFlightRef.current = true;
    setError('');
    setErrorCode('');
    setNotice('');
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch {
      // Deliberately return generic message to prevent account enumeration
    } finally {
      setCooldown(60);
      setNotice('If an account exists for that email address, a password reset link has been sent.');
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oobCode || inFlightRef.current) return;
    if (password !== confirmPw) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    setError('');
    setErrorCode('');
    try {
      await confirmPasswordReset(auth, oobCode, password);
      setNotice('Your password has been updated. You can now sign in.');
      setPassword('');
      setConfirmPw('');
      onClearOobCode?.();
      onModeChange('login');
    } catch (err) {
      setErrorCode(extractAuthErrorCode(err));
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  const showRecoveryPanel =
    (mode === 'login' || mode === 'register') &&
    (isRecoverableGoogleAuthError(errorCode) || (embedded && errorCode === ''));

  return (
    <div
      className={
        fullPage
          ? 'relative z-10 min-h-[100dvh] w-full flex flex-col justify-center items-center px-3 py-6 sm:px-6 safe-pt safe-pb overflow-y-auto'
          : 'w-full flex items-center justify-center p-2'
      }
    >
      <div className="w-full max-w-[440px] sm:w-[435px] rounded-[26px] border border-[#C0C8D4]/25 bg-[rgba(8,15,32,0.85)] backdrop-blur-[14px] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.62)] space-y-5 text-white">
        {/* Exact Reference Header */}
        <div className="flex flex-col items-center text-center">
          <BrandLogoMark width={86} height={80} transparent />
          <div className="mt-2 text-[26px] sm:text-[30px] leading-tight font-bold tracking-tight text-white">
            ResearchMind <span className="text-[#00D9FF]">AI</span>
          </div>
          <p className="mt-0.5 text-[15px] sm:text-[18px] leading-snug font-normal text-[#C0C8D4]">
            {BRANDING.tagline}
          </p>

          <h1 className="mt-4 text-[23px] sm:text-[26px] leading-tight font-semibold tracking-tight text-white">
            {mode === 'login' && 'Welcome Back'}
            {mode === 'register' && 'Create Account'}
            {mode === 'forgot' && 'Forgot Password'}
            {mode === 'verify' && 'Verify Your Email'}
            {mode === 'reset' && 'Set a New Password'}
          </h1>
          <p className="mt-1 text-[15px] sm:text-[20px] leading-snug font-normal text-[#C0C8D4]/85">
            {mode === 'login' && 'Sign in to your research workspace'}
            {mode === 'register' && 'Join your AI research workspace'}
            {mode === 'forgot' && 'Recover access to your account'}
            {mode === 'verify' && 'Confirm your email to continue'}
            {mode === 'reset' && 'Choose a strong new password'}
          </p>
        </div>

        {(error || configError) && (
          <div className="rounded-xl border border-rose-400/50 bg-rose-950/55 px-3.5 py-2.5 text-xs text-rose-100 space-y-1">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              <div className="space-y-0.5">
                {errorCode && (
                  <div className="font-mono text-[10.5px] opacity-80">{errorCode}</div>
                )}
                <span className="leading-relaxed">{error || configError}</span>
              </div>
            </div>
          </div>
        )}

        {showRecoveryPanel && (errorCode ? true : embedded) && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-[11.5px] space-y-2 ${
              errorCode
                ? 'border-amber-400/55 bg-amber-950/45 text-amber-100'
                : 'border-[#00D9FF]/35 bg-[#0B1728]/75 text-[#C0C8D4]'
            }`}
          >
            <div className="leading-relaxed">
              {errorCode
                ? 'Embedded preview iframes or strict popup/cookie policies can interrupt Google Sign-In.'
                : 'Embedded preview detected. If Google Sign-In is blocked here, open ResearchMind AI in a standalone browser tab.'}
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={currentHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white text-[#080F20] font-medium text-[11px] hover:opacity-90"
              >
                <ExternalLink className="w-3 h-3" /> Open in Standalone Tab
              </a>
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleRedirectSignIn}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-current/35 font-medium text-[11px] hover:opacity-80 disabled:opacity-50"
              >
                Try Redirect Sign-In
              </button>
            </div>
            {errorCode && currentHost && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-current/20 text-[10.5px]">
                <span className="font-mono truncate" title={currentHost}>
                  Host: {currentHost}
                </span>
                <button
                  type="button"
                  onClick={handleCopyHostname}
                  className="inline-flex items-center gap-1 shrink-0 font-medium hover:underline"
                >
                  {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedHost ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-[#00D9FF]/45 bg-[#0B1728]/80 px-3.5 py-2.5 text-xs text-[#67E8F9] flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* LOGIN */}
        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            {/* Email Input */}
            <div className="relative">
              <Mail
                className="w-5 h-5 text-[#C0C8D4]/75 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-login-email"
                type="email"
                required
                autoComplete="email"
                aria-label="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full h-[56px] sm:h-[64px] pl-12 pr-4 rounded-[12px] border border-[#C0C8D4]/30 bg-[#0B1728]/75 text-[15px] sm:text-[16px] text-white placeholder-[#C0C8D4]/65 transition-colors focus:outline-none focus:border-[#00D9FF] focus:ring-2 focus:ring-[#00D9FF]/25"
              />
            </div>

            {/* Password Input */}
            <div className="relative">
              <Lock
                className="w-5 h-5 text-[#C0C8D4]/75 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-login-password"
                type={showPw ? 'text' : 'password'}
                required
                autoComplete="current-password"
                aria-label="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full h-[56px] sm:h-[64px] pl-12 pr-12 rounded-[12px] border border-[#C0C8D4]/30 bg-[#0B1728]/75 text-[15px] sm:text-[16px] text-white placeholder-[#C0C8D4]/65 transition-colors focus:outline-none focus:border-[#00D9FF] focus:ring-2 focus:ring-[#00D9FF]/25"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-[#C0C8D4]/80 hover:text-white transition-colors"
              >
                {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>

            {/* Remember Me / Forgot Password */}
            <div className="flex items-center justify-between gap-2 text-[14px]">
              <label className="inline-flex items-center gap-2 text-[#C0C8D4] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-[#C0C8D4]/40 bg-[#0B1728] accent-[#155E75]"
                />
                Remember Me
              </label>
              <button
                type="button"
                onClick={() => { setError(''); setErrorCode(''); setNotice(''); onModeChange('forgot'); }}
                className="text-[#00D9FF] hover:text-[#67E8F9] hover:underline font-medium transition-colors"
              >
                Forgot Password?
              </button>
            </div>

            {/* Exact Deep Teal-Blue Sign In Button (#155E75) */}
            <button
              type="submit"
              disabled={busy}
              className="w-full h-[56px] sm:h-[62px] rounded-[12px] bg-[#155E75] hover:bg-[#196f8a] active:bg-[#124e62] text-white text-[19px] sm:text-[22px] font-bold tracking-wide transition-colors shadow-[0_10px_28px_rgba(21,94,117,0.35)] focus:outline-none focus:ring-2 focus:ring-[#67E8F9]/60 disabled:opacity-60"
            >
              {busy ? 'Signing In...' : 'Sign In'}
            </button>

            {/* OR Divider */}
            <div className="flex items-center gap-3 text-[12px] uppercase tracking-widest text-[#C0C8D4]/70">
              <span className="flex-1 h-px bg-[#C0C8D4]/20" />
              OR
              <span className="flex-1 h-px bg-[#C0C8D4]/20" />
            </div>

            {/* Continue with Google */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="w-full h-[50px] sm:h-[54px] px-4 rounded-[12px] border border-[#C0C8D4]/30 bg-[#101C2C]/80 hover:bg-[#16273d]/90 text-white text-[15px] font-medium flex items-center justify-center gap-3 transition-colors focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/35 disabled:opacity-60"
            >
              <GoogleGIcon />
              {busy ? 'Connecting to Google...' : 'Continue with Google'}
            </button>

            {/* Create Account */}
            <div className="text-center pt-1 text-[14px] text-[#C0C8D4]">
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => { setError(''); setErrorCode(''); setNotice(''); onModeChange('register'); }}
                className="text-[#00D9FF] hover:text-[#67E8F9] hover:underline font-semibold"
              >
                Create Account
              </button>
            </div>
          </form>
        )}

        {/* REGISTER */}
        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3 text-xs">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="w-full h-[48px] px-4 rounded-[12px] border border-[#C0C8D4]/30 bg-[#101C2C]/80 hover:bg-[#16273d]/90 text-white text-[14px] font-medium flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <GoogleGIcon />
              {busy ? 'Connecting to Google...' : 'Continue with Google'}
            </button>

              <div className="space-y-1">
                <label className="font-medium text-[#C0C8D4]">Full Name</label>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. A. Rao"
                  className="w-full h-[46px] px-3.5 rounded-[12px] border border-[#C0C8D4]/30 bg-[#0B1728]/75 text-white placeholder-[#C0C8D4]/60 focus:outline-none focus:border-[#00D9FF] focus:ring-2 focus:ring-[#00D9FF]/25"
                />
              </div>

              <div className="space-y-1">
                <label className="font-medium text-[#C0C8D4]">Email Address</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="w-full h-[46px] px-3.5 rounded-[12px] border border-[#C0C8D4]/30 bg-[#0B1728]/75 text-white placeholder-[#C0C8D4]/60 focus:outline-none focus:border-[#00D9FF] focus:ring-2 focus:ring-[#00D9FF]/25"
                />
              </div>

              <div className="space-y-1">
                <label className="font-medium text-[#C0C8D4]">Password</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full h-[46px] pl-3.5 pr-10 rounded-[12px] border border-[#C0C8D4]/30 bg-[#0B1728]/75 text-white placeholder-[#C0C8D4]/60 focus:outline-none focus:border-[#00D9FF] focus:ring-2 focus:ring-[#00D9FF]/25"
                  />
                  <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C0C8D4]/80 hover:text-white">
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {password && (
                  <div className="space-y-1 pt-1">
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div className={`h-full transition-all ${strength.color}`} style={{ width: `${(strength.score / 5) * 100}%` }} />
                    </div>
                    <div className="text-[11px] text-[#C0C8D4]/80">Strength: {strength.label}</div>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="font-medium text-[#C0C8D4]">Confirm Password</label>
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full h-[46px] px-3.5 rounded-[12px] border border-[#C0C8D4]/30 bg-[#0B1728]/75 text-white placeholder-[#C0C8D4]/60 focus:outline-none focus:border-[#00D9FF] focus:ring-2 focus:ring-[#00D9FF]/25"
                />
              </div>

              <label className="flex items-start gap-2 text-[11px] text-[#C0C8D4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-[#C0C8D4]/40 accent-[#155E75]"
                />
                <span>
                  I agree to the{' '}
                  <button type="button" onClick={() => setLegalModal('terms')} className="text-[#00D9FF] hover:underline">
                    Terms of Service
                  </button>{' '}
                  and{' '}
                  <button type="button" onClick={() => setLegalModal('privacy')} className="text-[#00D9FF] hover:underline">
                    Privacy Policy
                  </button>.
                </span>
              </label>

              <button type="submit" disabled={busy} className="w-full h-[50px] rounded-[12px] bg-[#155E75] hover:bg-[#196f8a] text-white font-bold text-sm transition-colors disabled:opacity-60">
                {busy ? 'Creating Account...' : 'Create Account & Send Verification'}
              </button>

              <div className="text-center text-[12px] text-[#C0C8D4] pt-1">
                Already have an account?{' '}
                <button type="button" onClick={() => { setError(''); setErrorCode(''); setNotice(''); onModeChange('login'); }} className="hover:underline font-semibold text-[#00D9FF]">
                  Sign In
                </button>
              </div>
            </form>
          )}

          {/* EMAIL VERIFICATION */}
          {mode === 'verify' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-[12px] border border-[#C0C8D4]/20 bg-[#0B1728]/70 p-4 space-y-1.5 text-center">
                <MailCheck className="w-7 h-7 mx-auto text-[#00D9FF]" />
                <div className="font-semibold text-white">
                  {user?.email || email || 'Your email address'}
                </div>
                <div className="text-[#C0C8D4]/80">
                  Status: {user?.emailVerified ? 'Verified' : 'Verification pending'}
                </div>
              </div>

              <p className="text-[#C0C8D4] leading-relaxed">
                A verified email is required to access {BRANDING.appName}. Open the verification link sent by Firebase, then click <strong className="text-white">I&apos;ve Verified My Email</strong>.
              </p>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleCheckVerified}
                  disabled={busy}
                  className="w-full h-[50px] rounded-[12px] bg-[#155E75] hover:bg-[#196f8a] text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                  I&apos;ve Verified My Email
                </button>

                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={busy || cooldown > 0}
                  className="w-full h-[44px] rounded-[12px] border border-[#C0C8D4]/30 bg-[#101C2C]/75 hover:bg-[#16273d]/90 text-white font-medium disabled:opacity-50"
                >
                  {cooldown > 0 ? `Resend Verification Email (${cooldown}s)` : 'Resend Verification Email'}
                </button>
              </div>

              <div className="flex items-center justify-center pt-2 border-t border-[#C0C8D4]/15">
                <button
                  type="button"
                  onClick={async () => {
                    await signOut(auth);
                    onModeChange('login');
                  }}
                  className="inline-flex items-center gap-1.5 text-[#C0C8D4] hover:text-white hover:underline"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out &amp; Use Another Account
                </button>
              </div>
            </div>
          )}

          {/* FORGOT PASSWORD */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4 text-xs">
              <p className="text-[#C0C8D4] leading-relaxed">
                Enter your registered email address. Firebase will send a secure password reset link without revealing whether the account exists.
              </p>
              <div className="relative">
                <Mail className="w-5 h-5 text-[#C0C8D4]/75 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full h-[54px] pl-12 pr-4 rounded-[12px] border border-[#C0C8D4]/30 bg-[#0B1728]/75 text-[15px] text-white placeholder-[#C0C8D4]/65 focus:outline-none focus:border-[#00D9FF] focus:ring-2 focus:ring-[#00D9FF]/25"
                />
              </div>
              <button
                type="submit"
                disabled={busy || cooldown > 0}
                className="w-full h-[52px] rounded-[12px] bg-[#155E75] hover:bg-[#196f8a] text-white font-bold text-[15px] transition-colors disabled:opacity-60"
              >
                {cooldown > 0 ? `Resend Reset Email (${cooldown}s)` : 'Send Password Reset Email'}
              </button>
              <button
                type="button"
                onClick={() => { setError(''); setErrorCode(''); setNotice(''); onModeChange('login'); }}
                className="w-full text-center text-[#00D9FF] hover:text-[#67E8F9] hover:underline font-medium"
              >
                ← Back to Sign In
              </button>
            </form>
          )}

          {/* RESET PASSWORD */}
          {mode === 'reset' && (
            <form onSubmit={handleConfirmReset} className="space-y-3.5 text-xs">
              {resetCodeStatus === 'checking' && (
                <div className="text-center py-6 text-[#C0C8D4]">Verifying reset link with Firebase...</div>
              )}
              {resetCodeStatus === 'invalid' && (
                <div className="space-y-3">
                  <p className="text-[#C0C8D4]">
                    Request a new password reset email to continue.
                  </p>
                  <button
                    type="button"
                    onClick={() => { onClearOobCode?.(); onModeChange('forgot'); }}
                    className="w-full h-[50px] rounded-[12px] bg-[#155E75] hover:bg-[#196f8a] text-white font-bold"
                  >
                    Request New Reset Link
                  </button>
                </div>
              )}
              {resetCodeStatus === 'valid' && (
                <>
                  <div className="rounded-[12px] border border-[#00D9FF]/30 bg-[#0B1728]/75 px-3 py-2.5 flex items-center gap-2 text-[#C0C8D4]">
                    <KeyRound className="w-4 h-4 text-[#00D9FF] shrink-0" />
                    <span>Resetting password for <strong className="text-white">{resetEmail}</strong></span>
                  </div>
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="New password (min 8 chars)"
                    className="w-full h-[50px] px-3.5 rounded-[12px] border border-[#C0C8D4]/30 bg-[#0B1728]/75 text-white placeholder-[#C0C8D4]/65 focus:outline-none focus:border-[#00D9FF] focus:ring-2 focus:ring-[#00D9FF]/25"
                  />
                  {password && (
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div className={`h-full transition-all ${strength.color}`} style={{ width: `${(strength.score / 5) * 100}%` }} />
                    </div>
                  )}
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full h-[50px] px-3.5 rounded-[12px] border border-[#C0C8D4]/30 bg-[#0B1728]/75 text-white placeholder-[#C0C8D4]/65 focus:outline-none focus:border-[#00D9FF] focus:ring-2 focus:ring-[#00D9FF]/25"
                  />
                  <button type="submit" disabled={busy} className="w-full h-[52px] rounded-[12px] bg-[#155E75] hover:bg-[#196f8a] text-white font-bold text-[15px] transition-colors disabled:opacity-60">
                    {busy ? 'Updating...' : 'Confirm New Password'}
                  </button>
                </>
              )}
            </form>
          )}

        {/* Developer Branding & Legal Footer inside Auth Card */}
        <div className="pt-4 border-t border-[#C0C8D4]/15 space-y-2.5 text-center">
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-[11px] font-medium text-[#C0C8D4]/80">
              {BRANDING.developerCreditPrefix}
            </span>
            <span className="text-[13px] font-bold uppercase tracking-[0.1em] bg-gradient-to-r from-[#00D9FF] via-[#67E8F9] to-[#8B5CF6] bg-clip-text text-transparent">
              {BRANDING.developerName}
            </span>
          </div>
          <div className="text-[11px] text-[#C0C8D4]/65">
            {BRANDING.copyrightLine()}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[10.5px] text-[#C0C8D4]/60">
            <button type="button" onClick={() => setLegalModal('terms')} className="hover:text-[#00D9FF] hover:underline">
              Terms
            </button>
            <span>·</span>
            <button type="button" onClick={() => setLegalModal('privacy')} className="hover:text-[#00D9FF] hover:underline">
              Privacy
            </button>
            <span>·</span>
            <button type="button" onClick={() => setLegalModal('about')} className="hover:text-[#00D9FF] hover:underline">
              About Developer
            </button>
          </div>
          <div className="text-[10px] text-[#C0C8D4]/55 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            Firebase Auth ({FIREBASE_AUTH_DOMAIN})
          </div>
          <DeveloperCredit size="xs" theme="dark" className="sr-only" />
        </div>
      </div>

      <LegalModal kind={legalModal} onClose={() => setLegalModal(null)} />
    </div>
  );
};
