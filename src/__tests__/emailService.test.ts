import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_EMAIL_TEMPLATES,
  SANDBOX_TEST_FROM,
  checkEmailAbuseLimits,
  checkRecipientAllowedInMode,
  diagnoseRecipientComparison,
  extractSenderDomain,
  getEmailDeliveries,
  getEmailServiceStatus,
  isSandboxSenderDomain,
  maskEmailAddress,
  renderBrandedEmail,
  resetEmailRateLimitsForTests,
  resolveEmailMode,
  selectAuthEmailProvider,
  sendTransactionalEmail,
  validateActionUrlForTemplate,
} from '../../server/emailService';
import { validateServerContinueUrl } from '../../server/firebaseAdmin';
import {
  getConfiguredFirebaseProjectId,
  invalidateFirebaseJwtCache,
} from '../../server/firebaseJwt';
import { redactSensitiveText } from '../../server/security';

const VERIFY_URL =
  'https://gentle-casing-1m2sj.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=TEST_OOB_123&apiKey=KEY&continueUrl=https%3A%2F%2Fgentle-casing-1m2sj.firebaseapp.com';
const RESET_URL =
  'https://gentle-casing-1m2sj.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=TEST_RST_456&apiKey=KEY';
const RECOVER_URL =
  'https://gentle-casing-1m2sj.firebaseapp.com/__/auth/action?mode=recoverEmail&oobCode=TEST_REC_789&apiKey=KEY';

