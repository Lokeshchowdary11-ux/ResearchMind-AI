import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import AuthenticatedApp from './AuthenticatedApp';
import { AuthViews, type AuthViewMode } from './components/AuthViews';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LabBackground } from './components/LabBackground';
import { auth, FIREBASE_INIT_STATUS, logAuthDebugEvent } from './lib/firebase';
import {
  buildPreservedActionUrl,
  isEmailActionPath,
  parseEmailActionParams,
  type ParsedEmailAction,
} from './lib/emailActionHandler';


const APPEARANCE_STORAGE_KEY = 'researchmind_appearance_v1';

function readPerformanceMode(): boolean {
  try {
    const saved = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!saved) return false;
    const parsed = JSON.parse(saved) as { performanceMode?: boolean };
    return Boolean(parsed.performanceMode);
  } catch {
    return false;
  }
}

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authConfigError, setAuthConfigError] = useState<string | null>(() => {
    if (!FIREBASE_INIT_STATUS.ok) {
      return (
        FIREBASE_INIT_STATUS.initError ||
        (FIREBASE_INIT_STATUS.missingKeys.length > 0
          ? `Firebase configuration missing: ${FIREBASE_INIT_STATUS.missingKeys.join(', ')}. Check firebase-applet-config.json.`
          : 'Firebase Authentication is not available. Please check your configuration.')
      );
    }
    return null;
  });
  const [actionParams, setActionParams] = useState<ParsedEmailAction>(() => {
    if (typeof window === 'undefined') {
      return parseEmailActionParams('', '/login');
    }
    return parseEmailActionParams(window.location.search, window.location.pathname);
  });
  const [authPath, setAuthPath] = useState<string>(() => {
    if (typeof window === 'undefined') return '/login';
    const parsed = parseEmailActionParams(window.location.search, window.location.pathname);
    if (parsed.status !== 'none') {
      return parsed.mode === 'resetPassword' ? '/reset-password' : '/auth/action';
    }
    return window.location.pathname;
  });
  const [authViewMode, setAuthViewMode] = useState<AuthViewMode>(() => {
    if (typeof window === 'undefined') return 'login';
    const parsed = parseEmailActionParams(window.location.search, window.location.pathname);
    if (parsed.status !== 'none') {
      return parsed.status === 'valid' && parsed.mode === 'resetPassword' ? 'reset' : 'action';
    }
    const p = window.location.pathname;
    if (p === '/register') return 'register';
    if (p === '/forgot-password') return 'forgot';
    if (p === '/reset-password') return 'reset';
    if (p === '/verify-email') return 'verify';
    if (p === '/auth/action' || p === '/__/auth/action') return 'action';
    return 'login';
  });
  const [oobCode, setOobCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const parsed = parseEmailActionParams(window.location.search, window.location.pathname);
    return parsed.status === 'valid' ? parsed.oobCode : null;
  });
  const performanceMode = useMemo(() => readPerformanceMode(), []);

  const clearActionParams = useCallback(() => {
    setOobCode(null);
    setActionParams(parseEmailActionParams('', '/login'));
    if (typeof window !== 'undefined' && window.location.search) {
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // sandboxed iframe may restrict history manipulation
      }
    }
  }, []);

  const navigateAuthPath = useCallback((mode: AuthViewMode, replace = false) => {
    const map: Record<AuthViewMode, string> = {
      login: '/login',
      register: '/register',
      forgot: '/forgot-password',
      reset: '/reset-password',
      verify: '/verify-email',
      action: '/auth/action',
    };
    const nextPath = map[mode];
    setAuthViewMode(mode);
    setAuthPath(nextPath);
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      try {
        if (replace) {
          window.history.replaceState({}, '', nextPath);
        } else {
          window.history.pushState({}, '', nextPath);
        }
      } catch {
        // sandboxed iframe may restrict history manipulation
      }
    }
  }, []);

  // Sync browser Back/Forward navigation with URL-aware auth routing (preserving action query params)
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseEmailActionParams(window.location.search, window.location.pathname);
      if (parsed.status !== 'none') {
        setActionParams(parsed);
        setOobCode(parsed.status === 'valid' ? parsed.oobCode : null);
        setAuthPath(parsed.status === 'valid' && parsed.mode === 'resetPassword' ? '/reset-password' : '/auth/action');
        setAuthViewMode(parsed.status === 'valid' && parsed.mode === 'resetPassword' ? 'reset' : 'action');
        return;
      }
      const p = window.location.pathname;
      setAuthPath(p);
      if (p === '/register') setAuthViewMode('register');
      else if (p === '/forgot-password') setAuthViewMode('forgot');
      else if (p === '/reset-password') setAuthViewMode('reset');
      else if (p === '/verify-email') setAuthViewMode('verify');
      else if (p === '/auth/action' || p === '/__/auth/action') setAuthViewMode('action');
      else setAuthViewMode('login');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Normalize active Firebase email action URL while PRESERVING mode, oobCode, apiKey, continueUrl, and lang
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (actionParams.status === 'none') return;
    const targetPath =
      actionParams.status === 'valid' && actionParams.mode === 'resetPassword'
        ? '/reset-password'
        : '/auth/action';
    const preserved = buildPreservedActionUrl(targetPath, actionParams);
    if (`${window.location.pathname}${window.location.search}` !== preserved) {
      try {
        window.history.replaceState({}, '', preserved);
      } catch {
        // sandboxed iframe may restrict history manipulation
      }
    }
  }, [actionParams]);

  // Firebase Auth listener only — Sign-in card renders IMMEDIATELY without waiting on Firebase, Firestore, Gemini, or APIs
  useEffect(() => {
    if (!auth) {
      setAuthConfigError(
        FIREBASE_INIT_STATUS.initError ||
          'Firebase Authentication failed to initialize. Verify Firebase configuration and Authorized Domains.'
      );
      return;
    }
    let unsub: (() => void) | undefined;
    try {
      unsub = onAuthStateChanged(
        auth,
        (user) => {
          setFirebaseUser(user);
          logAuthDebugEvent(
            'auth_state_changed',
            undefined,
            user ? (user.emailVerified ? 'signed-in-verified' : 'signed-in-unverified') : 'unauthenticated'
          );
          const liveAction = parseEmailActionParams(window.location.search, window.location.pathname);
          const actionActive = liveAction.status !== 'none';

          if (actionActive) {
            // Never redirect away or strip query params during an active email verification/reset/recovery link
            return;
          }

          if (user) {
            if (!user.emailVerified) {
              setAuthViewMode('verify');
              setAuthPath('/verify-email');
              if (window.location.pathname !== '/verify-email') {
                try {
                  window.history.replaceState({}, '', '/verify-email');
                } catch {
                  // ignore
                }
              }
            } else if (
              window.location.pathname === '/' ||
              window.location.pathname === '/login' ||
              window.location.pathname === '/register' ||
              window.location.pathname === '/forgot-password' ||
              window.location.pathname === '/verify-email' ||
              window.location.pathname === '/auth/action' ||
              window.location.pathname === '/__/auth/action'
            ) {
              try {
                window.history.replaceState({}, '', '/dashboard');
              } catch {
                // ignore
              }
              setAuthPath('/dashboard');
            }
          } else {
            const p = window.location.pathname;
            const allowedPublic =
              p === '/login' ||
              p === '/register' ||
              p === '/forgot-password' ||
              isEmailActionPath(p);
            if (!allowedPublic) {
              try {
                window.history.replaceState({}, '', '/login');
              } catch {
                // ignore
              }
              setAuthPath('/login');
              setAuthViewMode('login');
            }
          }
        },
        (err) => {
          setAuthConfigError(err?.message || 'Unable to verify authentication state. Please try signing in.');
          logAuthDebugEvent('auth_listener_error', undefined, err?.message);
        }
      );
    } catch (err) {
      setAuthConfigError(
        err instanceof Error ? err.message : 'Unable to initialize authentication listener.'
      );
    }
    return () => {
      try {
        unsub?.();
      } catch {
        // ignore
      }
    };
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      if (auth) await signOut(auth);
    } catch {
      // ignore
    }
    setFirebaseUser(null);
    setAuthViewMode('login');
    setAuthPath('/login');
    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState({}, '', '/login');
      } catch {
        // ignore
      }
    }
  }, []);

  const handleAuthenticatedSuccess = useCallback(() => {
    const user = auth?.currentUser ?? null;
    if (user && user.emailVerified) {
      setFirebaseUser(user);
      setAuthPath('/dashboard');
      if (typeof window !== 'undefined') {
        try {
          window.history.replaceState({}, '', '/dashboard');
        } catch {
          // ignore
        }
      }
    } else if (user && !user.emailVerified) {
      setFirebaseUser(user);
      navigateAuthPath('verify', true);
    }
  }, [navigateAuthPath]);

  // 1. Mandatory full-page Auth gate — rendered IMMEDIATELY on frame 1 (never stuck on SplashScreen)
  const hasActiveAction = actionParams.status !== 'none';
  const isResetWithCode =
    actionParams.status === 'valid' &&
    actionParams.mode === 'resetPassword' &&
    Boolean(oobCode);
  if (!firebaseUser || !firebaseUser.emailVerified || isResetWithCode || hasActiveAction) {
    const effectiveMode: AuthViewMode = isResetWithCode
      ? 'reset'
      : hasActiveAction
        ? 'action'
        : firebaseUser && !firebaseUser.emailVerified
          ? 'verify'
          : authViewMode === 'verify'
            ? 'login'
            : authViewMode;

    return (
      <ErrorBoundary>
        <LabBackground staticFallback={performanceMode} />
        <AuthViews
          mode={effectiveMode}
          onModeChange={(next) => navigateAuthPath(next, false)}
          user={firebaseUser}
          oobCode={oobCode}
          actionParams={actionParams}
          configError={authConfigError}
          onClearOobCode={clearActionParams}
          onAuthenticated={handleAuthenticatedSuccess}
          fullPage
        />
      </ErrorBoundary>
    );
  }

  // 2. Authenticated & Verified Dashboard (tool routes are code-split lazily inside AuthenticatedApp)
  return (
    <ErrorBoundary>
      <AuthenticatedApp
        firebaseUser={firebaseUser}
        onSignOut={handleSignOut}
        onNavigateAuth={navigateAuthPath}
      />
    </ErrorBoundary>
  );
}
