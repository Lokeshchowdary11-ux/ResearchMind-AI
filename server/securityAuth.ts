import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { verifyFirebaseIdToken } from './firebaseJwt.ts';
import { redactSensitiveText } from './security.ts';

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'supervisor'
  | 'researcher'
  | 'collaborator'
  | 'reviewer'
  | 'student'
  | 'guest';

export const ALL_RBAC_ROLES: UserRole[] = [
  'super_admin',
  'admin',
  'supervisor',
  'researcher',
  'collaborator',
  'reviewer',
  'student',
];

export interface AuthSession {
  sid: string;
  userId: string;
  email?: string;
  displayName: string;
  role: UserRole;
  isGuest: boolean;
  mfaVerified: boolean;
  mfaEnabled: boolean;
  emailVerified?: boolean;
  provider?: 'local' | 'firebase';
  issuedAt: number;
  expiresAt: number;
}

interface StoredAccount {
  userId: string;
  email: string;
  displayName: string;
  passwordSalt: string;
  passwordHash: string;
  role: UserRole;
  mfaEnabled: boolean;
  mfaSecretBase32?: string;
  pendingMfaSecretBase32?: string;
  createdAt: string;
}

export interface PrivateDocumentRecord {
  id: string;
  ownerId: string;
  title: string;
  sizeBytes: number;
  mimeType: string;
  createdAt: string;
}

export interface SecurityEvent {
  id: string;
  timestamp: string;
  category: 'auth' | 'rbac' | 'csrf' | 'cors' | 'rate_limit' | 'ssrf' | 'prompt_guard' | 'upload' | 'mfa';
  severity: 'info' | 'warning' | 'blocked';
  message: string;
  actorId?: string;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SIGNING_KEY = process.env.SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest()
  : crypto.randomBytes(32);

const accountsByEmail = new Map<string, StoredAccount>();
const accountsById = new Map<string, StoredAccount>();
const revokedSessions = new Set<string>();
const privateVault = new Map<string, PrivateDocumentRecord[]>();
const securityEvents: SecurityEvent[] = [];

const loginFailures = new Map<string, { count: number; lockedUntil: number }>();
const resendCooldowns = new Map<string, number>();
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

export function checkEmailResendCooldown(key: string): { allowed: boolean; retryAfterSeconds: number } {
  const norm = key.trim().toLowerCase().slice(0, 160);
  const now = Date.now();
  const nextAllowedAt = resendCooldowns.get(norm) ?? 0;
  if (now < nextAllowedAt) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((nextAllowedAt - now) / 1000)) };
  }
  resendCooldowns.set(norm, now + RESEND_COOLDOWN_MS);
  if (resendCooldowns.size > 2000) {
    for (const [k, exp] of resendCooldowns.entries()) {
      if (now >= exp) resendCooldowns.delete(k);
    }
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordSecurityEvent(
  category: SecurityEvent['category'],
  severity: SecurityEvent['severity'],
  message: string,
  actorId?: string
) {
  const safeMsg = redactSensitiveText(message);
  securityEvents.unshift({
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    category,
    severity,
    message: safeMsg,
    actorId: actorId ? actorId.slice(0, 32) : undefined,
  });
  if (securityEvents.length > 200) securityEvents.length = 200;
}

export function getSecurityEvents(session: AuthSession): SecurityEvent[] {
  if (session.role === 'admin' || session.role === 'super_admin') return securityEvents.slice(0, 100);
  return securityEvents.filter((e) => !e.actorId || e.actorId === session.userId).slice(0, 40);
}

// Password hashing via Node scrypt + random salt
export function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { salt: usedSalt, hash: derived };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

// Base32 + RFC 6238 TOTP MFA (no external deps)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(byteLen = 20): string {
  const bytes = crypto.randomBytes(byteLen);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function hotp(key: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const code =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotp(secretBase32: string, token: string): boolean {
  const clean = token.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  const key = decodeBase32(secretBase32);
  const currentStep = Math.floor(Date.now() / 1000 / 30);
  // Allow ±1 time step (30s drift window)
  for (let delta = -1; delta <= 1; delta++) {
    const expected = hotp(key, currentStep + delta);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) return true;
  }
  return false;
}

// HMAC-SHA256 stateless Bearer tokens
function signPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', SIGNING_KEY).update(payloadB64).digest('base64url');
}