describe('Resend Transactional Email Service & Complete Branded Templates', () => {
  beforeEach(() => {
    resetEmailRateLimitsForTests();
    vi.unstubAllEnvs();
  });

  it('renders all 10 templates (9 production + sandbox test) with official logo, branding, button, plain-text fallback, and XSS escaping', () => {
    expect(ALL_EMAIL_TEMPLATES).toHaveLength(10);
    for (const template of ALL_EMAIL_TEMPLATES) {
      const actionUrl =
        template === 'forgot_password' || template === 'password_reset'
          ? RESET_URL
          : template === 'email_change'
            ? RECOVER_URL
            : VERIFY_URL;
      const rendered = renderBrandedEmail({
        template,
        recipientName: '<script>alert(1)</script>Dr. Rao',
        actionUrl,
        securityDetail: 'New login detected',
      });
      expect(rendered.subject.length).toBeGreaterThan(10);
      expect(rendered.html).toContain('/branding/icon-128x128.png');
      expect(rendered.html).toContain('ResearchMind');
      expect(rendered.html).toContain('Discover. Analyze. Innovate.');
      expect(rendered.html).toContain('LOKESH CHANNAMALLU');
      expect(rendered.html).not.toContain('<script>');
      expect(rendered.html).toContain('&lt;script&gt;');
      expect(rendered.text).toContain('Powered by LOKESH CHANNAMALLU');

      if (template === 'registration' || template === 'verification' || template === 'verification_resend') {
        expect(rendered.html).toContain('Verify Email Address');
        expect(rendered.html).toContain('mode=verifyEmail');
        expect(rendered.html).toContain('oobCode=TEST_OOB_123');
        expect(rendered.text).toContain(VERIFY_URL);
      }
      if (template === 'forgot_password' || template === 'password_reset') {
        expect(rendered.html).toContain('Reset Password');
        expect(rendered.html).toContain('mode=resetPassword');
        expect(rendered.html).toContain('oobCode=TEST_RST_456');
        expect(rendered.text).toContain(RESET_URL);
      }
      if (template === 'email_change') {
        expect(rendered.html).toContain('Review Email Change');
        expect(rendered.html).toContain('mode=recoverEmail');
        expect(rendered.text).toContain(RECOVER_URL);
      }
      if (template === 'test_delivery') {
        expect(rendered.subject).toContain('[DEV TEST]');
        expect(rendered.html).toContain('no verification or reset link');
      }
    }
  });

  it('validates action URLs strictly and FAILS CLOSED when missing/invalid/wrong-mode/missing-oobCode', async () => {
    expect(validateActionUrlForTemplate('verification', VERIFY_URL).ok).toBe(true);
    expect(validateActionUrlForTemplate('password_reset', RESET_URL).ok).toBe(true);
    expect(validateActionUrlForTemplate('verification', '').ok).toBe(false);
    expect(validateActionUrlForTemplate('verification', RESET_URL).ok).toBe(false);
    expect(validateActionUrlForTemplate('verification', 'https://evil.example/__/auth/action?mode=verifyEmail&oobCode=ABC').ok).toBe(false);
    expect(validateActionUrlForTemplate('verification', 'https://gentle-casing-1m2sj.firebaseapp.com/__/auth/action?mode=verifyEmail').ok).toBe(false);
    expect(validateActionUrlForTemplate('password_reset', 'http://gentle-casing-1m2sj.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=ABC').ok).toBe(false);

    // sendTransactionalEmail MUST NOT call Resend when action URL is missing
    const mockSend = vi.fn();
    const res = await sendTransactionalEmail({
      to: 'lokeshchowdary477@gmail.com',
      template: 'verification',
      actionUrl: '',
      emailModeOverride: 'test',
      nodeEnvOverride: 'development',
      testRecipientOverride: 'lokeshchowdary477@gmail.com',
      apiKeyConfiguredOverride: true,
      resendClientOverride: { emails: { send: mockSend } } as never,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe('missing_action_url');
    expect(res.fallbackEligible).toBe(true);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('resolves EMAIL_MODE safely so production ALWAYS enforces verified custom domains', () => {
    expect(resolveEmailMode('development', 'test')).toBe('test');
    expect(resolveEmailMode('development', '')).toBe('production');
    expect(resolveEmailMode('production', 'test')).toBe('production');
    expect(resolveEmailMode('production', '')).toBe('production');
  });

  it('extracts sender domains and flags Resend sandbox senders', () => {
    expect(extractSenderDomain(SANDBOX_TEST_FROM)).toBe('resend.dev');
    expect(extractSenderDomain('ResearchMind AI <no-reply@researchmind.example>')).toBe('researchmind.example');
    expect(extractSenderDomain('onboarding@resend.dev')).toBe('resend.dev');
    expect(extractSenderDomain('not-an-email')).toBeNull();

    expect(isSandboxSenderDomain('resend.dev')).toBe(true);
    expect(isSandboxSenderDomain('sub.resend.dev')).toBe(true);
    expect(isSandboxSenderDomain('researchmind.example')).toBe(false);
    expect(isSandboxSenderDomain(null)).toBe(true);
  });

  it('masks recipient email addresses and redacts Resend keys & action links', () => {
    expect(maskEmailAddress('researcher@university.edu')).toBe('re***@university.edu');
    const leaked = 'Error using re_test_secret_123456789012345 on https://example.com/auth/action?mode=resetPassword&oobCode=SECRET_CODE';
    const safe = redactSensitiveText(leaked);
    expect(safe).not.toContain('re_test_secret_123456789012345');
    expect(safe).not.toContain('SECRET_CODE');
    expect(safe).toContain('[redacted');
  });

  it('allows onboarding@resend.dev in EMAIL_MODE=test strictly for EMAIL_TEST_RECIPIENT and NEVER redirects other users', async () => {
    const mockSend = vi.fn().mockResolvedValue({ data: { id: 'msg_sandbox_001' }, error: null });
    const mockClient = { emails: { send: mockSend } };

    const okRes = await sendTransactionalEmail({
      to: 'Owner@Example.com',
      template: 'verification',
      recipientName: 'Owner',
      actionUrl: VERIFY_URL,
      ip: '203.0.113.10',
      emailModeOverride: 'test',
      nodeEnvOverride: 'development',
      testRecipientOverride: 'owner@example.com',
      apiKeyConfiguredOverride: true,
      fromOverride: '',
      resendClientOverride: mockClient as never,
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.mode).toBe('test');
    expect(okRes.resendMessageId).toBe('msg_sandbox_001');
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0].from).toBe(SANDBOX_TEST_FROM);
    expect(mockSend.mock.calls[0][0].to).toEqual(['owner@example.com']);

    const blockedRes = await sendTransactionalEmail({
      to: 'other.user@university.edu',
      template: 'password_reset',
      actionUrl: RESET_URL,
      ip: '203.0.113.11',
      emailModeOverride: 'test',
      nodeEnvOverride: 'development',
      testRecipientOverride: 'owner@example.com',
      apiKeyConfiguredOverride: true,
      fromOverride: '',
      resendClientOverride: mockClient as never,
    });
    expect(blockedRes.ok).toBe(false);
    expect(blockedRes.status).toBe('blocked_test_recipient');
    expect(blockedRes.fallbackEligible).toBe(false);
    expect(mockSend).toHaveBeenCalledTimes(1);

    const log = getEmailDeliveries(10);
    expect(log[0].recipientMasked).toBe('ot***@university.edu');
    expect(JSON.stringify(log)).not.toContain('TEST_OOB_123');
    expect(JSON.stringify(log)).not.toContain('TEST_RST_456');
  });

  it('strips accidental quotes, whitespace, BOM, and zero-width chars from env vars and emails', () => {
    expect(resolveEmailMode(' "development" ', " 'test'\u200B ")).toBe('test');
    const ok = checkRecipientAllowedInMode({
      recipient: '  LokeshChowdary477@Gmail.COM ',
      mode: 'test',
      testRecipient: '\uFEFF"lokeshchowdary477@gmail.com"\u200B ',
    });
    expect(ok.allowed).toBe(true);

    const mismatch = checkRecipientAllowedInMode({
      recipient: 'channamallulokesh@gmail.com',
      mode: 'test',
      testRecipient: 'lokeshchowdary477@gmail.com',
    });
    expect(mismatch.allowed).toBe(false);
    if (!mismatch.allowed) {
      expect(mismatch.code).toBe('test_recipient_mismatch');
      expect(mismatch.message).toContain('lo***@gmail.com');
      expect(mismatch.message).toContain('ch***@gmail.com');
    }
  });

  it('blocks Resend sandbox sender and test_delivery in production mode even if EMAIL_MODE=test', async () => {
    const prodSandbox = await sendTransactionalEmail({
      to: 'user@example.com',
      template: 'verification',
      actionUrl: VERIFY_URL,
      nodeEnvOverride: 'production',
      emailModeOverride: 'test',
      testRecipientOverride: 'user@example.com',
      apiKeyConfiguredOverride: true,
      fromOverride: 'ResearchMind AI <onboarding@resend.dev>',
    });
    expect(prodSandbox.ok).toBe(false);
    expect(prodSandbox.mode).toBe('production');
    expect(prodSandbox.status).toBe('blocked_config');

    const prodTestTpl = await sendTransactionalEmail({
      to: 'user@example.com',
      template: 'test_delivery',
      nodeEnvOverride: 'production',
      emailModeOverride: 'test',
      apiKeyConfiguredOverride: true,
      fromOverride: 'ResearchMind AI <no-reply@verified.example>',
    });
    expect(prodTestTpl.ok).toBe(false);
    expect(prodTestTpl.errorCode).toBe('test_mode_disabled');
  });

  it('fails closed honestly with blocked_config when RESEND_API_KEY or EMAIL_FROM is missing in production', async () => {
    const res = await sendTransactionalEmail({
      to: 'user@example.com',
      template: 'verification',
      actionUrl: VERIFY_URL,
      nodeEnvOverride: 'production',
      apiKeyConfiguredOverride: false,
      fromOverride: '',
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe('blocked_config');
    expect(res.fallbackEligible).toBe(true);
    expect(getEmailServiceStatus().readyForProductionDelivery).toBe(false);
  });

  it('enforces 60s cooldown and hourly caps', async () => {
    const mockSend = vi.fn().mockResolvedValue({ data: { id: 'msg_ok' }, error: null });
    const mockClient = { emails: { send: mockSend } };
    const calls: Array<{ tpl: 'verification' | 'verification_resend' | 'password_reset' | 'password_changed'; url?: string }> = [
      { tpl: 'verification', url: VERIFY_URL },
      { tpl: 'verification_resend', url: VERIFY_URL },
      { tpl: 'password_reset', url: RESET_URL },
      { tpl: 'password_changed' },
    ];

    for (const c of calls) {
      const r = await sendTransactionalEmail({
        to: 'cap@university.edu',
        template: c.tpl,
        actionUrl: c.url,
        ip: '198.51.100.5',
        nodeEnvOverride: 'development',
        emailModeOverride: 'test',
        testRecipientOverride: 'cap@university.edu',
        apiKeyConfiguredOverride: true,
        fromOverride: '',
        resendClientOverride: mockClient as never,
      });
      expect(r.ok).toBe(true);
    }

    const blocked = checkEmailAbuseLimits('cap@university.edu', 'verification', '198.51.100.5');
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.code).toBe('cooldown_active');
  });

  it('validates server continueUrl strictly against allowed HTTPS hosts', () => {
    expect(
      validateServerContinueUrl('https://ais-dev-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app/login')
    ).toBe('https://ais-dev-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app/login');
    expect(validateServerContinueUrl('http://gentle-casing-1m2sj.firebaseapp.com/login')).toBeNull();
    expect(validateServerContinueUrl('https://evil.example/steal')).toBeNull();
  });

  it('diagnoses recipient comparison across casing, whitespace, quotes, invisible chars, stale sessions, and mismatches', () => {
    const matched = diagnoseRecipientComparison({
      authenticatedEmail: '  LokeshChowdary477@Gmail.COM ',
      rawTestRecipient: 'lokeshchowdary477@gmail.com',
      nodeEnv: 'development',
      rawEmailMode: 'test',
      rawEmailFrom: SANDBOX_TEST_FROM,
    });
    expect(matched.exactNormalizedMatch).toBe(true);
    expect(matched.mismatchReason).toBe('match');
    expect(matched.authenticatedEmailSha8).toBe(matched.configuredRecipientSha8);
    expect(matched.authenticatedEmailSha8).toBe('b372353a');
    expect(matched.rawEnvHadQuotes).toBe(false);
    expect(matched.rawEnvHadWhitespace).toBe(false);
    expect(matched.rawEnvHadInvisibleChars).toBe(false);

    const dirtyEnv = diagnoseRecipientComparison({
      authenticatedEmail: 'lokeshchowdary477@gmail.com',
      rawTestRecipient: ' \uFEFF"lokeshchowdary477@gmail.com"\u200B ',
      nodeEnv: 'development',
      rawEmailMode: 'test',
    });
    expect(dirtyEnv.exactNormalizedMatch).toBe(true);
    expect(dirtyEnv.rawEnvHadQuotes).toBe(true);
    expect(dirtyEnv.rawEnvHadWhitespace).toBe(true);
    expect(dirtyEnv.rawEnvHadInvisibleChars).toBe(true);

    const diffLocal = diagnoseRecipientComparison({
      authenticatedEmail: 'channamallulokesh@gmail.com',
      rawTestRecipient: 'lokeshchowdary477@gmail.com',
      nodeEnv: 'development',
      rawEmailMode: 'test',
    });
    expect(diffLocal.exactNormalizedMatch).toBe(false);
    expect(diffLocal.mismatchReason).toBe('different_local_part');
    expect(diffLocal.authenticatedEmailMasked).toBe('ch***@gmail.com');
    expect(diffLocal.configuredRecipientMasked).toBe('lo***@gmail.com');
    expect(diffLocal.authenticatedEmailSha8).toBe('3cddd592');
    expect(diffLocal.configuredRecipientSha8).toBe('b372353a');
    expect(JSON.stringify(diffLocal)).not.toContain('channamallulokesh@gmail.com');
    expect(JSON.stringify(diffLocal)).not.toContain('lokeshchowdary477@gmail.com');

    const diffDomain = diagnoseRecipientComparison({
      authenticatedEmail: 'lokeshchowdary477@outlook.com',
      rawTestRecipient: 'lokeshchowdary477@gmail.com',
      nodeEnv: 'development',
      rawEmailMode: 'test',
    });
    expect(diffDomain.exactNormalizedMatch).toBe(false);
    expect(diffDomain.mismatchReason).toBe('different_domain');

    const staleSession = diagnoseRecipientComparison({
      authenticatedEmail: '',
      rawTestRecipient: 'lokeshchowdary477@gmail.com',
      nodeEnv: 'development',
      rawEmailMode: 'test',
    });
    expect(staleSession.exactNormalizedMatch).toBe(false);
    expect(staleSession.mismatchReason).toBe('missing_authenticated_email');

    const prodMode = diagnoseRecipientComparison({
      authenticatedEmail: 'lokeshchowdary477@gmail.com',
      rawTestRecipient: 'lokeshchowdary477@gmail.com',
      nodeEnv: 'production',
      rawEmailMode: 'test',
    });
    expect(prodMode.emailMode).toBe('production');
    expect(prodMode.exactNormalizedMatch).toBe(false);
    expect(prodMode.mismatchReason).toBe('not_in_test_mode');
  });

  it('invalidates cached Firebase JWT project ID cleanly', () => {
    vi.stubEnv('FIREBASE_PROJECT_ID', 'override-project-one');
    expect(getConfiguredFirebaseProjectId()).toBe('override-project-one');
    invalidateFirebaseJwtCache();
    vi.stubEnv('FIREBASE_PROJECT_ID', 'override-project-two');
    expect(getConfiguredFirebaseProjectId()).toBe('override-project-two');
    vi.stubEnv('FIREBASE_PROJECT_ID', '');
    invalidateFirebaseJwtCache();
    expect(getConfiguredFirebaseProjectId()).toBeTruthy();
  });

  it('selects native Firebase auth emails whenever Admin SDK permissions or Resend config are unavailable', () => {
    expect(
      selectAuthEmailProvider({
        emailMode: 'test',
        resendApiKeyConfigured: true,
        emailFromConfigured: true,
        isSandboxSender: true,
        testRecipientConfigured: true,
        adminInitialized: true,
        adminCircuitOpen: true,
        adminLastErrorCode: 'admin_api_disabled',
      }).provider
    ).toBe('firebase_native');

    expect(
      selectAuthEmailProvider({
        emailMode: 'production',
        resendApiKeyConfigured: true,
        emailFromConfigured: true,
        isSandboxSender: true,
        testRecipientConfigured: false,
        adminInitialized: true,
        adminCircuitOpen: false,
        adminLastErrorCode: null,
      }).provider
    ).toBe('firebase_native');

    expect(
      selectAuthEmailProvider({
        emailMode: 'test',
        resendApiKeyConfigured: true,
        emailFromConfigured: true,
        isSandboxSender: true,
        testRecipientConfigured: false,
        adminInitialized: true,
        adminCircuitOpen: false,
        adminLastErrorCode: null,
      }).provider
    ).toBe('firebase_native');

    expect(
      selectAuthEmailProvider({
        emailMode: 'test',
        resendApiKeyConfigured: true,
        emailFromConfigured: true,
        isSandboxSender: true,
        testRecipientConfigured: true,
        adminInitialized: true,
        adminCircuitOpen: false,
        adminLastErrorCode: 'iam_permission_denied',
      }).provider
    ).toBe('firebase_native');

    expect(
      selectAuthEmailProvider({
        emailMode: 'test',
        resendApiKeyConfigured: true,
        emailFromConfigured: true,
        isSandboxSender: true,
        testRecipientConfigured: true,
        adminInitialized: true,
        adminCircuitOpen: false,
        adminLastErrorCode: null,
      }).provider
    ).toBe('resend');

    expect(
      selectAuthEmailProvider({
        emailMode: 'production',
        resendApiKeyConfigured: true,
        emailFromConfigured: true,
        isSandboxSender: false,
        testRecipientConfigured: false,
        adminInitialized: true,
        adminCircuitOpen: false,
        adminLastErrorCode: null,
      }).provider
    ).toBe('resend');
  });
});
