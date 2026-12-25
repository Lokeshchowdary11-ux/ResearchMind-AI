import { sendEmailVerification, sendPasswordResetEmail, type User } from 'firebase/auth';
import { buildActionCodeSettings } from './emailActionHandler';
import { auth } from './firebase';

export interface TransactionalSendOutcome {
  ok: boolean;
  provider: 'resend' | 'firebase_native' | 'firebase_fallback';
  mode?: 'test' | 'production';
  status?: string;
  resendMessageId?: string;
  blockedTestRecipient?: boolean;
  rateLimited?: boolean;
  retryAfterSeconds?: number;
  errorCode?: string;
  error?: string;
}

interface ProviderSelectionCache {
  authEmailProvider: 'resend' | 'firebase_native';
  mode?: 'test' | 'production';
  reason?: string;
  expiresAtMs: number;
}

let cachedProviderSelection: ProviderSelectionCache | null = null;
const PROVIDER_CACHE_TTL_MS = 60_000;

export function invalidateAuthEmailProviderCache(): void {
  cachedProviderSelection = null;
}

async function resolveClientAuthEmailProvider(): Promise<{
  authEmailProvider: 'resend' | 'firebase_native';
  mode?: 'test' | 'production';
  reason?: string;
}> {
  if (cachedProviderSelection && Date.now() < cachedProviderSelection.expiresAtMs) {
    return {
      authEmailProvider: cachedProviderSelection.authEmailProvider,
      mode: cachedProviderSelection.mode,
      reason: cachedProviderSelection.reason,
    };
  }
  try {
    const res = await fetch('/api/email/status', { method: 'GET' });
    if (!res.ok) {
      return { authEmailProvider: 'firebase_native' };
    }
    const data = (await res.json()) as {
      authEmailProvider?: 'resend' | 'firebase_native';
      emailMode?: 'test' | 'production';
      authEmailProviderReason?: string;
    };
    const choice: 'resend' | 'firebase_native' =
      data.authEmailProvider === 'resend' ? 'resend' : 'firebase_native';
    cachedProviderSelection = {
      authEmailProvider: choice,
      mode: data.emailMode,
      reason: data.authEmailProviderReason,
      expiresAtMs: Date.now() + PROVIDER_CACHE_TTL_MS,
    };
    return {
      authEmailProvider: choice,
      mode: data.emailMode,
      reason: data.authEmailProviderReason,
    };
  } catch {
    return { authEmailProvider: 'firebase_native' };
  }
}

function getSafeContinueUrl(): string | undefined {
  if (typeof window === 'undefined' || !window.location?.origin) return undefined;
  return `${window.location.origin.replace(/\/+$/, '')}/login`;
}

/**
 * Dispatches verification email using the securely selected provider:
 * - Native Firebase Auth (`sendEmailVerification`) whenever Firebase Admin SDK permissions
 *   or valid Resend credentials are unavailable (free, real email verification enforced).
 * - Resend (backed by Firebase Admin SDK link generation) ONLY when both are available.
 * Respects server 429 cooldowns and strict 403 test-recipient pinning when Resend is active.
 */
export async function sendVerificationEmailViaServer(
  user: User,
  purpose: 'registration' | 'verification' | 'verification_resend'
): Promise<TransactionalSendOutcome> {
  const selected = await resolveClientAuthEmailProvider();
  if (selected.authEmailProvider === 'firebase_native') {
    await sendEmailVerification(user, buildActionCodeSettings('/login'));
    return {
      ok: true,
      provider: 'firebase_native',
      mode: selected.mode,
      status: 'sent',
    };
  }

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/email/send-verification', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        purpose,
        continueUrl: getSafeContinueUrl(),
      }),
    });

    const body = (await res.json().catch(() => ({}))) as {
      mode?: 'test' | 'production';
      code?: string;
      status?: string;
      resendMessageId?: string;
      retryAfterSeconds?: number;
      fallbackEligible?: boolean;
      error?: string;
    };

    if (res.ok) {
      return {
        ok: true,
        provider: 'resend',
        mode: body.mode,
        status: body.status || 'sent',
        resendMessageId: body.resendMessageId,
      };
    }

    if (res.status === 403) {
      const isRecipientMismatch =
        body.code === 'test_recipient_mismatch' || body.status === 'blocked_test_recipient';
      return {
        ok: false,
        provider: 'resend',
        mode: body.mode,
        status: body.status || (isRecipientMismatch ? 'blocked_test_recipient' : 'forbidden'),
        blockedTestRecipient: isRecipientMismatch,
        errorCode: body.code || (isRecipientMismatch ? 'test_recipient_mismatch' : 'forbidden'),
        error:
          body.error ||
          (isRecipientMismatch
            ? 'Test mode only permits sending to the configured Resend account test recipient.'
            : 'Request was denied by server security policy (HTTP 403).'),
      };
    }

    if (res.status === 429) {
      return {
        ok: false,
        provider: 'resend',
        mode: body.mode,
        status: 'rate_limited',
        rateLimited: true,
        errorCode: body.code || 'rate_limited',
        retryAfterSeconds: body.retryAfterSeconds || 60,
        error: body.error || 'Please wait before requesting another verification email.',
      };
    }

    if (body.fallbackEligible) {
      invalidateAuthEmailProviderCache();
      await sendEmailVerification(user, buildActionCodeSettings('/login'));
      return {
        ok: true,
        provider: 'firebase_fallback',
        mode: body.mode,
        status: 'firebase_fallback',
      };
    }

    return {
      ok: false,
      provider: 'resend',
      mode: body.mode,
      status: body.status || 'failed',
      errorCode: body.code,
      error: body.error || 'Unable to send verification email right now.',
    };
  } catch (err) {
    if (err instanceof TypeError) {
      invalidateAuthEmailProviderCache();
      await sendEmailVerification(user, buildActionCodeSettings('/login'));
      return { ok: true, provider: 'firebase_fallback', status: 'firebase_fallback' };
    }
    throw err;
  }
}

