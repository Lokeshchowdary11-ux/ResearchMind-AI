import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { redactAuthSecrets } from './emailActionHandler';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface FirebaseConfigValidation {
  ok: boolean;
  missingKeys: string[];
  projectId: string;
  authDomain: string;
  databaseId: string;
  storageBucket: string;
  hasApiKey: boolean;
  hasOAuthClientId: boolean;
  hasAppId: boolean;
  duplicateAppReused: boolean;
  initError: string | null;
}

const REQUIRED_KEYS = [
  'projectId',
  'appId',
  'apiKey',
  'authDomain',
  'firestoreDatabaseId',
  'storageBucket',
  'messagingSenderId',
] as const;

const cfgRecord = firebaseConfig as Record<string, unknown>;
const missingKeys = REQUIRED_KEYS.filter(
  (k) => typeof cfgRecord[k] !== 'string' || String(cfgRecord[k]).trim().length === 0
);

const existingAppsCount = getApps().length;
let initError: string | null = null;
let appInstance: FirebaseApp;
let authInstance: Auth;
let dbInstance: Firestore;
let storageInstance: FirebaseStorage;

try {
  appInstance = existingAppsCount > 0 ? getApp() : initializeApp(firebaseConfig);
} catch (err) {
  initError = err instanceof Error ? err.message : 'Firebase initialization failed.';
  try {
    appInstance = getApps()[0] ?? initializeApp(firebaseConfig, 'researchmind-recovery');
  } catch (err2) {
    initError = err2 instanceof Error ? err2.message : initError;
    appInstance = undefined as unknown as FirebaseApp;
  }
}

try {
  authInstance = getAuth(appInstance);
} catch (err) {
  initError = initError || (err instanceof Error ? err.message : 'Firebase Auth initialization failed.');
  authInstance = undefined as unknown as Auth;
}

try {
  // Always pass explicit firestoreDatabaseId from firebase-applet-config.json
  dbInstance = getFirestore(appInstance, firebaseConfig.firestoreDatabaseId);
} catch (err) {
  initError = initError || (err instanceof Error ? err.message : 'Firestore initialization failed.');
  dbInstance = undefined as unknown as Firestore;
}

try {
  storageInstance = getStorage(appInstance);
} catch (err) {
  initError = initError || (err instanceof Error ? err.message : 'Firebase Storage initialization failed.');
  storageInstance = undefined as unknown as FirebaseStorage;
}

export const firebaseApp: FirebaseApp = appInstance;
export const auth: Auth = authInstance;
export const db: Firestore = dbInstance;
export const storage: FirebaseStorage = storageInstance;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const FIREBASE_AUTH_DOMAIN = firebaseConfig.authDomain;
export const FIREBASE_STORAGE_BUCKET = firebaseConfig.storageBucket;

export const FIREBASE_INIT_STATUS: FirebaseConfigValidation = {
  ok: missingKeys.length === 0 && !initError && Boolean(authInstance),
  missingKeys: [...missingKeys],
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  databaseId: firebaseConfig.firestoreDatabaseId,
  storageBucket: firebaseConfig.storageBucket,
  hasApiKey: Boolean(firebaseConfig.apiKey),
  hasOAuthClientId: Boolean(cfgRecord.oAuthClientId),
  hasAppId: Boolean(firebaseConfig.appId),
  duplicateAppReused: existingAppsCount > 0,
  initError,
};

export function validateFirebaseConfig(): FirebaseConfigValidation {
  return FIREBASE_INIT_STATUS;
}

export function isEmbeddedInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface AuthDebugEntry {
  timestamp: string;
  event: string;
  code?: string;
  note?: string;
}

const authDebugLog: AuthDebugEntry[] = [];

export function logAuthDebugEvent(event: string, code?: string, note?: string): void {
  authDebugLog.unshift({
    timestamp: new Date().toISOString(),
    event: redactAuthSecrets(event),
    code: code ? redactAuthSecrets(code) : undefined,
    note: note ? redactAuthSecrets(note).slice(0, 180) : undefined,
  });
  if (authDebugLog.length > 25) authDebugLog.length = 25;
}

