import crypto from 'crypto';
import { Resend } from 'resend';
import {
  ALLOWED_CONTINUE_HOSTS,
  getFirebaseAdminStatus,
  type FirebaseAdminStatus,
} from './firebaseAdmin.ts';
import { redactSensitiveText } from './security.ts';

export type EmailTemplateKind =
  | 'registration'
  | 'verification'
  | 'verification_resend'
  | 'verification_success'
  | 'forgot_password'
  | 'password_reset'
  | 'password_changed'
  | 'email_change'
  | 'security_alert'
  | 'test_delivery';

export type EmailDeliveryMode = 'test' | 'production';

export type EmailDeliveryStatus =
  | 'sent'
  | 'failed'
  | 'blocked_config'
  | 'blocked_test_recipient'
  | 'missing_action_url'
  | 'rate_limited';

export interface EmailDeliveryRecord {
  id: string;
  template: EmailTemplateKind;
  mode: EmailDeliveryMode;
  recipientMasked: string;
  status: EmailDeliveryStatus;
  provider: 'resend';
  resendMessageId?: string;
  errorCode?: string;
  sanitizedError?: string;
  requestId?: string;
  timestamp: string;
}

export type AuthEmailProvider = 'resend' | 'firebase_native';

export interface EmailServiceStatus {
  provider: 'resend';
  authEmailProvider: AuthEmailProvider;
  authEmailProviderReason: string;
  emailMode: EmailDeliveryMode;
  nodeEnv: string;
  sandboxAllowedInCurrentMode: boolean;
  resendApiKeyConfigured: boolean;
  emailFromConfigured: boolean;
  emailFromDomain: string | null;
  isSandboxSender: boolean;
  testRecipientConfigured: boolean;
  testRecipientMasked: string | null;
  verifiedDomainRequiredForProd: boolean;
  readyForTestDelivery: boolean;
  readyForProductionDelivery: boolean;
  firebaseAdmin: FirebaseAdminStatus;
  missingConfig: string[];
  supportedTemplates: EmailTemplateKind[];
  deliveryCounts: {
    total: number;
    sent: number;
    failed: number;
    rateLimited: number;
    blockedConfig: number;
    blockedTestRecipient: number;
    missingActionUrl: number;
  };
}

export interface SendEmailInput {
  to: string;
  template: EmailTemplateKind;
  recipientName?: string | null;
  actionUrl?: string;
  securityDetail?: string;
  appOriginOverride?: string;
  ip?: string;
  requestId?: string;
  /** Optional overrides strictly for unit tests. */
  resendClientOverride?: Pick<Resend, 'emails'>;
  fromOverride?: string;
  apiKeyConfiguredOverride?: boolean;
  emailModeOverride?: EmailDeliveryMode;
  testRecipientOverride?: string;
  nodeEnvOverride?: string;
}

export interface SendEmailResult {
  ok: boolean;
  deliveryId: string;
  mode: EmailDeliveryMode;
  status: EmailDeliveryStatus;
  resendMessageId?: string;
  errorCode?: string;
  sanitizedError?: string;
  retryAfterSeconds?: number;
  missingConfig?: string[];
  fallbackEligible?: boolean;
}

export const SANDBOX_TEST_FROM = 'ResearchMind AI <onboarding@resend.dev>';

export const ALL_EMAIL_TEMPLATES: EmailTemplateKind[] = [
  'registration',
  'verification',
  'verification_resend',
  'verification_success',
  'forgot_password',
  'password_reset',
  'password_changed',
  'email_change',
  'security_alert',
  'test_delivery',
];

const ACTION_URL_REQUIRED_MODES: Partial<
  Record<EmailTemplateKind, ReadonlyArray<'verifyEmail' | 'resetPassword' | 'recoverEmail' | 'verifyAndChangeEmail'>>
> = {
  registration: ['verifyEmail'],
  verification: ['verifyEmail'],
  verification_resend: ['verifyEmail'],
  forgot_password: ['resetPassword'],
  password_reset: ['resetPassword'],
  email_change: ['recoverEmail', 'verifyAndChangeEmail', 'verifyEmail'],
};

const MAX_DELIVERY_LOG = 100;
const deliveryLog: EmailDeliveryRecord[] = [];

// Abuse protection stores (in-memory; use Redis/shared DB for multi-instance production)
const recipientCooldownMap = new Map<string, number>();
const recipientHourlyMap = new Map<string, number[]>();
const ipHourlyMap = new Map<string, number[]>();
let globalMinuteTimestamps: number[] = [];

const COOLDOWN_MS = 60_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const MAX_PER_RECIPIENT_PER_HOUR = 5;
const MAX_PER_IP_PER_HOUR = 15;
const MAX_GLOBAL_PER_MINUTE = 30;