/**
 * Dispatches password reset email using the securely selected provider:
 * - Native Firebase Auth (`sendPasswordResetEmail`) whenever Admin SDK / Resend is unavailable.
 * - Resend ONLY when both Resend credentials and Firebase Admin permissions are available.
 * Preserves anti-enumeration behavior, 429 cooldowns, and strict 403 test-recipient pinning.
 */
export async function sendPasswordResetViaServer(email: string): Promise<TransactionalSendOutcome> {
  const normalized = email.trim();
  const selected = await resolveClientAuthEmailProvider();
  if (selected.authEmailProvider === 'firebase_native') {
    if (auth) {
      try {
        await sendPasswordResetEmail(auth, normalized, buildActionCodeSettings('/login'));
      } catch {
        // Deliberately suppress account-enumeration errors
      }
    }
    return {
      ok: true,
      provider: 'firebase_native',
      mode: selected.mode,
      status: 'sent',
    };
  }

  try {
    const res = await fetch('/api/email/send-password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: normalized,
        continueUrl: getSafeContinueUrl(),
      }),
    });

    const body = (await res.json().catch(() => ({}))) as {
      mode?: 'test' | 'production';
      code?: string;
      status?: string;
      resendMessageId?: string;
      retryAfterSeconds?: number;
      fallbackEligible?: boolean;
      error?: string;
    };

    if (res.ok) {
      return {
        ok: true,
        provider: 'resend',
        mode: body.mode,
        status: body.status || 'sent',
        resendMessageId: body.resendMessageId,
      };
    }

    if (res.status === 403) {
      const isRecipientMismatch =
        body.code === 'test_recipient_mismatch' || body.status === 'blocked_test_recipient';
      return {
        ok: false,
        provider: 'resend',
        mode: body.mode,
        status: body.status || (isRecipientMismatch ? 'blocked_test_recipient' : 'forbidden'),
        blockedTestRecipient: isRecipientMismatch,
        errorCode: body.code || (isRecipientMismatch ? 'test_recipient_mismatch' : 'forbidden'),
        error:
          body.error ||
          (isRecipientMismatch
            ? 'Test mode only permits sending to the configured Resend account test recipient.'
            : 'Request was denied by server security policy (HTTP 403).'),
      };
    }

    if (res.status === 429) {
      return {
        ok: false,
        provider: 'resend',
        mode: body.mode,
        status: 'rate_limited',
        rateLimited: true,
        errorCode: body.code || 'rate_limited',
        retryAfterSeconds: body.retryAfterSeconds || 60,
        error: body.error || 'Please wait before requesting another reset email.',
      };
    }

    if (body.fallbackEligible && auth) {
      invalidateAuthEmailProviderCache();
      try {
        await sendPasswordResetEmail(auth, normalized, buildActionCodeSettings('/login'));
      } catch {
        // Deliberately suppress account-enumeration errors
      }
      return {
        ok: true,
        provider: 'firebase_fallback',
        mode: body.mode,
        status: 'firebase_fallback',
      };
    }

    return {
      ok: false,
      provider: 'resend',
      mode: body.mode,
      status: body.status || 'failed',
      errorCode: body.code,
      error: body.error || 'Unable to process password reset right now.',
    };
  } catch {
    invalidateAuthEmailProviderCache();
    if (auth) {
      try {
        await sendPasswordResetEmail(auth, normalized, buildActionCodeSettings('/login'));
      } catch {
        // Deliberately suppress account-enumeration errors
      }
    }
    return { ok: true, provider: 'firebase_fallback', status: 'firebase_fallback' };
  }
}

/**
 * Best-effort branded confirmation email after a password reset completes.
 */
export async function notifyPasswordChangedViaServer(email: string | null): Promise<void> {
  if (!email) return;
  try {
    await fetch('/api/email/notify-password-changed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim() }),
    });
  } catch {
    // Non-blocking security notice
  }
}

/**
 * Best-effort branded confirmation email after Firebase verifies an email address
 * and the user's ID token has been refreshed (email_verified === true).
 */
export async function notifyEmailVerifiedViaServer(user: User | null): Promise<void> {
  if (!user || !user.emailVerified) return;
  try {
    const idToken = await user.getIdToken();
    await fetch('/api/email/notify-verified', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({}),
    });
  } catch {
    // Non-blocking confirmation email
  }
}