export function issueToken(session: AuthSession): string {
  const payloadB64 = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifyToken(token: string): AuthSession | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expected = signPayload(payloadB64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const session = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AuthSession;
    if (!session.sid || !session.userId || Date.now() > session.expiresAt) return null;
    if (revokedSessions.has(session.sid)) return null;
    return session;
  } catch {
    return null;
  }
}

export function createGuestSession(): { token: string; session: AuthSession } {
  const now = Date.now();
  const userId = `guest_${crypto.randomBytes(8).toString('hex')}`;
  const session: AuthSession = {
    sid: crypto.randomBytes(12).toString('hex'),
    userId,
    displayName: 'Isolated Guest',
    role: 'guest',
    isGuest: true,
    mfaVerified: false,
    mfaEnabled: false,
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  recordSecurityEvent('auth', 'info', 'Created isolated guest session', userId);
  return { token: issueToken(session), session };
}

export function registerAccount(params: {
  email: string;
  password: string;
  displayName: string;
}): { token: string; session: AuthSession } {
  const normEmail = params.email.trim().toLowerCase();
  if (accountsByEmail.has(normEmail)) {
    throw new Error('An account with that email already exists.');
  }
  const { salt, hash } = hashPassword(params.password);
  const isFirstUser = accountsByEmail.size === 0;
  const userId = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const account: StoredAccount = {
    userId,
    email: normEmail,
    displayName: params.displayName.trim().slice(0, 60) || normEmail.split('@')[0],
    passwordSalt: salt,
    passwordHash: hash,
    role: isFirstUser ? 'admin' : 'researcher',
    mfaEnabled: false,
    createdAt: new Date().toISOString(),
  };
  accountsByEmail.set(normEmail, account);
  accountsById.set(userId, account);

  const now = Date.now();
  const session: AuthSession = {
    sid: crypto.randomBytes(12).toString('hex'),
    userId,
    email: normEmail,
    displayName: account.displayName,
    role: account.role,
    isGuest: false,
    mfaVerified: true,
    mfaEnabled: false,
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  recordSecurityEvent('auth', 'info', `Registered ${account.role} account`, userId);
  return { token: issueToken(session), session };
}

export function loginAccount(params: {
  email: string;
  password: string;
  totpCode?: string;
}): { token?: string; session?: AuthSession; mfaRequired?: boolean } {
  const normEmail = params.email.trim().toLowerCase();
  const failState = loginFailures.get(normEmail);
  const now = Date.now();
  if (failState && failState.lockedUntil > now) {
    const secs = Math.max(1, Math.ceil((failState.lockedUntil - now) / 1000));
    recordSecurityEvent('auth', 'blocked', `Blocked locked-out login attempt for ${normEmail}`);
    const err = new Error(`Too many failed attempts. Account temporarily locked for ${secs}s.`);
    (err as Error & { status?: number; retryAfterSeconds?: number }).status = 429;
    (err as Error & { status?: number; retryAfterSeconds?: number }).retryAfterSeconds = secs;
    throw err;
  }

  const account = accountsByEmail.get(normEmail);
  if (!account || !verifyPassword(params.password, account.passwordSalt, account.passwordHash)) {
    const nextCount = (failState?.count ?? 0) + 1;
    const lockedUntil = nextCount >= MAX_LOGIN_FAILURES ? now + LOGIN_LOCKOUT_MS : 0;
    loginFailures.set(normEmail, { count: nextCount, lockedUntil });
    recordSecurityEvent(
      'auth',
      lockedUntil ? 'blocked' : 'warning',
      lockedUntil
        ? `Locked account after ${nextCount} failed login attempts for ${normEmail}`
        : `Failed login attempt (${nextCount}/${MAX_LOGIN_FAILURES}) for ${normEmail}`
    );
    throw new Error('Invalid email or password.');
  }

  loginFailures.delete(normEmail);

  if (account.mfaEnabled && account.mfaSecretBase32) {
    if (!params.totpCode) {
      return { mfaRequired: true };
    }
    if (!verifyTotp(account.mfaSecretBase32, params.totpCode)) {
      recordSecurityEvent('mfa', 'warning', 'Invalid MFA verification code submitted', account.userId);
      throw new Error('Invalid 6-digit MFA authenticator code.');
    }
  }

  const session: AuthSession = {
    sid: crypto.randomBytes(12).toString('hex'),
    userId: account.userId,
    email: account.email,
    displayName: account.displayName,
    role: account.role,
    isGuest: false,
    mfaVerified: account.mfaEnabled,
    mfaEnabled: account.mfaEnabled,
    provider: 'local',
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  recordSecurityEvent('auth', 'info', `Authenticated ${account.role} session`, account.userId);
  return { token: issueToken(session), session };
}

export function revokeSession(sid: string, userId?: string) {
  revokedSessions.add(sid);
  recordSecurityEvent('auth', 'info', 'Session revoked (signed out)', userId);
}

export function startMfaSetup(userId: string): { secret: string; otpauthUri: string } {
  const account = accountsById.get(userId);
  if (!account) throw new Error('Account required to enable MFA. Sign in with email first.');
  const secret = generateBase32Secret(20);
  account.pendingMfaSecretBase32 = secret;
  const label = encodeURIComponent(`ResearchMind AI:${account.email}`);
  const issuer = encodeURIComponent('ResearchMind AI');
  return {
    secret,
    otpauthUri: `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`,
  };
}

export function confirmMfaSetup(userId: string, code: string): { token: string; session: AuthSession } {
  const account = accountsById.get(userId);
  if (!account || !account.pendingMfaSecretBase32) {
    throw new Error('Start MFA setup before confirming a verification code.');
  }
  if (!verifyTotp(account.pendingMfaSecretBase32, code)) {
    recordSecurityEvent('mfa', 'warning', 'MFA confirmation code mismatch', userId);
    throw new Error('Invalid 6-digit code. Check your authenticator clock and retry.');
  }
  account.mfaSecretBase32 = account.pendingMfaSecretBase32;
  account.pendingMfaSecretBase32 = undefined;
  account.mfaEnabled = true;
  recordSecurityEvent('mfa', 'info', 'Enabled RFC-6238 TOTP MFA', userId);

  const now = Date.now();
  const session: AuthSession = {
    sid: crypto.randomBytes(12).toString('hex'),
    userId: account.userId,
    email: account.email,
    displayName: account.displayName,
    role: account.role,
    isGuest: false,
    mfaVerified: true,
    mfaEnabled: true,
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  return { token: issueToken(session), session };
}

export function disableMfa(userId: string): void {
  const account = accountsById.get(userId);
  if (!account) throw new Error('Account not found.');
  account.mfaEnabled = false;
  account.mfaSecretBase32 = undefined;
  account.pendingMfaSecretBase32 = undefined;
  recordSecurityEvent('mfa', 'info', 'Disabled TOTP MFA', userId);
}

// Per-user private document metadata vault (strict userId isolation)
export function recordPrivateDocument(ownerId: string, doc: Omit<PrivateDocumentRecord, 'ownerId' | 'id' | 'createdAt'>): PrivateDocumentRecord {
  const entry: PrivateDocumentRecord = {
    id: `pdoc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ownerId,
    title: doc.title.slice(0, 180),
    sizeBytes: doc.sizeBytes,
    mimeType: doc.mimeType,
    createdAt: new Date().toISOString(),
  };
  const existing = privateVault.get(ownerId) ?? [];
  privateVault.set(ownerId, [entry, ...existing].slice(0, 60));
  return entry;
}

export function listPrivateDocuments(ownerId: string): PrivateDocumentRecord[] {
  return privateVault.get(ownerId) ?? [];
}

export function deleteUserServerData(ownerId: string): void {
  privateVault.delete(ownerId);
  recordSecurityEvent('auth', 'info', 'Deleted user-scoped server vault data', ownerId);
}

// Verify Bearer token (server HMAC session OR RS256 Firebase ID token).
// Fail closed with HTTP 401 when a caller supplies an invalid, expired, forged, or revoked token.
export function attachOptionalAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = header.slice(7).trim();
  if (!token) {
    recordSecurityEvent('auth', 'blocked', `Empty Bearer token rejected on ${req.path}`);
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  const localSession = verifyToken(token);
  if (localSession) {
    (req as Request & { auth?: AuthSession }).auth = localSession;
    next();
    return;
  }

  // If 3-part JWT, verify cryptographically as Firebase ID token (RS256)
  if (token.split('.').length === 3) {
    verifyFirebaseIdToken(token)
      .then((fb) => {
        if (!fb) {
          recordSecurityEvent('auth', 'blocked', `Rejected invalid/expired Firebase ID token on ${req.path}`);
          res.status(401).json({ error: 'Expired, invalid, or forged Firebase ID token.' });
          return;
        }
        const sidHash = crypto.createHash('sha256').update(token).digest('hex').slice(0, 24);
        if (revokedSessions.has(sidHash)) {
          res.status(401).json({ error: 'Authentication session has been revoked.' });
          return;
        }
        const fbSession: AuthSession = {
          sid: sidHash,
          userId: fb.uid,
          email: fb.email ? fb.email.trim().toLowerCase() : undefined,
          displayName: fb.name || fb.email?.split('@')[0] || 'Researcher',
          // Never trust client-supplied roles; default to least-privilege researcher.
          role: 'researcher',
          isGuest: false,
          mfaVerified: false,
          mfaEnabled: false,
          emailVerified: fb.emailVerified,
          provider: 'firebase',
          issuedAt: fb.issuedAt * 1000,
          expiresAt: fb.expiresAt * 1000,
        };
        (req as Request & { auth?: AuthSession }).auth = fbSession;
        next();
      })
      .catch(() => {
        recordSecurityEvent('auth', 'blocked', `Token verification failure on ${req.path}`);
        res.status(401).json({ error: 'Authentication token verification failed.' });
      });
    return;
  }

  recordSecurityEvent('auth', 'blocked', `Rejected invalid/forged Bearer token on ${req.path}`);
  res.status(401).json({ error: 'Expired, invalid, or revoked authentication token.' });
}

export function getRequestAuth(req: Request): AuthSession | null {
  return (req as Request & { auth?: AuthSession }).auth ?? null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = getRequestAuth(req);
  if (!auth) {
    recordSecurityEvent('rbac', 'blocked', `Blocked unauthenticated access to ${req.path}`);
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  next();
}

export function requireMfa(req: Request, res: Response, next: NextFunction) {
  const auth = getRequestAuth(req);
  if (!auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (auth.mfaEnabled && !auth.mfaVerified) {
    recordSecurityEvent('mfa', 'blocked', `MFA verification required for ${req.path}`, auth.userId);
    res.status(403).json({ error: 'Multi-factor authentication verification required.' });
    return;
  }
  next();
}

export function requireRole(allowed: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const auth = getRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Session required.' });
      return;
    }
    if (!allowed.includes(auth.role)) {
      recordSecurityEvent('rbac', 'blocked', `Role "${auth.role}" denied access to ${req.path}`, auth.userId);
      res.status(403).json({ error: `Insufficient permissions. Required role: ${allowed.join(' or ')}.` });
      return;
    }
    next();
  };
}

function safeOriginHost(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*') return '';
  try {
    const parsed = trimmed.includes('://') ? new URL(trimmed) : new URL(`https://${trimmed}`);
    return parsed.host.toLowerCase();
  } catch {
    return '';
  }
}

// Restrictive CORS & CSRF Origin check (strict allowlist, zero wildcards)
export function isAllowedOrigin(origin: string | undefined, req: Request): boolean {
  if (!origin) return true; // same-origin navigation / server health checks
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
    const reqHost = String(req.headers.host || '').toLowerCase();
    const allowed = new Set<string>(['research-mind-ai-red.vercel.app']);
    for (const candidate of [
      process.env.APP_URL,
      process.env.VERCEL_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ]) {
      const h = safeOriginHost(candidate);
      if (h) allowed.add(h);
    }
    if (process.env.ALLOWED_ORIGINS) {
      for (const item of process.env.ALLOWED_ORIGINS.split(',')) {
        const h = safeOriginHost(item);
        if (h) allowed.add(h);
      }
    }
    return (
      originHost === reqHost ||
      (Boolean(forwardedHost) && originHost === forwardedHost) ||
      allowed.has(originHost) ||
      originHost.startsWith('localhost:') ||
      originHost.startsWith('127.0.0.1:')
    );
  } catch {
    return false;
  }
}