export function resetEmailRateLimitsForTests(): void {
  recipientCooldownMap.clear();
  recipientHourlyMap.clear();
  ipHourlyMap.clear();
  globalMinuteTimestamps = [];
  deliveryLog.length = 0;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function maskEmailAddress(email: string): string {
  const trimmed = cleanEnvValue(email).toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

/**
 * Cleans environment variable values against accidental surrounding quotes,
 * UTF-8 BOM, zero-width characters, and leading/trailing whitespace.
 */
export function cleanEnvValue(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  let val = raw.replace(/^\uFEFF/, '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

export function normalizeEmail(raw: string | undefined | null): string {
  return cleanEnvValue(raw).toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEnvValue(email));
}

export function extractSenderDomain(emailFrom: string): string | null {
  const trimmed = cleanEnvValue(emailFrom);
  const angleMatch = trimmed.match(/<([^>]+)>/);
  const addr = cleanEnvValue(angleMatch ? angleMatch[1] : trimmed);
  if (!isValidEmailAddress(addr)) return null;
  return addr.split('@')[1]?.toLowerCase() || null;
}

export function isSandboxSenderDomain(domain: string | null): boolean {
  if (!domain) return true;
  return domain === 'resend.dev' || domain.endsWith('.resend.dev');
}

/**
 * Resolves effective email mode.
 * Production safety invariant: NODE_ENV === 'production' ALWAYS forces 'production'
 * mode even if EMAIL_MODE=test is accidentally set.
 */
export function resolveEmailMode(
  nodeEnv: string = process.env.NODE_ENV || 'development',
  rawMode: string = process.env.EMAIL_MODE || ''
): EmailDeliveryMode {
  if (cleanEnvValue(nodeEnv).toLowerCase() === 'production') {
    return 'production';
  }
  return cleanEnvValue(rawMode).toLowerCase() === 'test' ? 'test' : 'production';
}

function resolveEffectiveSender(mode: EmailDeliveryMode, rawFrom: string): string {
  const trimmed = cleanEnvValue(rawFrom);
  if (trimmed) return trimmed;
  // Use onboarding@resend.dev EXCLUSIVELY in development/testing mode
  return mode === 'test' ? SANDBOX_TEST_FROM : '';
}

function resolveLogoBaseUrl(override?: string): string {
  const candidate = cleanEnvValue(override || process.env.APP_URL);
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' && ALLOWED_CONTINUE_HOSTS.has(parsed.hostname.toLowerCase())) {
        return parsed.origin;
      }
    } catch {
      // fall through to default
    }
  }
  if (process.env.VERCEL) {
    return 'https://research-mind-ai-red.vercel.app';
  }
  return 'https://researchmind-ai-617297989263.asia-southeast1.run.app';
}

/**
 * Strictly validates that a Firebase action URL required for an email template is:
 * - Present and well-formed HTTPS
 * - Hosted on an authorized Firebase/ResearchMind domain
 * - Contains a matching `mode` parameter and non-empty `oobCode`
 * Prevents sending broken, empty, or spoofed verification/reset emails.
 */
export function validateActionUrlForTemplate(
  template: EmailTemplateKind,
  actionUrl?: string | null
): { ok: true } | { ok: false; code: string; message: string } {
  const expectedModes = ACTION_URL_REQUIRED_MODES[template];
  if (!expectedModes) {
    return { ok: true };
  }
  if (!actionUrl || typeof actionUrl !== 'string' || !actionUrl.trim()) {
    return {
      ok: false,
      code: 'missing_action_url',
      message: `Cannot send "${template}" email without a genuine Firebase action link.`,
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(actionUrl.trim());
  } catch {
    return {
      ok: false,
      code: 'invalid_action_url',
      message: 'Generated action link is malformed and cannot be sent.',
    };
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return {
      ok: false,
      code: 'invalid_action_url',
      message: 'Action link must use HTTPS without embedded credentials.',
    };
  }
  if (!ALLOWED_CONTINUE_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      ok: false,
      code: 'unauthorized_action_host',
      message: 'Action link host is not in the authorized domain allowlist.',
    };
  }
  const mode = parsed.searchParams.get('mode')?.trim() || '';
  const oobCode = parsed.searchParams.get('oobCode')?.trim() || '';
  if (!mode || !expectedModes.includes(mode as never)) {
    return {
      ok: false,
      code: 'invalid_action_mode',
      message: `Action link mode is missing or invalid for template "${template}".`,
    };
  }
  if (!oobCode) {
    return {
      ok: false,
      code: 'missing_oob_code',
      message: 'Action link is missing its required Firebase oobCode parameter.',
    };
  }
  return { ok: true };
}

function pruneOlderThan(list: number[], cutoff: number): number[] {
  return list.filter((t) => t >= cutoff);
}

export function checkEmailAbuseLimits(
  email: string,
  template: EmailTemplateKind,
  ip = 'unknown',
  now = Date.now()
): { allowed: true } | { allowed: false; code: string; retryAfterSeconds: number; message: string } {
  const normalizedEmail = normalizeEmail(email);
  const normalizedIp = (ip || 'unknown').trim();
  const cooldownKey = `${template}:${normalizedEmail}`;

  // 1. Per-recipient same-template 60s cooldown
  const lastSent = recipientCooldownMap.get(cooldownKey);
  if (lastSent && now - lastSent < COOLDOWN_MS) {
    const retryAfterSeconds = Math.max(1, Math.ceil((COOLDOWN_MS - (now - lastSent)) / 1000));
    return {
      allowed: false,
      code: 'cooldown_active',
      retryAfterSeconds,
      message: `Please wait ${retryAfterSeconds}s before requesting another email.`,
    };
  }

  // 2. Per-recipient hourly cap
  const recentRecipient = pruneOlderThan(recipientHourlyMap.get(normalizedEmail) || [], now - HOUR_MS);
  if (recentRecipient.length >= MAX_PER_RECIPIENT_PER_HOUR) {
    const oldest = recentRecipient[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((HOUR_MS - (now - oldest)) / 1000));
    return {
      allowed: false,
      code: 'recipient_hourly_limit',
      retryAfterSeconds,
      message: 'Too many emails requested for this address. Please try again later.',
    };
  }

  // 3. Per-IP hourly cap
  const recentIp = pruneOlderThan(ipHourlyMap.get(normalizedIp) || [], now - HOUR_MS);
  if (recentIp.length >= MAX_PER_IP_PER_HOUR) {
    const oldest = recentIp[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((HOUR_MS - (now - oldest)) / 1000));
    return {
      allowed: false,
      code: 'ip_hourly_limit',
      retryAfterSeconds,
      message: 'Too many email requests from this network. Please wait before retrying.',
    };
  }

  // 4. Global burst cap
  globalMinuteTimestamps = pruneOlderThan(globalMinuteTimestamps, now - MINUTE_MS);
  if (globalMinuteTimestamps.length >= MAX_GLOBAL_PER_MINUTE) {
    return {
      allowed: false,
      code: 'global_burst_limit',
      retryAfterSeconds: 30,
      message: 'Email delivery queue is temporarily busy. Please retry shortly.',
    };
  }

  return { allowed: true };
}

