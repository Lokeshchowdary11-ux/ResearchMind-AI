import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type ActionCodeSettings } from 'firebase-admin/auth';
import { redactSensitiveText } from './security.ts';

interface AppletFirebaseConfig {
  projectId?: string;
  authDomain?: string;
}

function loadAppletConfig(): AppletFirebaseConfig {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as AppletFirebaseConfig;
      }
    } catch {
      // try next candidate
    }
  }
  return {};
}

function extractHost(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = trimmed.includes('://') ? new URL(trimmed) : new URL(`https://${trimmed}`);
    return u.hostname.toLowerCase();
  } catch {
    return null;
  }
}

let appletConfig = loadAppletConfig();
let PROJECT_ID = process.env.FIREBASE_PROJECT_ID?.trim() || appletConfig.projectId || '';
let AUTH_DOMAIN = appletConfig.authDomain || '';

const PERMANENT_ERROR_CODES = new Set<ActionLinkFailureCode>([
  'admin_unavailable',
  'admin_api_disabled',
  'iam_permission_denied',
]);
const CIRCUIT_OPEN_TTL_MS = 5 * 60 * 1000;
let permanentFailureUntilMs = 0;

function collectAllowedContinueHosts(): string[] {
  const hosts = [
    'gentle-casing-1m2sj.firebaseapp.com',
    'gentle-casing-1m2sj.web.app',
    'research-mind-ai-red.vercel.app',
    'ais-dev-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app',
    'ais-pre-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app',
    'ais-mob-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app',
    'researchmind-ai-617297989263.asia-southeast1.run.app',
  ];
  if (AUTH_DOMAIN) hosts.push(AUTH_DOMAIN.toLowerCase());
  const appHost = extractHost(process.env.APP_URL);
  if (appHost) hosts.push(appHost);
  const vercelHost = extractHost(process.env.VERCEL_URL);
  if (vercelHost) hosts.push(vercelHost);
  const prodVercelHost = extractHost(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  if (prodVercelHost) hosts.push(prodVercelHost);
  return hosts;
}

export const ALLOWED_CONTINUE_HOSTS: ReadonlySet<string> = new Set(collectAllowedContinueHosts());

let cachedApp: App | null = null;
let initErrorCode: string | null = null;

export function invalidateFirebaseAdminCache(): void {
  appletConfig = loadAppletConfig();
  PROJECT_ID = process.env.FIREBASE_PROJECT_ID?.trim() || appletConfig.projectId || '';
  AUTH_DOMAIN = appletConfig.authDomain || '';
  for (const h of collectAllowedContinueHosts()) {
    (ALLOWED_CONTINUE_HOSTS as Set<string>).add(h);
  }
  cachedApp = null;
  initErrorCode = null;
  lastAdminError = null;
  lastAdminErrorCode = null;
  permanentFailureUntilMs = 0;
}

function isPlaceholderProject(id: string): boolean {
  return !id || id === 'remixed-project-id' || id.startsWith('your-');
}

/**
 * Initializes Firebase Admin SDK once using Application Default Credentials (ADC).
 * Never requests, generates, reads, or commits service-account JSON keys.
 */
function ensureAdminApp(): App | null {
  if (cachedApp) return cachedApp;
  if (isPlaceholderProject(PROJECT_ID)) {
    initErrorCode = 'missing_project_id';
    return null;
  }
  try {
    cachedApp =
      getApps().length > 0
        ? getApp()
        : initializeApp({
            projectId: PROJECT_ID,
          });
    initErrorCode = null;
    return cachedApp;
  } catch (err) {
    initErrorCode = err instanceof Error ? redactSensitiveText(err.message) : 'admin_init_failed';
    return null;
  }
}

export interface FirebaseAdminStatus {
  projectId: string;
  authDomain: string;
  initialized: boolean;
  credentialSource: 'adc' | 'unavailable';
  requiredApi: string;
  requiresIamRole: string;
  actionLinkCircuitOpen: boolean;
  actionLinkCircuitRetryAfterSeconds: number;
  note: string;
  lastErrorCode: ActionLinkFailureCode | null;
  lastError: string | null;
}

let lastAdminError: string | null = null;
let lastAdminErrorCode: ActionLinkFailureCode | null = null;

export function getFirebaseAdminStatus(): FirebaseAdminStatus {
  const app = ensureAdminApp();
  const remainingMs = Math.max(0, permanentFailureUntilMs - Date.now());
  const circuitOpen = remainingMs > 0 && lastAdminErrorCode !== null;
  return {
    projectId: PROJECT_ID || 'unconfigured',
    authDomain: AUTH_DOMAIN || 'unconfigured',
    initialized: Boolean(app),
    credentialSource: app ? 'adc' : 'unavailable',
    requiredApi: 'identitytoolkit.googleapis.com',
    requiresIamRole: 'roles/firebaseauth.admin',
    actionLinkCircuitOpen: circuitOpen,
    actionLinkCircuitRetryAfterSeconds: circuitOpen ? Math.ceil(remainingMs / 1000) : 0,
    note: app
      ? lastAdminErrorCode === 'admin_api_disabled'
        ? 'Admin SDK initialized via ADC, but identitytoolkit.googleapis.com is disabled or inaccessible on the current runtime host project. Deploy to a user-owned runtime with a dedicated least-privilege service account (roles/firebaseauth.admin); client-side Firebase Auth emails remain active as fallback.'
        : lastAdminErrorCode === 'iam_permission_denied'
          ? 'Admin SDK initialized via ADC, but action-link generation requires roles/firebaseauth.admin on a user-owned Firebase project.'
          : 'Admin SDK initialized via Application Default Credentials (no service-account key stored).'
      : initErrorCode || 'Firebase Admin SDK is not initialized.',
    lastErrorCode: lastAdminErrorCode,
    lastError: lastAdminError,
  };
}

export function validateServerContinueUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_CONTINUE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildServerActionCodeSettings(originOrUrl?: string | null): ActionCodeSettings | undefined {
  const appUrlCandidate = originOrUrl
    ? validateServerContinueUrl(originOrUrl)
    : process.env.APP_URL
      ? validateServerContinueUrl(`${process.env.APP_URL.replace(/\/+$/, '')}/login`)
      : AUTH_DOMAIN
        ? validateServerContinueUrl(`https://${AUTH_DOMAIN}`)
        : null;

  if (!appUrlCandidate) return undefined;
  return {
    url: appUrlCandidate,
    handleCodeInApp: false,
  };
}

export type ActionLinkFailureCode =
  | 'admin_unavailable'
  | 'admin_api_disabled'
  | 'iam_permission_denied'
  | 'provider_disabled'
  | 'user_not_found'
  | 'invalid_email'
  | 'invalid_continue_url'
  | 'action_link_failed';

export type ActionLinkResult =
  | { ok: true; link: string }
  | { ok: false; code: ActionLinkFailureCode; sanitizedMessage: string };

function classifyAdminError(err: unknown): { code: ActionLinkFailureCode; sanitizedMessage: string } {
  const rawCode =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const lower = `${rawCode} ${rawMsg}`.toLowerCase();

  if (
    lower.includes('identitytoolkit.googleapis.com') ||
    lower.includes('has not been used in project') ||
    lower.includes('is disabled') ||
    lower.includes('service_disabled')
  ) {
    return {
      code: 'admin_api_disabled',
      sanitizedMessage:
        'Identity Toolkit API is not enabled or accessible for the current runtime project identity. Firebase Admin action-link generation requires a properly configured runtime project rather than a shared preview service account.',
    };
  }
  if (
    lower.includes('permission') ||
    lower.includes('insufficient-permission') ||
    lower.includes('forbidden') ||
    lower.includes('403') ||
    lower.includes('credential')
  ) {
    return {
      code: 'iam_permission_denied',
      sanitizedMessage:
        'Firebase Admin SDK lacks permission (roles/firebaseauth.admin) to generate action links on this project.',
    };
  }
  if (lower.includes('operation-not-allowed') || lower.includes('password_login_disabled')) {
    return {
      code: 'provider_disabled',
      sanitizedMessage: 'Email/Password sign-in provider is disabled in Firebase Console.',
    };
  }
  if (lower.includes('user-not-found') || lower.includes('email-not-found')) {
    return {
      code: 'user_not_found',
      sanitizedMessage: 'No account found for that email address.',
    };
  }
  if (lower.includes('invalid-email')) {
    return {
      code: 'invalid_email',
      sanitizedMessage: 'Invalid email address format.',
    };
  }
  if (lower.includes('unauthorized-continue-uri') || lower.includes('invalid-continue-uri')) {
    return {
      code: 'invalid_continue_url',
      sanitizedMessage: 'Redirect destination is not authorized in Firebase Console.',
    };
  }
  return {
    code: 'action_link_failed',
    sanitizedMessage: redactSensitiveText(rawMsg || 'Unable to generate Firebase action link.'),
  };
}

/**
 * Generates a single-use Firebase email verification or password reset link on the backend.
 * CRITICAL: Returned link must ONLY be passed directly to the email provider and MUST NEVER
 * be logged, persisted in delivery logs, or returned in HTTP responses.
 */
export async function generateSecureEmailActionLink(
  kind: 'verifyEmail' | 'resetPassword',
  email: string,
  continueUrl?: string | null
): Promise<ActionLinkResult> {
  const app = ensureAdminApp();
  if (!app) {
    lastAdminErrorCode = 'admin_unavailable';
    lastAdminError = 'Firebase Admin SDK could not initialize (missing project ID or credentials).';
    return { ok: false, code: 'admin_unavailable', sanitizedMessage: lastAdminError };
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { ok: false, code: 'invalid_email', sanitizedMessage: 'Invalid email address format.' };
  }

  // Fail fast during cooldown after a permanent API/IAM failure instead of retrying every request.
  if (
    permanentFailureUntilMs > Date.now() &&
    lastAdminErrorCode &&
    PERMANENT_ERROR_CODES.has(lastAdminErrorCode) &&
    lastAdminError
  ) {
    return {
      ok: false,
      code: lastAdminErrorCode,
      sanitizedMessage: lastAdminError,
    };
  }

  const settings = buildServerActionCodeSettings(continueUrl);

  try {
    const adminAuth = getAuth(app);
    const link =
      kind === 'verifyEmail'
        ? await adminAuth.generateEmailVerificationLink(normalizedEmail, settings)
        : await adminAuth.generatePasswordResetLink(normalizedEmail, settings);

    lastAdminError = null;
    lastAdminErrorCode = null;
    permanentFailureUntilMs = 0;
    return { ok: true, link };
  } catch (err) {
    const classified = classifyAdminError(err);
    lastAdminErrorCode = classified.code;
    lastAdminError = classified.sanitizedMessage;
    if (PERMANENT_ERROR_CODES.has(classified.code)) {
      permanentFailureUntilMs = Date.now() + CIRCUIT_OPEN_TTL_MS;
    }
    return { ok: false, ...classified };
  }
}

/**
 * One-time, non-mutating capability check against a synthetic nonexistent UID.
 * - Returns `true` when Admin SDK reaches Firebase Auth (e.g., `user-not-found`).
 * - Opens the permanent-error circuit breaker immediately when Identity Toolkit API
 *   or IAM permissions are unavailable, so even the first user request selects
 *   native Firebase Authentication emails cleanly with zero cold-start 403s.
 */
export async function probeAdminActionLinkCapability(): Promise<boolean> {
  const app = ensureAdminApp();
  if (!app) {
    lastAdminErrorCode = 'admin_unavailable';
    lastAdminError = 'Firebase Admin SDK could not initialize (missing project ID or credentials).';
    permanentFailureUntilMs = Date.now() + CIRCUIT_OPEN_TTL_MS;
    return false;
  }
  try {
    await getAuth(app).getUser('__rm_capability_probe__');
    lastAdminError = null;
    lastAdminErrorCode = null;
    permanentFailureUntilMs = 0;
    return true;
  } catch (err) {
    const classified = classifyAdminError(err);
    if (classified.code === 'user_not_found') {
      lastAdminError = null;
      lastAdminErrorCode = null;
      permanentFailureUntilMs = 0;
      return true;
    }
    if (PERMANENT_ERROR_CODES.has(classified.code)) {
      lastAdminErrorCode = classified.code;
      lastAdminError = classified.sanitizedMessage;
      permanentFailureUntilMs = Date.now() + CIRCUIT_OPEN_TTL_MS;
      return false;
    }
    // Transient errors leave the circuit closed
    return false;
  }
}
