import {
  applyActionCode,
  checkActionCode,
  reload,
  type ActionCodeSettings,
  type Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export type SupportedEmailActionMode = 'verifyEmail' | 'resetPassword' | 'recoverEmail';

export type EmailActionStatus =
  | 'none'
  | 'valid'
  | 'invalid_mode'
  | 'missing_code'
  | 'api_key_mismatch';

export interface ParsedEmailAction {
  status: EmailActionStatus;
  mode: SupportedEmailActionMode | null;
  rawMode: string | null;
  oobCode: string | null;
  apiKey: string | null;
  continueUrl: string | null;
  rawContinueUrlRejected: boolean;
  lang: string | null;
  sourcePath: string;
}

export interface VerifyEmailActionResult {
  ok: true;
  email: string | null;
  userRefreshed: boolean;
  tokenRefreshed: boolean;
}

export interface RecoverEmailActionResult {
  ok: true;
  restoredEmail: string | null;
  previousEmail: string | null;
}

/**
 * Exact allowlist of authorized Firebase & ResearchMind AI hostnames.
 * Prevents open-redirect attacks via crafted continueUrl parameters.
 */
export const ALLOWED_ACTION_HOSTS: ReadonlySet<string> = new Set([
  'gentle-casing-1m2sj.firebaseapp.com',
  'gentle-casing-1m2sj.web.app',
  'research-mind-ai-red.vercel.app',
  'ais-dev-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app',
  'ais-pre-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app',
  'ais-mob-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app',
  'researchmind-ai-617297989263.asia-southeast1.run.app',
  ...(firebaseConfig.authDomain ? [firebaseConfig.authDomain.toLowerCase()] : []),
]);

const ACTION_PATHS: ReadonlySet<string> = new Set([
  '/auth/action',
  '/__/auth/action',
  '/verify-email',
  '/reset-password',
]);

export function isEmailActionPath(pathname: string): boolean {
  return ACTION_PATHS.has(pathname);
}

/**
 * Strictly validates a redirect destination against the allowlist.
 * Accepts:
 *  - Safe single-slash relative paths (e.g. "/login", "/dashboard")
 *  - HTTPS URLs whose exact hostname is in ALLOWED_ACTION_HOSTS
 * Rejects javascript:, data:, protocol-relative //host, credentials in URL, and unlisted domains.
 */
export function validateContinueUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1024) return null;

  // Safe relative path (single leading slash, never protocol-relative //)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    // Allow plain HTTP only for explicit localhost/loopback dev testing
    const isLoopback =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isLoopback) return null;
  }

  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1') {
    return parsed.toString();
  }

  if (!ALLOWED_ACTION_HOSTS.has(host)) return null;
  return parsed.toString();
}

/**
 * Builds Firebase ActionCodeSettings using an allowlisted HTTPS origin.
 * Uses handleCodeInApp: false so Firebase's official hosted action handler completes reliably
 * unless Firebase Console's email template explicitly routes to this app's custom /auth/action route.
 * Returns undefined if the current origin is not allowlisted, letting Firebase use its default handler.
 */