function recordAbuseTimestamp(email: string, template: EmailTemplateKind, ip: string, now = Date.now()) {
  const normalizedEmail = normalizeEmail(email);
  const normalizedIp = (ip || 'unknown').trim();
  recipientCooldownMap.set(`${template}:${normalizedEmail}`, now);
  const rList = pruneOlderThan(recipientHourlyMap.get(normalizedEmail) || [], now - HOUR_MS);
  rList.push(now);
  recipientHourlyMap.set(normalizedEmail, rList);
  const iList = pruneOlderThan(ipHourlyMap.get(normalizedIp) || [], now - HOUR_MS);
  iList.push(now);
  ipHourlyMap.set(normalizedIp, iList);
  globalMinuteTimestamps.push(now);
}

function pushDeliveryRecord(record: EmailDeliveryRecord): void {
  deliveryLog.unshift(record);
  if (deliveryLog.length > MAX_DELIVERY_LOG) {
    deliveryLog.length = MAX_DELIVERY_LOG;
  }
}

export function getEmailDeliveries(limit = 30): EmailDeliveryRecord[] {
  return deliveryLog.slice(0, Math.min(Math.max(1, limit), MAX_DELIVERY_LOG));
}

export function getEmailServiceStatus(): EmailServiceStatus {
  const nodeEnv = cleanEnvValue(process.env.NODE_ENV) || 'development';
  const emailMode = resolveEmailMode(nodeEnv, process.env.EMAIL_MODE || '');
  const resendKey = cleanEnvValue(process.env.RESEND_API_KEY);
  const rawFrom = cleanEnvValue(process.env.EMAIL_FROM);
  const effectiveFrom = resolveEffectiveSender(emailMode, rawFrom);
  const domain = effectiveFrom ? extractSenderDomain(effectiveFrom) : null;
  const isSandbox = isSandboxSenderDomain(domain);
  const testRecipientRaw = normalizeEmail(process.env.EMAIL_TEST_RECIPIENT);
  const testRecipientValid = isValidEmailAddress(testRecipientRaw);
  const admin = getFirebaseAdminStatus();

  const missingConfig: string[] = [];
  if (!resendKey) missingConfig.push('RESEND_API_KEY');
  if (emailMode === 'test') {
    if (!testRecipientValid) {
      missingConfig.push('EMAIL_TEST_RECIPIENT (Resend account email for sandbox testing)');
    }
    if (!rawFrom) {
      missingConfig.push('EMAIL_FROM (optional in EMAIL_MODE=test; defaults to onboarding@resend.dev)');
    }
  } else {
    if (!effectiveFrom || !domain) {
      missingConfig.push('EMAIL_FROM (valid sender address on a verified domain)');
    } else if (isSandbox) {
      missingConfig.push('Verified custom EMAIL_FROM domain (onboarding@resend.dev is test-mode only)');
    }
    if (!admin.initialized || admin.lastError) {
      missingConfig.push(`Firebase Admin SDK access on runtime project ${admin.projectId}`);
    }
  }

  let sent = 0;
  let failed = 0;
  let rateLimited = 0;
  let blockedConfig = 0;
  let blockedTestRecipient = 0;
  let missingActionUrl = 0;
  for (const d of deliveryLog) {
    if (d.status === 'sent') sent++;
    else if (d.status === 'failed') failed++;
    else if (d.status === 'rate_limited') rateLimited++;
    else if (d.status === 'blocked_config') blockedConfig++;
    else if (d.status === 'blocked_test_recipient') blockedTestRecipient++;
    else if (d.status === 'missing_action_url') missingActionUrl++;
  }

  const providerSelection = selectAuthEmailProvider({
    emailMode,
    resendApiKeyConfigured: Boolean(resendKey),
    emailFromConfigured: Boolean(effectiveFrom && domain),
    isSandboxSender: isSandbox,
    testRecipientConfigured: testRecipientValid,
    adminInitialized: admin.initialized,
    adminCircuitOpen: admin.actionLinkCircuitOpen,
    adminLastErrorCode: admin.lastErrorCode,
  });

  return {
    provider: 'resend',
    authEmailProvider: providerSelection.provider,
    authEmailProviderReason: providerSelection.reason,
    emailMode,
    nodeEnv,
    sandboxAllowedInCurrentMode: emailMode === 'test',
    resendApiKeyConfigured: Boolean(resendKey),
    emailFromConfigured: Boolean(effectiveFrom && domain),
    emailFromDomain: domain,
    isSandboxSender: isSandbox,
    testRecipientConfigured: testRecipientValid,
    testRecipientMasked: testRecipientValid ? maskEmailAddress(testRecipientRaw) : null,
    verifiedDomainRequiredForProd: true,
    readyForTestDelivery: Boolean(
      emailMode === 'test' && resendKey && testRecipientValid && effectiveFrom && domain
    ),
    readyForProductionDelivery: Boolean(
      emailMode === 'production' &&
        resendKey &&
        effectiveFrom &&
        domain &&
        !isSandbox &&
        admin.initialized &&
        !admin.lastError
    ),
    firebaseAdmin: admin,
    missingConfig,
    supportedTemplates: [...ALL_EMAIL_TEMPLATES],
    deliveryCounts: {
      total: deliveryLog.length,
      sent,
      failed,
      rateLimited,
      blockedConfig,
      blockedTestRecipient,
      missingActionUrl,
    },
  };
}

const ADMIN_UNAVAILABLE_CODES = new Set([
  'admin_unavailable',
  'admin_api_disabled',
  'iam_permission_denied',
]);

