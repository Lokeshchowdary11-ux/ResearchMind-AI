import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export type UserRole = 'guest' | 'researcher' | 'admin';

export interface AuthSession {
  sid: string;
  userId: string;
  email?: string;
  displayName: string;
  role: UserRole;
  isGuest: boolean;
  mfaVerified: boolean;
  mfaEnabled: boolean;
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

export function recordSecurityEvent(
  category: SecurityEvent['category'],
  severity: SecurityEvent['severity'],
  message: string,
  actorId?: string
) {
  const safeMsg = message.replace(/(AIza|sk-|ghp_)[A-Za-z0-9_-]+/g, '[redacted-token]').slice(0, 220);
  securityEvents.unshift({
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    category,
    severity,
    message: safeMsg,
    actorId: actorId ? actorId.slice(0, 32) : undefined,
  });
  if (securityEvents.length > 150) securityEvents.length = 150;
}

export function getSecurityEvents(session: AuthSession): SecurityEvent[] {
  if (session.role === 'admin') return securityEvents.slice(0, 80);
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
  const account = accountsByEmail.get(normEmail);
  if (!account || !verifyPassword(params.password, account.passwordSalt, account.passwordHash)) {
    recordSecurityEvent('auth', 'warning', `Failed login attempt for ${normEmail}`);
    throw new Error('Invalid email or password.');
  }

  if (account.mfaEnabled && account.mfaSecretBase32) {
    if (!params.totpCode) {
      return { mfaRequired: true };
    }
    if (!verifyTotp(account.mfaSecretBase32, params.totpCode)) {
      recordSecurityEvent('mfa', 'warning', 'Invalid MFA verification code submitted', account.userId);
      throw new Error('Invalid 6-digit MFA authenticator code.');
    }
  }

  const now = Date.now();
  const session: AuthSession = {
    sid: crypto.randomBytes(12).toString('hex'),
    userId: account.userId,
    email: account.email,
    displayName: account.displayName,
    role: account.role,
    isGuest: false,
    mfaVerified: account.mfaEnabled,
    mfaEnabled: account.mfaEnabled,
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

// Extract bearer token from request (or gracefully treat unauthenticated as ephemeral guest scope)
export function attachOptionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    const session = verifyToken(token);
    if (session) {
      (req as Request & { auth?: AuthSession }).auth = session;
    }
  }
  next();
}

export function getRequestAuth(req: Request): AuthSession | null {
  return (req as Request & { auth?: AuthSession }).auth ?? null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = getRequestAuth(req);
  if (!auth) {
    recordSecurityEvent('rbac', 'blocked', `Blocked unauthenticated access to ${req.path}`);
    res.status(401).json({ error: 'Authentication or guest session token required.' });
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

// Restrictive CORS & CSRF Origin check
export function isAllowedOrigin(origin: string | undefined, req: Request): boolean {
  if (!origin) return true; // same-origin navigation / curl
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
    const reqHost = String(req.headers.host || '').toLowerCase();
    const appUrlHost = process.env.APP_URL ? new URL(process.env.APP_URL).host.toLowerCase() : '';
    return (
      originHost === reqHost ||
      (Boolean(forwardedHost) && originHost === forwardedHost) ||
      (Boolean(appUrlHost) && originHost === appUrlHost) ||
      originHost.startsWith('localhost:') ||
      originHost.startsWith('127.0.0.1:')
    );
  } catch {
    return false;
  }
}