export function buildActionCodeSettings(
  targetPath = '/login',
  originOverride?: string
): ActionCodeSettings | undefined {
  const safePath = targetPath.startsWith('/') && !targetPath.startsWith('//') ? targetPath : '/login';
  const origin =
    originOverride ?? (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  if (!origin) return undefined;

  const candidate = `${origin.replace(/\/+$/, '')}${safePath}`;
  const validated = validateContinueUrl(candidate);
  if (!validated) return undefined;

  return {
    url: validated,
    handleCodeInApp: false,
  };
}

/**
 * Normalizes query strings where email scanners/clients HTML-escaped "&" as "&amp;".
 */
function normalizeSearchString(search: string): string {
  if (!search) return '';
  const stripped = search.startsWith('?') ? search.slice(1) : search;
  return stripped.replace(/&amp;/gi, '&');
}

function isSupportedMode(mode: string | null): mode is SupportedEmailActionMode {
  return mode === 'verifyEmail' || mode === 'resetPassword' || mode === 'recoverEmail';
}

/**
 * Parses Firebase email action parameters without dropping mode, oobCode, apiKey, continueUrl, or lang.
 * Also handles malformed/missing mode links gracefully instead of letting routing discard them.
 */
export function parseEmailActionParams(
  search: string,
  pathname = '/',
  expectedApiKey: string = firebaseConfig.apiKey
): ParsedEmailAction {
  const params = new URLSearchParams(normalizeSearchString(search));
  const rawMode = params.get('mode')?.trim() || null;
  const oobCode = params.get('oobCode')?.trim() || null;
  const apiKey = params.get('apiKey')?.trim() || null;
  const rawContinue = params.get('continueUrl');
  const lang = params.get('lang')?.trim() || null;

  const hasAnyActionParam = Boolean(rawMode || oobCode || params.has('apiKey') || rawContinue);
  const onStrictActionPath = pathname === '/auth/action' || pathname === '/__/auth/action';

  if (!hasAnyActionParam && !onStrictActionPath) {
    return {
      status: 'none',
      mode: null,
      rawMode: null,
      oobCode: null,
      apiKey: null,
      continueUrl: null,
      rawContinueUrlRejected: false,
      lang: null,
      sourcePath: pathname,
    };
  }

  const continueUrl = validateContinueUrl(rawContinue);
  const rawContinueUrlRejected = Boolean(rawContinue && !continueUrl);

  if (!rawMode || !isSupportedMode(rawMode)) {
    return {
      status: 'invalid_mode',
      mode: null,
      rawMode,
      oobCode,
      apiKey,
      continueUrl,
      rawContinueUrlRejected,
      lang,
      sourcePath: pathname,
    };
  }

  if (!oobCode) {
    return {
      status: 'missing_code',
      mode: rawMode,
      rawMode,
      oobCode: null,
      apiKey,
      continueUrl,
      rawContinueUrlRejected,
      lang,
      sourcePath: pathname,
    };
  }

  if (apiKey && expectedApiKey && apiKey !== expectedApiKey) {
    return {
      status: 'api_key_mismatch',
      mode: rawMode,
      rawMode,
      oobCode,
      apiKey,
      continueUrl,
      rawContinueUrlRejected,
      lang,
      sourcePath: pathname,
    };
  }

  return {
    status: 'valid',
    mode: rawMode,
    rawMode,
    oobCode,
    apiKey,
    continueUrl,
    rawContinueUrlRejected,
    lang,
    sourcePath: pathname,
  };
}

/**
 * Reconstructs a URL preserving all Firebase email action query parameters.
 */
export function buildPreservedActionUrl(pathname: string, action: ParsedEmailAction): string {
  const qs = new URLSearchParams();
  if (action.rawMode) qs.set('mode', action.rawMode);
  if (action.oobCode) qs.set('oobCode', action.oobCode);
  if (action.apiKey) qs.set('apiKey', action.apiKey);
  if (action.continueUrl) qs.set('continueUrl', action.continueUrl);
  if (action.lang) qs.set('lang', action.lang);
  const query = qs.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * Redacts sensitive auth action query parameters and tokens from log strings.
 */
export function redactAuthSecrets(input: string): string {
  if (!input) return '';
  return input
    .replace(/([?&](?:oobCode|apiKey|idToken|token)=)[^&\s#]+/gi, '$1[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]');
}

/**
 * Executes Firebase email verification using checkActionCode -> applyActionCode,
 * then reloads the signed-in user and forces a fresh ID token so email_verified updates immediately.
 * Never bypasses verification.
 */
export async function executeVerifyEmailAction(
  auth: Auth,
  oobCode: string
): Promise<VerifyEmailActionResult> {
  const info = await checkActionCode(auth, oobCode);
  if (info.operation !== 'VERIFY_EMAIL') {
    const err = new Error('This action link is not valid for email verification.') as Error & {
      code?: string;
    };
    err.code = 'auth/invalid-action-code';
    throw err;
  }

  await applyActionCode(auth, oobCode);

  let userRefreshed = false;
  let tokenRefreshed = false;
  if (auth.currentUser) {
    try {
      await reload(auth.currentUser);
      userRefreshed = true;
    } catch {
      // User may be signed out or on a different device; verification still succeeded on server
    }
    try {
      await auth.currentUser.getIdToken(true);
      tokenRefreshed = true;
    } catch {
      // Caller can re-authenticate or refresh manually
    }
  }

  return {
    ok: true,
    email: info.data.email ?? null,
    userRefreshed,
    tokenRefreshed,
  };
}

/**
 * Executes Firebase email recovery (reverting an unauthorized email change)
 * using checkActionCode -> applyActionCode.
 */
export async function executeRecoverEmailAction(
  auth: Auth,
  oobCode: string
): Promise<RecoverEmailActionResult> {
  const info = await checkActionCode(auth, oobCode);
  if (info.operation !== 'RECOVER_EMAIL') {
    const err = new Error('This action link is not valid for email recovery.') as Error & {
      code?: string;
    };
    err.code = 'auth/invalid-action-code';
    throw err;
  }

  const restoredEmail = info.data.email ?? null;
  const previousEmail = info.data.previousEmail ?? null;
  await applyActionCode(auth, oobCode);

  return {
    ok: true,
    restoredEmail,
    previousEmail,
  };
}
