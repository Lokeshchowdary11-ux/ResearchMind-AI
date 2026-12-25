import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  signInProvider?: string;
  authTime: number;
  issuedAt: number;
  expiresAt: number;
  issuer: string;
  audience: string;
}

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;
let cachedProjectId: string | null = null;

export function invalidateFirebaseJwtCache(): void {
  cachedProjectId = null;
  cachedCerts = null;
}

export function getConfiguredFirebaseProjectId(): string | null {
  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  if (cachedProjectId) return cachedProjectId;
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
        if (typeof cfg.projectId === 'string' && cfg.projectId.trim()) {
          cachedProjectId = cfg.projectId.trim();
          return cachedProjectId;
        }
      }
    } catch {
      // continue checking fallback paths; verifier fails closed if none match
    }
  }
  return null;
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(GOOGLE_CERTS_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`Failed to fetch Firebase public certificates (HTTP ${res.status})`);
    const certs = (await res.json()) as Record<string, string>;
    const cc = res.headers.get('cache-control') || '';
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const maxAgeMs = maxAgeMatch ? Math.min(24 * 3600_000, Math.max(60_000, Number(maxAgeMatch[1]) * 1000)) : 3600_000;
    cachedCerts = { certs, expiresAtMs: now + maxAgeMs };
    return certs;
  } finally {
    clearTimeout(timeout);
  }
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

/**
 * Cryptographically verifies a Firebase ID token (RS256) against Google's official
 * x509 certificates without requiring IAM or service-account keys.
 * Fails closed on any malformed, forged, expired, wrong-audience, or wrong-issuer token.
 */
export async function verifyFirebaseIdToken(
  token: string,
  options?: { expectedProjectId?: string; certsOverride?: Record<string, string>; nowSeconds?: number }
): Promise<VerifiedFirebaseToken | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const projectId = options?.expectedProjectId || getConfiguredFirebaseProjectId();
  if (!projectId) return null;

  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64);
  if (!payload) return null;

  const nowSec = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : 0;
  const iss = typeof payload.iss === 'string' ? payload.iss : '';
  const aud = typeof payload.aud === 'string' ? payload.aud : '';
  const sub = typeof payload.sub === 'string' ? payload.sub : '';

  if (exp <= nowSec) return null;
  if (iat > nowSec + 300) return null;
  if (authTime > nowSec + 300) return null;
  if (iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (aud !== projectId) return null;
  if (!sub || sub.length > 128) return null;

  let certs: Record<string, string>;
  try {
    certs = options?.certsOverride ?? (await fetchGooglePublicCerts());
  } catch {
    return null; // fail closed if certs cannot be retrieved
  }
  const cert = certs[header.kid];
  if (!cert) return null;

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64, 'base64url');
    if (!verifier.verify(cert, sigBuf)) return null;
  } catch {
    return null;
  }

  const firebaseClaim =
    payload.firebase && typeof payload.firebase === 'object'
      ? (payload.firebase as { sign_in_provider?: string })
      : undefined;

  return {
    uid: sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    signInProvider: firebaseClaim?.sign_in_provider,
    authTime,
    issuedAt: iat,
    expiresAt: exp,
    issuer: iss,
    audience: aud,
  };
}