/**
 * Selects the active authentication email provider securely:
 * - Resend is selected ONLY when Resend is valid for the current mode AND Firebase Admin
 *   SDK link generation is initialized without permanent API/IAM failures.
 * - Native Firebase Authentication emails are selected otherwise (zero billing, real email
 *   verification enforcement, no shared service-account permissions required).
 */
export function selectAuthEmailProvider(opts: {
  emailMode: EmailDeliveryMode;
  resendApiKeyConfigured: boolean;
  emailFromConfigured: boolean;
  isSandboxSender: boolean;
  testRecipientConfigured: boolean;
  adminInitialized: boolean;
  adminCircuitOpen: boolean;
  adminLastErrorCode?: string | null;
}): { provider: AuthEmailProvider; reason: string } {
  if (
    !opts.adminInitialized ||
    opts.adminCircuitOpen ||
    (opts.adminLastErrorCode && ADMIN_UNAVAILABLE_CODES.has(opts.adminLastErrorCode))
  ) {
    return {
      provider: 'firebase_native',
      reason:
        'Using native Firebase Authentication emails because Firebase Admin SDK link-generation permissions are unavailable in this runtime.',
    };
  }
  if (!opts.resendApiKeyConfigured || !opts.emailFromConfigured) {
    return {
      provider: 'firebase_native',
      reason: 'Using native Firebase Authentication emails because Resend is not configured.',
    };
  }
  if (opts.emailMode === 'production' && opts.isSandboxSender) {
    return {
      provider: 'firebase_native',
      reason:
        'Using native Firebase Authentication emails because production requires a verified custom Resend domain.',
    };
  }
  if (opts.emailMode === 'test' && !opts.testRecipientConfigured) {
    return {
      provider: 'firebase_native',
      reason:
        'Using native Firebase Authentication emails because EMAIL_TEST_RECIPIENT is not configured for Resend test mode.',
    };
  }
  return {
    provider: 'resend',
    reason: 'Resend is configured and Firebase Admin action-link generation is available.',
  };
}

