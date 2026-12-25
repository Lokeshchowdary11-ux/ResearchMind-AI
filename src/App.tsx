import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AuthViews, type AuthViewMode } from './components/AuthViews';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LabBackground } from './components/LabBackground';
import { SplashScreen } from './components/SplashScreen';
import { auth, FIREBASE_INIT_STATUS, logAuthDebugEvent } from './lib/firebase';

const AuthenticatedApp = lazy(() => import('./AuthenticatedApp'));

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
  const [authPath, setAuthPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/login'
  );
  const [authViewMode, setAuthViewMode] = useState<AuthViewMode>(() => {
    if (typeof window === 'undefined') return 'login';
    const p = window.location.pathname;
    if (p === '/register') return 'register';
    if (p === '/forgot-password') return 'forgot';
    if (p === '/reset-password') return 'reset';
    if (p === '/verify-email') return 'verify';
    return 'login';
  });
  const [oobCode, setOobCode] = useState<string | null>(null);
  const performanceMode = useMemo(() => readPerformanceMode(), []);

  const navigateAuthPath = useCallback((mode: AuthViewMode, replace = false) => {
    const map: Record<AuthViewMode, string> = {
      login: '/login',
      register: '/register',
      forgot: '/forgot-password',
      reset: '/reset-password',
      verify: '/verify-email',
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

  // Sync browser Back/Forward navigation with URL-aware auth routing
  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname;
      setAuthPath(p);
      if (p === '/register') setAuthViewMode('register');
      else if (p === '/forgot-password') setAuthViewMode('forgot');
      else if (p === '/reset-password') setAuthViewMode('reset');
      else if (p === '/verify-email') setAuthViewMode('verify');
      else setAuthViewMode('login');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Detect Firebase password reset action URL (?mode=resetPassword&oobCode=...)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('mode');
      const code = params.get('oobCode');
      if (mode === 'resetPassword' && code) {
        setOobCode(code);
        setAuthViewMode('reset');
        setAuthPath('/reset-password');
        window.history.replaceState({}, '', '/reset-password');
      }
    } catch {
      // ignore
    }
  }, []);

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
              window.location.pathname === '/verify-email'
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
              p === '/reset-password';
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
  const isResetWithCode = authPath === '/reset-password' && Boolean(oobCode);
  if (!firebaseUser || !firebaseUser.emailVerified || isResetWithCode) {
    const effectiveMode: AuthViewMode = isResetWithCode
      ? 'reset'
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
          configError={authConfigError}
          onClearOobCode={() => setOobCode(null)}
          onAuthenticated={handleAuthenticatedSuccess}
          fullPage
        />
      </ErrorBoundary>
    );
  }

  // 2. Authenticated & Verified Dashboard (lazy-loaded only after sign-in)
  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <>
            <LabBackground staticFallback={performanceMode} />
            <SplashScreen
              visible={true}
              checks={[
                { label: 'Firebase Configuration', status: FIREBASE_INIT_STATUS.ok ? 'ok' : 'warn' },
                { label: 'Authentication Listener', status: 'ok' },
                { label: 'Loading Research Workspace', status: 'checking' },
              ]}
              onDismiss={() => {}}
              dismissLabel="Loading..."
            />
          </>
        }
      >
        <AuthenticatedApp
          firebaseUser={firebaseUser}
          onSignOut={handleSignOut}
          onNavigateAuth={navigateAuthPath}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