export function getAuthDebugLog(): AuthDebugEntry[] {
  return [...authDebugLog];
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type FirestoreHealthStatus = 'checking' | 'connected' | 'offline' | 'error';

export async function testFirestoreConnection(): Promise<{
  status: FirestoreHealthStatus;
  detail: string;
}> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { status: 'connected', detail: `Connected to ${FIREBASE_DATABASE_ID}` };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('the client is offline')) {
      return {
        status: 'offline',
        detail: 'Firestore client reports offline. Check network or Firebase config.',
      };
    }
    // A permission-denied response proves the Firestore endpoint is live and enforcing rules.
    if (
      msg.toLowerCase().includes('permission') ||
      msg.toLowerCase().includes('missing or insufficient')
    ) {
      return {
        status: 'connected',
        detail: `Reachable & enforcing rules (${FIREBASE_DATABASE_ID})`,
      };
    }
    return { status: 'error', detail: msg };
  }
}

export function extractAuthErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
}

export function formatFirebaseAuthError(error: unknown, hostnameOverride?: string): string {
  const code = extractAuthErrorCode(error);
  const host =
    hostnameOverride ??
    (typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'this domain');

  switch (code) {
    case 'auth/internal-error':
      return 'Google Sign-In hit an internal authentication error. This is usually caused by embedded preview iframe restrictions, third-party cookie blocking, strict CSP/extensions, or Firebase Console OAuth configuration. Try "Open in Standalone Tab", click "Try Redirect Sign-In", or check Authorized Domains and Google provider settings in Firebase Console.';
    case 'auth/unauthorized-domain':
      return `This domain (${host}) is not authorized in Firebase Console → Authentication → Settings → Authorized domains. Add it and retry.`;
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site, use "Try Redirect Sign-In", or open the app in a standalone tab.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing authentication.';
    case 'auth/cancelled-popup-request':
      return 'A previous sign-in popup was superseded or cancelled. Wait a moment and try again once.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled in Firebase Console (Authentication → Sign-in method). Enable Google or Email/Password and retry.';
    case 'auth/invalid-api-key':
      return 'The Firebase API key appears invalid or misconfigured. Check project configuration.';
    case 'auth/app-not-authorized':
      return `This application is not authorized to use Firebase Authentication on ${host}. Check API key HTTP referrer restrictions and Authorized Domains.`;
    case 'auth/network-request-failed':
      return 'Network request failed while contacting Firebase Auth. Check your internet connection, VPN, ad-blocker, or firewall settings.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Sign in with the original provider first.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters combining uppercase letters, numbers, and symbols.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts detected. Please wait a few minutes before trying again.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign back in (or re-verify your password) before making this sensitive change.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact the workspace administrator for assistance.';
    case 'auth/expired-action-code':
      return 'This verification or password reset link has expired. Request a new email.';
    case 'auth/invalid-action-code':
      return 'This link is invalid or has already been used. Request a fresh email.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is blocked or unsupported. Enable cookies/storage or open this app in a standalone browser tab.';
    case 'auth/credential-already-in-use':
      return 'This credential is already linked to another user account.';
    case 'auth/missing-or-invalid-nonce':
      return 'Sign-in security check failed (invalid nonce). Please retry authentication.';
    default:
      if (error instanceof Error && error.message) {
        return error.message.length > 220 ? 'Authentication request failed. Please retry.' : error.message;
      }
      return 'Authentication request failed. Please try again.';
  }
}

export function isRecoverableGoogleAuthError(code: string): boolean {
  return new Set([
    'auth/internal-error',
    'auth/popup-blocked',
    'auth/popup-closed-by-user',
    'auth/unauthorized-domain',
    'auth/network-request-failed',
    'auth/web-storage-unsupported',
    'auth/cancelled-popup-request',
  ]).has(code);
}
