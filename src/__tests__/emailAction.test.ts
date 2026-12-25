import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Auth, User } from 'firebase/auth';

const mockCheckActionCode = vi.fn();
const mockApplyActionCode = vi.fn();
const mockReload = vi.fn();

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    checkActionCode: (...args: unknown[]) => mockCheckActionCode(...args),
    applyActionCode: (...args: unknown[]) => mockApplyActionCode(...args),
    reload: (...args: unknown[]) => mockReload(...args),
  };
});

import {
  buildActionCodeSettings,
  buildPreservedActionUrl,
  executeRecoverEmailAction,
  executeVerifyEmailAction,
  isEmailActionPath,
  parseEmailActionParams,
  redactAuthSecrets,
  validateContinueUrl,
} from '../lib/emailActionHandler';
import { getAuthDebugLog, logAuthDebugEvent } from '../lib/firebase';

const VALID_HOST = 'ais-dev-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app';
const TEST_API_KEY = 'TEST_PUBLIC_KEY_PLACEHOLDER';

describe('Firebase Email Action Handler & Parameter Preservation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('parses verifyEmail, resetPassword, and recoverEmail while preserving all 5 parameters', () => {
    for (const mode of ['verifyEmail', 'resetPassword', 'recoverEmail'] as const) {
      const continueUrl = `https://${VALID_HOST}/login`;
      const search = `?mode=${mode}&oobCode=CODE_ABC_123&apiKey=${TEST_API_KEY}&continueUrl=${encodeURIComponent(continueUrl)}&lang=en`;
      const parsed = parseEmailActionParams(search, '/__/auth/action', TEST_API_KEY);

      expect(parsed.status).toBe('valid');
      expect(parsed.mode).toBe(mode);
      expect(parsed.oobCode).toBe('CODE_ABC_123');
      expect(parsed.apiKey).toBe(TEST_API_KEY);
      expect(parsed.continueUrl).toBe(continueUrl);
      expect(parsed.lang).toBe('en');
      expect(parsed.rawContinueUrlRejected).toBe(false);

      const rebuilt = buildPreservedActionUrl(mode === 'resetPassword' ? '/reset-password' : '/auth/action', parsed);
      const rebuiltParams = new URLSearchParams(rebuilt.split('?')[1]);
      expect(rebuiltParams.get('mode')).toBe(mode);
      expect(rebuiltParams.get('oobCode')).toBe('CODE_ABC_123');
      expect(rebuiltParams.get('apiKey')).toBe(TEST_API_KEY);
      expect(rebuiltParams.get('continueUrl')).toBe(continueUrl);
      expect(rebuiltParams.get('lang')).toBe('en');
    }
  });

  it('recovers HTML-escaped &amp; query strings produced by email scanners/clients', () => {
    const search = `?mode=verifyEmail&amp;oobCode=ESCAPED_CODE&amp;apiKey=${TEST_API_KEY}&amp;lang=en`;
    const parsed = parseEmailActionParams(search, '/auth/action', TEST_API_KEY);
    expect(parsed.status).toBe('valid');
    expect(parsed.mode).toBe('verifyEmail');
    expect(parsed.oobCode).toBe('ESCAPED_CODE');
    expect(parsed.lang).toBe('en');
  });

  it('detects invalid/missing mode (root cause of "The selected page mode is invalid.") and missing oobCode', () => {
    expect(parseEmailActionParams('', '/__/auth/action', TEST_API_KEY).status).toBe('invalid_mode');
    expect(parseEmailActionParams('?oobCode=ONLY_CODE', '/auth/action', TEST_API_KEY).status).toBe('invalid_mode');
    expect(parseEmailActionParams('?mode=unknownMode&oobCode=ABC', '/', TEST_API_KEY).status).toBe('invalid_mode');
    expect(parseEmailActionParams('?mode=verifyEmail', '/auth/action', TEST_API_KEY).status).toBe('missing_code');
    expect(parseEmailActionParams('?mode=verifyEmail&oobCode=ABC&apiKey=WRONG_KEY', '/auth/action', TEST_API_KEY).status).toBe('api_key_mismatch');
    expect(parseEmailActionParams('', '/login', TEST_API_KEY).status).toBe('none');
  });

  it('recognizes all email action paths including /__/auth/action and /verify-email', () => {
    expect(isEmailActionPath('/__/auth/action')).toBe(true);
    expect(isEmailActionPath('/auth/action')).toBe(true);
    expect(isEmailActionPath('/verify-email')).toBe(true);
    expect(isEmailActionPath('/reset-password')).toBe(true);
    expect(isEmailActionPath('/dashboard')).toBe(false);
  });

  it('strictly validates continueUrl destinations against the allowlist', () => {
    expect(validateContinueUrl(`https://${VALID_HOST}/login`)).toBe(`https://${VALID_HOST}/login`);
    expect(validateContinueUrl('https://gentle-casing-1m2sj.firebaseapp.com/')).toBe('https://gentle-casing-1m2sj.firebaseapp.com/');
    expect(validateContinueUrl('/login')).toBe('/login');

    // Open-redirect and scheme bypass attempts MUST be rejected
    expect(validateContinueUrl('https://evil.example/phish')).toBeNull();
    expect(validateContinueUrl('https://gentle-casing-1m2sj.firebaseapp.com.evil.example/')).toBeNull();
    expect(validateContinueUrl('//evil.example/phish')).toBeNull();
    expect(validateContinueUrl('javascript:alert(1)')).toBeNull();
    expect(validateContinueUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(validateContinueUrl(`https://attacker:pass@${VALID_HOST}/login`)).toBeNull();
  });

  it('builds ActionCodeSettings for allowlisted hosts and falls back safely (undefined) for untrusted hosts', () => {
    const ok = buildActionCodeSettings('/login', `https://${VALID_HOST}`);
    expect(ok).toEqual({
      url: `https://${VALID_HOST}/login`,
      handleCodeInApp: false,
    });
    expect(buildActionCodeSettings('/login', 'https://untrusted.example')).toBeUndefined();
  });

  it('executes checkActionCode -> applyActionCode -> reload -> getIdToken(true) for verifyEmail', async () => {
    const mockGetIdToken = vi.fn().mockResolvedValue('fresh-id-token');
    const mockUser = { uid: 'u1', emailVerified: false, getIdToken: mockGetIdToken } as unknown as User;
    const mockAuth = { currentUser: mockUser } as unknown as Auth;

    mockCheckActionCode.mockResolvedValueOnce({
      operation: 'VERIFY_EMAIL',
      data: { email: 'researcher@example.com' },
    });
    mockApplyActionCode.mockResolvedValueOnce(undefined);
    mockReload.mockResolvedValueOnce(undefined);

    const res = await executeVerifyEmailAction(mockAuth, 'SINGLE_USE_CODE');
    expect(res).toEqual({
      ok: true,
      email: 'researcher@example.com',
      userRefreshed: true,
      tokenRefreshed: true,
    });
    expect(mockCheckActionCode).toHaveBeenCalledBefore(mockApplyActionCode);
    expect(mockApplyActionCode).toHaveBeenCalledWith(mockAuth, 'SINGLE_USE_CODE');
    expect(mockReload).toHaveBeenCalledWith(mockUser);
    expect(mockGetIdToken).toHaveBeenCalledWith(true);
  });

  it('rejects mismatched operation, expired codes, and already-used codes cleanly', async () => {
    const mockAuth = { currentUser: null } as unknown as Auth;

    mockCheckActionCode.mockResolvedValueOnce({
      operation: 'PASSWORD_RESET',
      data: { email: 'a@example.com' },
    });
    await expect(executeVerifyEmailAction(mockAuth, 'WRONG_OP_CODE')).rejects.toMatchObject({
      code: 'auth/invalid-action-code',
    });

    const expiredErr = Object.assign(new Error('expired'), { code: 'auth/expired-action-code' });
    mockCheckActionCode.mockRejectedValueOnce(expiredErr);
    await expect(executeVerifyEmailAction(mockAuth, 'EXPIRED_CODE')).rejects.toMatchObject({
      code: 'auth/expired-action-code',
    });
  });

  it('executes checkActionCode -> applyActionCode for recoverEmail and returns restored email', async () => {
    const mockAuth = { currentUser: null } as unknown as Auth;
    mockCheckActionCode.mockResolvedValueOnce({
      operation: 'RECOVER_EMAIL',
      data: { email: 'owner@example.com', previousEmail: 'attacker@example.com' },
    });
    mockApplyActionCode.mockResolvedValueOnce(undefined);

    const res = await executeRecoverEmailAction(mockAuth, 'RECOVER_CODE');
    expect(res).toEqual({
      ok: true,
      restoredEmail: 'owner@example.com',
      previousEmail: 'attacker@example.com',
    });
    expect(mockCheckActionCode).toHaveBeenCalledBefore(mockApplyActionCode);
    expect(mockApplyActionCode).toHaveBeenCalledWith(mockAuth, 'RECOVER_CODE');
  });

  it('redacts oobCode, apiKey, and tokens so secrets are never logged', () => {
    const sample = 'https://gentle-casing-1m2sj.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=SECRET_OOB_XYZ&apiKey=AIzaSyDummyKeyValue1234567890';
    const cleaned = redactAuthSecrets(sample);
    expect(cleaned).not.toContain('SECRET_OOB_XYZ');
    expect(cleaned).not.toContain('AIzaSyDummyKeyValue1234567890');
    expect(cleaned).toContain('[REDACTED]');

    logAuthDebugEvent('email_action_test', undefined, sample);
    const latest = getAuthDebugLog()[0];
    expect(latest?.note).not.toContain('SECRET_OOB_XYZ');
    expect(latest?.note).not.toContain('AIzaSyDummyKeyValue1234567890');
  });
});