export function renderBrandedEmail(opts: {
  template: EmailTemplateKind;
  recipientName?: string | null;
  actionUrl?: string;
  securityDetail?: string;
  appOriginOverride?: string;
}): { subject: string; html: string; text: string } {
  const safeName = opts.recipientName?.trim()
    ? escapeHtml(opts.recipientName.trim().slice(0, 80))
    : 'Researcher';
  const rawName = opts.recipientName?.trim()
    ? opts.recipientName.trim().slice(0, 80)
    : 'Researcher';
  const rawUrl = opts.actionUrl?.trim() || '';
  const safeUrl = rawUrl ? escapeHtml(rawUrl) : '';
  const safeSecurityDetail = opts.securityDetail?.trim()
    ? escapeHtml(redactSensitiveText(opts.securityDetail.trim()))
    : '';
  const logoBase = resolveLogoBaseUrl(opts.appOriginOverride);
  const logoUrl = escapeHtml(`${logoBase}/branding/icon-128x128.png`);
  const loginUrl = `${logoBase}/login`;
  const safeLoginUrl = escapeHtml(loginUrl);

  let subject = '';
  let preheader = '';
  let badge = 'ACCOUNT SECURITY';
  let heading = '';
  let intro = '';
  let ctaLabel = '';
  let ctaColor = '#0E7490';
  let securityNote = '';
  let textLines: string[] = [];

  switch (opts.template) {
    case 'registration':
      subject = 'Welcome to ResearchMind AI — Verify your email';
      preheader = 'Activate your ResearchMind AI workspace by verifying your email address.';
      badge = 'WELCOME';
      heading = 'Welcome to ResearchMind AI';
      intro = `Hello ${safeName}, thank you for creating your ResearchMind AI account. Click the button below to verify your email address and unlock your workspace.`;
      ctaLabel = 'Verify Email Address';
      securityNote =
        'This single-use verification link expires automatically. If you did not create this account, you can safely ignore this email.';
      textLines = [
        `Welcome to ResearchMind AI, ${rawName}.`,
        'Verify your email address using this single-use link:',
        rawUrl,
        securityNote,
      ];
      break;
    case 'verification':
      subject = 'Verify your ResearchMind AI email address';
      preheader = 'Confirm your email address to activate your secure research workspace.';
      badge = 'EMAIL VERIFICATION';
      heading = 'Verify Your Email Address';
      intro = `Hello ${safeName}, confirm your email address to activate your ResearchMind AI workspace and start your research.`;
      ctaLabel = 'Verify Email Address';
      securityNote =
        'This single-use verification link expires automatically. If you did not create a ResearchMind AI account, ignore this email.';
      textLines = [
        `Hello ${rawName},`,
        'Please verify your ResearchMind AI email address using this single-use link:',
        rawUrl,
        securityNote,
      ];
      break;
    case 'verification_resend':
      subject = 'Your new ResearchMind AI verification link';
      preheader = 'Use this fresh link to confirm your email address.';
      badge = 'EMAIL VERIFICATION';
      heading = 'Fresh Verification Link';
      intro = `Hello ${safeName}, here is your new verification link for ResearchMind AI. Once verified, earlier links are invalidated automatically.`;
      ctaLabel = 'Verify Email Address';
      securityNote =
        'If you did not request a new verification email, no action is needed — access stays locked until verification completes.';
      textLines = [
        `Hello ${rawName},`,
        'Use this fresh single-use verification link for ResearchMind AI:',
        rawUrl,
        securityNote,
      ];
      break;
    case 'verification_success':
      subject = 'Email verified — Welcome to ResearchMind AI';
      preheader = 'Your ResearchMind AI email address is verified and ready to use.';
      badge = 'VERIFIED';
      heading = 'Email Verified Successfully';
      intro = `Hello ${safeName}, your email address has been confirmed and your ResearchMind AI account is now active.`;
      ctaLabel = 'Open ResearchMind AI';
      ctaColor = '#059669';
      securityNote =
        'Your research workspace, saved projects, and security settings are protected by Firebase Authentication.';
      textLines = [
        `Hello ${rawName},`,
        'Your ResearchMind AI email address has been verified successfully.',
        `Sign in to your workspace: ${loginUrl}`,
        securityNote,
      ];
      break;
    case 'forgot_password':
      subject = 'Reset your ResearchMind AI password';
      preheader = 'We received a password reset request for your account.';
      badge = 'PASSWORD RECOVERY';
      heading = 'Forgot Your Password?';
      intro = `Hello ${safeName}, we received a request to reset your ResearchMind AI password. Click the button below to choose a new password.`;
      ctaLabel = 'Reset Password';
      ctaColor = '#6D28D9';
      securityNote =
        'This single-use reset link expires soon. If you did not request a password reset, ignore this message — your password will stay unchanged.';
      textLines = [
        `Hello ${rawName},`,
        'We received a request to reset your ResearchMind AI password. Use this single-use link:',
        rawUrl,
        securityNote,
      ];
      break;
    case 'password_reset':
      subject = 'Reset your ResearchMind AI password';
      preheader = 'Choose a strong new password for your ResearchMind AI account.';
      badge = 'PASSWORD RESET';
      heading = 'Reset Your Password';
      intro = `Hello ${safeName}, click the button below to securely set a new password for your ResearchMind AI account.`;
      ctaLabel = 'Reset Password';
      ctaColor = '#6D28D9';
      securityNote =
        'Never share this link with anyone. If you did not request a password reset, safely ignore this message.';
      textLines = [
        `Hello ${rawName},`,
        'Reset your ResearchMind AI password using this single-use link:',
        rawUrl,
        securityNote,
      ];
      break;
    case 'password_changed':
      subject = 'Your ResearchMind AI password was changed';
      preheader = 'Confirmation that your account password was updated.';
      badge = 'SECURITY CONFIRMATION';
      heading = 'Password Changed Successfully';
      intro = `Hello ${safeName}, this confirms that the password for your ResearchMind AI account was updated.`;
      ctaLabel = 'Sign In to ResearchMind AI';
      securityNote =
        'If you did not make this change, use Forgot Password immediately to secure your account and review active sessions.';
      textLines = [
        `Hello ${rawName},`,
        'This confirms that your ResearchMind AI password was changed successfully.',
        `Sign in: ${loginUrl}`,
        securityNote,
      ];
      break;
    case 'email_change':
      subject = 'Confirm or recover your ResearchMind AI email change';
      preheader = 'Action required for a recent email address change on your account.';
      badge = 'EMAIL CHANGE';
      heading = 'Email Address Change Request';
      intro = `Hello ${safeName}, a change involving your ResearchMind AI account email address was requested. Use the button below to complete or revert this action.`;
      ctaLabel = 'Review Email Change';
      ctaColor = '#6D28D9';
      securityNote =
        'If you did not initiate this change, open the link above immediately to restore your account email and reset your password.';
      textLines = [
        `Hello ${rawName},`,
        'Use this single-use link to review or revert the email address change on your ResearchMind AI account:',
        rawUrl,
        securityNote,
      ];
      break;
    case 'security_alert':
      subject = 'ResearchMind AI — Account security notification';
      preheader = 'Important security update regarding your ResearchMind AI account.';
      badge = 'SECURITY ALERT';
      heading = 'Account Security Notification';
      intro = `Hello ${safeName}, we detected an important security event on your ResearchMind AI account.${safeSecurityDetail ? ` Event: <strong>${safeSecurityDetail}</strong>.` : ''}`;
      ctaLabel = 'Review Account Security';
      ctaColor = '#BE123C';
      securityNote =
        'If this activity was not authorized by you, reset your password right away and review your connected sessions.';
      textLines = [
        `Hello ${rawName},`,
        'Account security notification from ResearchMind AI.',
        ...(opts.securityDetail ? [`Event: ${redactSensitiveText(opts.securityDetail)}`] : []),
        `Sign in to review your account: ${loginUrl}`,
        securityNote,
      ];
      break;
    case 'test_delivery':
      subject = '[DEV TEST] ResearchMind AI — Resend Connectivity Check';
      preheader = 'Development connectivity test only (contains no verification link).';
      badge = 'SANDBOX TEST ONLY';
      heading = 'Resend Connectivity Test Passed';
      intro = `Hello ${safeName}, this message confirms that ResearchMind AI can deliver email through Resend in <strong>EMAIL_MODE=test</strong> using <code>onboarding@resend.dev</code>. <strong>This is only a connectivity test and contains no verification or reset link.</strong>`;
      ctaLabel = '';
      securityNote =
        'Real verification and password reset emails always include a genuine Firebase action link and a prominent button. Production requires a verified custom sending domain.';
      textLines = [
        `Hello ${rawName},`,
        '[DEV TEST] ResearchMind AI Resend connectivity test passed (no verification or reset link included).',
        securityNote,
      ];
      break;
  }

  const buttonTargetUrl =
    opts.template === 'verification_success' ||
    opts.template === 'password_changed' ||
    opts.template === 'security_alert'
      ? safeLoginUrl
      : safeUrl;
  const plainFallbackUrl =
    opts.template === 'verification_success' ||
    opts.template === 'password_changed' ||
    opts.template === 'security_alert'
      ? loginUrl
      : rawUrl;

  const ctaSection =
    ctaLabel && buttonTargetUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:26px 0 18px 0;">
          <tr>
            <td align="center">
              <!--[if mso]>
              <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${buttonTargetUrl}" style="height:48px;v-text-anchor:middle;width:248px;" arcsize="20%" strokecolor="${ctaColor}" fillcolor="${ctaColor}">
                <w:anchorlock/>
                <center style="color:#ffffff;font-family:Segoe UI,Arial,sans-serif;font-size:15px;font-weight:bold;">${escapeHtml(ctaLabel)}</center>
              </v:roundrect>
              <![endif]-->
              <!--[if !mso]><!-->
              <a href="${buttonTargetUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 30px;background-color:${ctaColor};background-image:linear-gradient(135deg,#0891B2 0%,${ctaColor} 100%);border:1px solid rgba(103,232,249,0.45);border-radius:10px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:15px;font-weight:700;line-height:1.2;color:#FFFFFF;text-decoration:none;text-align:center;">
                ${escapeHtml(ctaLabel)}
              </a>
              <!--<![endif]-->
            </td>
          </tr>
        </table>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 18px 0;background-color:#071120;border:1px solid rgba(0,217,255,0.22);border-radius:10px;">
          <tr>
            <td style="padding:12px 14px;font-size:12px;line-height:1.55;color:#94A3B8;word-break:break-all;">
              <strong style="color:#E2E8F0;">Having trouble with the button?</strong> Copy and open this link directly:<br />
              <a href="${buttonTargetUrl}" target="_blank" rel="noopener noreferrer" style="color:#00D9FF;text-decoration:underline;">${escapeHtml(plainFallbackUrl)}</a>
            </td>
          </tr>
        </table>`
      : '';

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <meta name="supported-color-schemes" content="dark" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#050B18;font-family:Inter,Segoe UI,Arial,sans-serif;color:#E2E8F0;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#050B18;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;background-color:#0B1728;border:1px solid rgba(192,200,212,0.24);border-radius:20px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px 22px 32px;text-align:center;border-bottom:1px solid rgba(192,200,212,0.14);background:linear-gradient(135deg,#071122 0%,#0E1E3A 55%,#1C1240 100%);">
                <img src="${logoUrl}" width="64" height="64" alt="ResearchMind AI Logo" style="display:block;margin:0 auto;border:0;border-radius:14px;" />
                <div style="margin-top:14px;font-size:26px;font-weight:700;color:#FFFFFF;letter-spacing:-0.01em;">
                  ResearchMind <span style="color:#00D9FF;">AI</span>
                </div>
                <div style="margin-top:4px;font-size:13px;color:#C0C8D4;">Discover. Analyze. Innovate.</div>
              </td>
            </tr>
            <tr>
              <td style="padding:30px 32px 26px 32px;">
                <div style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:rgba(0,217,255,0.12);border:1px solid rgba(0,217,255,0.32);font-size:10px;font-weight:700;letter-spacing:0.1em;color:#67E8F9;text-transform:uppercase;margin-bottom:14px;">
                  ${escapeHtml(badge)}
                </div>
                <h1 style="margin:0 0 12px 0;font-size:22px;font-weight:700;line-height:1.3;color:#FFFFFF;">${escapeHtml(heading)}</h1>
                <p style="margin:0;font-size:14px;line-height:1.65;color:#CBD5E1;">${intro}</p>
                ${ctaSection}
                <div style="margin-top:18px;padding:12px 14px;border-radius:10px;background-color:rgba(15,23,42,0.88);border:1px solid rgba(192,200,212,0.18);font-size:12px;line-height:1.55;color:#94A3B8;">
                  ${escapeHtml(securityNote)}
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px 24px 32px;text-align:center;border-top:1px solid rgba(192,200,212,0.12);background-color:#070F1E;">
                <div style="font-size:11px;color:#94A3B8;">Powered by</div>
                <div style="margin-top:2px;font-size:12px;font-weight:700;letter-spacing:0.1em;color:#67E8F9;text-transform:uppercase;">LOKESH CHANNAMALLU</div>
                <div style="margin-top:8px;font-size:10px;line-height:1.5;color:#64748B;">
                  Automated security message from ResearchMind AI.<br />
                  Discover. Analyze. Innovate. &bull; Never share verification or reset links.
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    'ResearchMind AI — Discover. Analyze. Innovate.',
    '='.repeat(46),
    '',
    ...textLines,
    '',
    '—',
    'Powered by LOKESH CHANNAMALLU',
  ].join('\n');

  return { subject, html, text };
}

/**
 * Validates whether a recipient email is permitted in the current email mode.
 * In EMAIL_MODE=test (non-production only), delivery is restricted STRICTLY to
 * EMAIL_TEST_RECIPIENT — other users' emails are NEVER redirected or sent.
 */
export function checkRecipientAllowedInMode(opts: {
  recipient: string;
  mode: EmailDeliveryMode;
  testRecipient?: string;
}):
  | { allowed: true }
  | {
      allowed: false;
      status: 'blocked_config' | 'blocked_test_recipient';
      code: string;
      message: string;
      missingConfig?: string[];
    } {
  if (opts.mode === 'production') {
    return { allowed: true };
  }
  const configured = normalizeEmail(
    opts.testRecipient !== undefined ? opts.testRecipient : process.env.EMAIL_TEST_RECIPIENT
  );
  if (!configured || !isValidEmailAddress(configured)) {
    return {
      allowed: false,
      status: 'blocked_config',
      code: 'missing_test_recipient',
      missingConfig: ['EMAIL_TEST_RECIPIENT'],
      message: 'EMAIL_MODE=test requires EMAIL_TEST_RECIPIENT to be set to your Resend account email.',
    };
  }
  const target = normalizeEmail(opts.recipient);
  if (target !== configured) {
    return {
      allowed: false,
      status: 'blocked_test_recipient',
      code: 'test_recipient_mismatch',
      message: `Test mode only delivers to EMAIL_TEST_RECIPIENT (${maskEmailAddress(configured)}). Requested address (${maskEmailAddress(target)}) was blocked and never redirected.`,
    };
  }
  return { allowed: true };
}

export type RecipientMismatchReason =
  | 'match'
  | 'not_in_test_mode'
  | 'missing_authenticated_email'
  | 'missing_test_recipient'
  | 'different_domain'
  | 'different_local_part';

export interface RecipientComparisonDiagnostic {
  emailMode: EmailDeliveryMode;
  nodeEnv: string;
  senderDomain: string | null;
  isSandboxSender: boolean;
  exactNormalizedMatch: boolean;
  mismatchReason: RecipientMismatchReason;
  authenticatedEmailMasked: string | null;
  authenticatedEmailLength: number;
  authenticatedEmailSha8: string | null;
  configuredRecipientMasked: string | null;
  configuredRecipientLength: number;
  configuredRecipientSha8: string | null;
  rawEnvHadQuotes: boolean;
  rawEnvHadWhitespace: boolean;
  rawEnvHadInvisibleChars: boolean;
}

function sha8(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 8);
}

/**
 * Produces a privacy-safe diagnostic explaining exactly why an authenticated email
 * matched or failed EMAIL_TEST_RECIPIENT pinning in EMAIL_MODE=test.
 * Never exposes raw email addresses, API keys, tokens, or action links.
 */
export function diagnoseRecipientComparison(opts: {
  authenticatedEmail?: string | null;
  rawTestRecipient?: string;
  nodeEnv?: string;
  rawEmailMode?: string;
  rawEmailFrom?: string;
}): RecipientComparisonDiagnostic {
  const nodeEnv = cleanEnvValue(opts.nodeEnv ?? process.env.NODE_ENV) || 'development';
  const emailMode = resolveEmailMode(nodeEnv, opts.rawEmailMode ?? process.env.EMAIL_MODE ?? '');
  const rawEnv =
    opts.rawTestRecipient !== undefined ? opts.rawTestRecipient : process.env.EMAIL_TEST_RECIPIENT || '';
  const rawEnvHadInvisibleChars = /[\u200B-\u200D\uFEFF]/.test(rawEnv);
  const rawEnvHadWhitespace = rawEnv !== rawEnv.trim();
  const strippedWs = rawEnv.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  const rawEnvHadQuotes =
    (strippedWs.startsWith('"') && strippedWs.endsWith('"')) ||
    (strippedWs.startsWith("'") && strippedWs.endsWith("'"));

  const configuredNorm = normalizeEmail(rawEnv);
  const authNorm = normalizeEmail(opts.authenticatedEmail);
  const effectiveFrom = resolveEffectiveSender(
    emailMode,
    opts.rawEmailFrom !== undefined ? opts.rawEmailFrom : process.env.EMAIL_FROM || ''
  );
  const senderDomain = effectiveFrom ? extractSenderDomain(effectiveFrom) : null;

  let mismatchReason: RecipientMismatchReason;
  if (emailMode !== 'test') {
    mismatchReason = 'not_in_test_mode';
  } else if (!configuredNorm || !isValidEmailAddress(configuredNorm)) {
    mismatchReason = 'missing_test_recipient';
  } else if (!authNorm || !isValidEmailAddress(authNorm)) {
    mismatchReason = 'missing_authenticated_email';
  } else if (authNorm === configuredNorm) {
    mismatchReason = 'match';
  } else {
    const authDomain = authNorm.split('@')[1] || '';
    const cfgDomain = configuredNorm.split('@')[1] || '';
    mismatchReason = authDomain !== cfgDomain ? 'different_domain' : 'different_local_part';
  }

  return {
    emailMode,
    nodeEnv,
    senderDomain,
    isSandboxSender: isSandboxSenderDomain(senderDomain),
    exactNormalizedMatch: emailMode === 'test' && Boolean(authNorm) && authNorm === configuredNorm,
    mismatchReason,
    authenticatedEmailMasked: authNorm ? maskEmailAddress(authNorm) : null,
    authenticatedEmailLength: authNorm.length,
    authenticatedEmailSha8: authNorm ? sha8(authNorm) : null,
    configuredRecipientMasked: configuredNorm ? maskEmailAddress(configuredNorm) : null,
    configuredRecipientLength: configuredNorm.length,
    configuredRecipientSha8: configuredNorm ? sha8(configuredNorm) : null,
    rawEnvHadQuotes,
    rawEnvHadWhitespace,
    rawEnvHadInvisibleChars,
  };
}

/**
 * Dispatches a branded transactional email through Resend with strict action-URL validation,
 * rate limiting, EMAIL_MODE=test recipient pinning, production verified-domain enforcement,
 * secret redaction, and delivery status tracking.
 * NEVER logs or returns API keys, raw recipient addresses, verification tokens, or action links.
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const deliveryId = crypto.randomUUID();
  const nodeEnv = input.nodeEnvOverride ?? process.env.NODE_ENV ?? 'development';
  const mode = input.emailModeOverride
    ? cleanEnvValue(nodeEnv).toLowerCase() === 'production'
      ? 'production'
      : input.emailModeOverride
    : resolveEmailMode(nodeEnv, process.env.EMAIL_MODE || '');
  const recipientMasked = maskEmailAddress(input.to);
  const ip = input.ip || 'unknown';
  const timestamp = new Date().toISOString();

  // 1. Validate test_delivery is strictly forbidden outside test mode
  if (input.template === 'test_delivery' && mode !== 'test') {
    return {
      ok: false,
      deliveryId,
      mode,
      status: 'blocked_config',
      errorCode: 'test_mode_disabled',
      sanitizedError: 'Test delivery emails are disabled outside EMAIL_MODE=test (non-production).',
      fallbackEligible: false,
    };
  }

  // 2. Fail closed if an action template lacks a valid, genuine Firebase action URL
  const actionUrlCheck = validateActionUrlForTemplate(input.template, input.actionUrl);
  if (!actionUrlCheck.ok) {
    pushDeliveryRecord({
      id: deliveryId,
      template: input.template,
      mode,
      recipientMasked,
      status: 'missing_action_url',
      provider: 'resend',
      errorCode: actionUrlCheck.code,
      sanitizedError: actionUrlCheck.message,
      requestId: input.requestId,
      timestamp,
    });
    return {
      ok: false,
      deliveryId,
      mode,
      status: 'missing_action_url',
      errorCode: actionUrlCheck.code,
      sanitizedError: actionUrlCheck.message,
      fallbackEligible: true,
    };
  }

  // 3. Enforce strict EMAIL_TEST_RECIPIENT pinning in EMAIL_MODE=test (never redirect!)
  const recipientGate = checkRecipientAllowedInMode({
    recipient: input.to,
    mode,
    testRecipient: input.testRecipientOverride,
  });
  if (!recipientGate.allowed) {
    pushDeliveryRecord({
      id: deliveryId,
      template: input.template,
      mode,
      recipientMasked,
      status: recipientGate.status,
      provider: 'resend',
      errorCode: recipientGate.code,
      sanitizedError: recipientGate.message,
      requestId: input.requestId,
      timestamp,
    });
    return {
      ok: false,
      deliveryId,
      mode,
      status: recipientGate.status,
      errorCode: recipientGate.code,
      sanitizedError: recipientGate.message,
      missingConfig: recipientGate.missingConfig,
      fallbackEligible: false,
    };
  }

  // 4. Validate abuse limits & cooldowns
  const limit = checkEmailAbuseLimits(input.to, input.template, ip);
  if (!limit.allowed) {
    pushDeliveryRecord({
      id: deliveryId,
      template: input.template,
      mode,
      recipientMasked,
      status: 'rate_limited',
      provider: 'resend',
      errorCode: limit.code,
      sanitizedError: limit.message,
      requestId: input.requestId,
      timestamp,
    });
    return {
      ok: false,
      deliveryId,
      mode,
      status: 'rate_limited',
      errorCode: limit.code,
      sanitizedError: limit.message,
      retryAfterSeconds: limit.retryAfterSeconds,
    };
  }

  // 5. Validate Resend API key & sender domain strictly by mode
  const apiKey = cleanEnvValue(process.env.RESEND_API_KEY);
  const hasApiKey = input.apiKeyConfiguredOverride ?? Boolean(apiKey);
  const rawFrom = cleanEnvValue(
    input.fromOverride !== undefined ? input.fromOverride : process.env.EMAIL_FROM
  );
  const effectiveFrom = resolveEffectiveSender(mode, rawFrom);
  const senderDomain = effectiveFrom ? extractSenderDomain(effectiveFrom) : null;

  const missingConfig: string[] = [];
  if (!hasApiKey) missingConfig.push('RESEND_API_KEY');
  if (!effectiveFrom || !senderDomain) missingConfig.push('EMAIL_FROM');
  if (mode === 'production' && isSandboxSenderDomain(senderDomain)) {
    missingConfig.push('Verified custom EMAIL_FROM domain (onboarding@resend.dev is restricted to EMAIL_MODE=test)');
  }

  if (missingConfig.length > 0) {
    const sanitizedError = `Resend email service missing required configuration: ${missingConfig.join(', ')}.`;
    pushDeliveryRecord({
      id: deliveryId,
      template: input.template,
      mode,
      recipientMasked,
      status: 'blocked_config',
      provider: 'resend',
      errorCode: 'missing_email_config',
      sanitizedError,
      requestId: input.requestId,
      timestamp,
    });
    return {
      ok: false,
      deliveryId,
      mode,
      status: 'blocked_config',
      errorCode: 'missing_email_config',
      sanitizedError,
      missingConfig,
      fallbackEligible: true,
    };
  }

  // 6. Render branded email template
  const rendered = renderBrandedEmail({
    template: input.template,
    recipientName: input.recipientName,
    actionUrl: input.actionUrl,
    securityDetail: input.securityDetail,
    appOriginOverride: input.appOriginOverride,
  });

  // 7. Send via Resend SDK
  try {
    const resend = input.resendClientOverride ?? new Resend(apiKey);
    const response = await resend.emails.send({
      from: effectiveFrom,
      to: [normalizeEmail(input.to)],
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      tags: [
        { name: 'app', value: 'researchmind-ai' },
        { name: 'template', value: input.template },
        { name: 'mode', value: mode },
      ],
    });

    if (response.error) {
      const sanitizedError = redactSensitiveText(response.error.message || 'Resend rejected email delivery.');
      pushDeliveryRecord({
        id: deliveryId,
        template: input.template,
        mode,
        recipientMasked,
        status: 'failed',
        provider: 'resend',
        errorCode: response.error.name || 'resend_api_error',
        sanitizedError,
        requestId: input.requestId,
        timestamp,
      });
      return {
        ok: false,
        deliveryId,
        mode,
        status: 'failed',
        errorCode: response.error.name || 'resend_api_error',
        sanitizedError,
        fallbackEligible: true,
      };
    }

    const messageId = response.data?.id;
    recordAbuseTimestamp(input.to, input.template, ip);
    pushDeliveryRecord({
      id: deliveryId,
      template: input.template,
      mode,
      recipientMasked,
      status: 'sent',
      provider: 'resend',
      resendMessageId: messageId,
      requestId: input.requestId,
      timestamp,
    });

    return {
      ok: true,
      deliveryId,
      mode,
      status: 'sent',
      resendMessageId: messageId,
    };
  } catch (err) {
    const sanitizedError = redactSensitiveText(
      err instanceof Error ? err.message : 'Unexpected Resend delivery failure.'
    );
    pushDeliveryRecord({
      id: deliveryId,
      template: input.template,
      mode,
      recipientMasked,
      status: 'failed',
      provider: 'resend',
      errorCode: 'resend_exception',
      sanitizedError,
      requestId: input.requestId,
      timestamp,
    });
    return {
      ok: false,
      deliveryId,
      mode,
      status: 'failed',
      errorCode: 'resend_exception',
      sanitizedError,
      fallbackEligible: true,
    };
  }
}
