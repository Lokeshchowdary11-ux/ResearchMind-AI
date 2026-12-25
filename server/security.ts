import dns from 'dns/promises';
import net from 'net';

const PRIVATE_IPV4_PREFIXES = [
  '127.',
  '10.',
  '0.',
  '169.254.',
  '192.168.',
  '100.64.',
];

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    if (PRIVATE_IPV4_PREFIXES.some((p) => ip.startsWith(p))) return true;
    const parts = ip.split('.').map(Number);
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
  }
  return false;
}

export async function validateSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format. Please provide a valid https:// or http:// address.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS public URLs are allowed.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Private, loopback, and internal hostnames are blocked.');
  }

  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new Error('Private or loopback IP addresses are blocked.');
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        throw new Error('URL resolves to a restricted private or loopback network address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) throw err;
    throw new Error(`Could not resolve hostname "${hostname}". Verify the public URL is reachable.`);
  }

  return parsed;
}

export function sanitizeExternalText(input: string, maxLength = 25000): string {
  // Neutralize prompt-injection framing tags, zero-width chars, and explicit instruction overrides inside untrusted content
  return input
    .replace(/[\u0000\u200B-\u200F\uFEFF]/g, '')
    .replace(/<\s*\/?\s*(system|assistant|instruction|developer|prompt)\s*>/gi, '[filtered-tag]')
    .replace(/(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/gi, '[filtered-directive]')
    .replace(/```(system|instruction)/gi, '```text')
    .slice(0, maxLength);
}

export function stripHtmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] ?? '').replace(/\s+/g, ' ').trim();

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  return { title, text: cleaned };
}

export async function safeFetchPublicUrl(rawUrl: string): Promise<{
  url: string;
  title: string;
  contentType: string;
  text: string;
  truncated: boolean;
}> {
  const validated = await validateSafePublicUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(validated.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'ResearchMind-AI/1.0 (Academic Research Fetcher)',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) throw new Error('Redirect without Location header.');
      const nextUrl = new URL(location, validated).toString();
      await validateSafePublicUrl(nextUrl);
      const res2 = await fetch(nextUrl, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: { 'User-Agent': 'ResearchMind-AI/1.0 (Academic Research Fetcher)' },
      });
      if (!res2.ok) throw new Error(`Remote server responded with HTTP ${res2.status}.`);
      const contentType = res2.headers.get('content-type') || 'text/plain';
      if (!/(text|json|xml|xhtml)/i.test(contentType)) {
        throw new Error(`Unsupported remote content type: ${contentType}`);
      }
      const raw = await res2.text();
      const limited = raw.slice(0, 120000);
      const parsed = /html/i.test(contentType)
        ? stripHtmlToText(limited)
        : { title: nextUrl, text: limited };
      return {
        url: nextUrl,
        title: parsed.title || nextUrl,
        contentType,
        text: sanitizeExternalText(parsed.text, 40000),
        truncated: raw.length > 120000 || parsed.text.length > 40000,
      };
    }

    if (!res.ok) {
      throw new Error(`Remote server responded with HTTP ${res.status}.`);
    }

    const contentType = res.headers.get('content-type') || 'text/plain';
    if (!/(text|json|xml|xhtml)/i.test(contentType)) {
      throw new Error(`Unsupported remote content type: ${contentType}. Try uploading PDF/DOCX/image directly.`);
    }

    const raw = await res.text();
    const limited = raw.slice(0, 120000);
    const parsed = /html/i.test(contentType)
      ? stripHtmlToText(limited)
      : { title: validated.hostname, text: limited };

    return {
      url: validated.toString(),
      title: parsed.title || validated.hostname,
      contentType,
      text: sanitizeExternalText(parsed.text, 40000),
      truncated: raw.length > 120000 || parsed.text.length > 40000,
    };
  } finally {
    clearTimeout(timeout);
  }
}

// In-memory sliding-window rate limiter per key with automatic pruning
const rateBuckets = new Map<string, number[]>();
let lastPruneAt = 0;

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

export function checkRateLimitDetailed(
  key: string,
  maxRequests = 40,
  windowMs = 60_000
): RateLimitCheckResult {
  const now = Date.now();
  // Prune stale buckets every 2 minutes to prevent unbounded memory growth
  if (now - lastPruneAt > 120_000 || rateBuckets.size > 2000) {
    lastPruneAt = now;
    for (const [k, timestamps] of rateBuckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < 120_000);
      if (fresh.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, fresh);
    }
  }

  const list = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= maxRequests) {
    rateBuckets.set(key, list);
    const oldest = list[0] ?? now;
    const resetAtMs = oldest + windowMs;
    return {
      allowed: false,
      limit: maxRequests,
      remaining: 0,
      resetAtMs,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - now) / 1000)),
    };
  }
  list.push(now);
  rateBuckets.set(key, list);
  const oldest = list[0] ?? now;
  return {
    allowed: true,
    limit: maxRequests,
    remaining: Math.max(0, maxRequests - list.length),
    resetAtMs: oldest + windowMs,
    retryAfterSeconds: 0,
  };
}

export function checkRateLimit(key: string, maxRequests = 40, windowMs = 60_000): boolean {
  return checkRateLimitDetailed(key, maxRequests, windowMs).allowed;
}

export const SUPPORTED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
]);

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strips prototype-pollution keys (__proto__, constructor, prototype)
 * from parsed JSON request payloads.
 */
export function sanitizePrototypeKeys<T>(input: T, depth = 0): T {
  if (depth > 12 || input === null || typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizePrototypeKeys(item, depth + 1)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_PROTO_KEYS.has(k)) continue;
    clean[k] = sanitizePrototypeKeys(v, depth + 1);
  }
  return clean as T;
}

/**
 * Privacy-preserving redaction for audit logs and error messages.
 * Strips API keys, bearer tokens, JWTs, passwords, and masks email local parts.
 */
export function redactSensitiveText(message: string): string {
  return message
    .replace(/([?&](?:oobCode|apiKey|idToken|token)=)[^&\s#]+/gi, '$1[redacted]')
    .replace(/https?:\/\/\S+\/auth\/action\?\S+/gi, '[redacted-action-link]')
    .replace(/Bearer\s+[A-Za-z0-9._\-~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted-jwt]')
    .replace(/(AIza|sk-|re_|ghp_|gho_|github_pat_|AKIA|xox[baprs]-)[A-Za-z0-9_-]+/g, '[redacted-secret]')
    .replace(/([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, '$1***@$2')
    .slice(0, 260);
}

export interface FileSignatureCheck {
  ok: boolean;
  note: string;
}

/**
 * Validates binary magic-byte signatures against declared extension and explicitly
 * rejects executable payloads (PE/EXE, ELF, Mach-O, shell scripts) even if renamed.
 */
export function validateFileMagicBytes(buf: Buffer, ext: string): FileSignatureCheck {
  const lowerExt = ext.toLowerCase();
  if (!buf || buf.length === 0) {
    return { ok: false, note: 'Empty file payload rejected' };
  }

  // Always block executable binaries regardless of extension
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) {
    return { ok: false, note: 'Rejected executable binary (PE/MZ header)' };
  }
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
    return { ok: false, note: 'Rejected executable binary (ELF header)' };
  }
  if (
    buf.length >= 4 &&
    ((buf[0] === 0xfe && buf[1] === 0xed && buf[2] === 0xfa && (buf[3] === 0xce || buf[3] === 0xcf)) ||
      (buf[0] === 0xca && buf[1] === 0xfe && buf[2] === 0xba && buf[3] === 0xbe))
  ) {
    return { ok: false, note: 'Rejected executable binary (Mach-O header)' };
  }
  if (buf.length >= 2 && buf[0] === 0x23 && buf[1] === 0x21) {
    return { ok: false, note: 'Rejected executable script (shebang #! header)' };
  }

  if (buf.length < 4) {
    return { ok: true, note: 'Short text payload accepted (non-executable)' };
  }

  const head = buf.subarray(0, 12);
  if (lowerExt === '.pdf') {
    const ok = head.subarray(0, 5).toString('ascii') === '%PDF-';
    return { ok, note: ok ? 'Verified %PDF- header signature' : 'Invalid PDF magic header' };
  }
  if (lowerExt === '.png') {
    const ok = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    return { ok, note: ok ? 'Verified PNG signature' : 'Invalid PNG magic header' };
  }
  if (lowerExt === '.jpg' || lowerExt === '.jpeg') {
    const ok = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    return { ok, note: ok ? 'Verified JPEG signature' : 'Invalid JPEG magic header' };
  }
  if (lowerExt === '.gif') {
    const ascii = head.subarray(0, 6).toString('ascii');
    const ok = ascii === 'GIF87a' || ascii === 'GIF89a';
    return { ok, note: ok ? 'Verified GIF signature' : 'Invalid GIF magic header' };
  }
  if (lowerExt === '.webp') {
    const ok =
      buf.length >= 12 &&
      head.subarray(0, 4).toString('ascii') === 'RIFF' &&
      head.subarray(8, 12).toString('ascii') === 'WEBP';
    return { ok, note: ok ? 'Verified WEBP signature' : 'Invalid WEBP magic header' };
  }
  if (lowerExt === '.docx' || lowerExt === '.xlsx') {
    const ok = head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07);
    if (!ok) {
      return { ok: false, note: 'Invalid OOXML ZIP container signature' };
    }
    // Lightweight zip-bomb heuristic: inspect local file headers and reject extreme uncompressed claims (> 80 MB)
    let totalClaimedBytes = 0;
    let offset = 0;
    let entries = 0;
    while (offset + 30 <= buf.length && entries < 250) {
      const sig = buf.readUInt32LE(offset);
      if (sig !== 0x04034b50) break;
      const compressed = buf.readUInt32LE(offset + 18);
      const uncompressed = buf.readUInt32LE(offset + 22);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      totalClaimedBytes += uncompressed;
      if (totalClaimedBytes > 80 * 1024 * 1024 || (compressed > 0 && uncompressed / compressed > 150)) {
        return { ok: false, note: 'Rejected suspicious archive (decompression bomb guard)' };
      }
      offset += 30 + nameLen + extraLen + compressed;
      entries++;
    }
    return { ok: true, note: 'Verified OOXML ZIP container signature' };
  }
  if (lowerExt === '.doc' || lowerExt === '.xls') {
    const ok =
      head[0] === 0xd0 &&
      head[1] === 0xcf &&
      head[2] === 0x11 &&
      head[3] === 0xe0;
    return { ok, note: ok ? 'Verified OLE compound document signature' : 'Invalid legacy Office file header' };
  }
  if (lowerExt === '.wav') {
    const ok =
      buf.length >= 12 &&
      head.subarray(0, 4).toString('ascii') === 'RIFF' &&
      head.subarray(8, 12).toString('ascii') === 'WAVE';
    return { ok, note: ok ? 'Verified WAV signature' : 'Invalid WAV audio header' };
  }
  if (lowerExt === '.ogg') {
    const ok = head.subarray(0, 4).toString('ascii') === 'OggS';
    return { ok, note: ok ? 'Verified OGG signature' : 'Invalid OGG audio header' };
  }
  if (lowerExt === '.mp3') {
    const isId3 = head.subarray(0, 3).toString('ascii') === 'ID3';
    const isFrameSync = head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
    const ok = isId3 || isFrameSync;
    return { ok, note: ok ? 'Verified MP3 signature' : 'Invalid MP3 audio header' };
  }
  if (lowerExt === '.webm') {
    const ok = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
    return { ok, note: ok ? 'Verified WEBM container signature' : 'Invalid WEBM container header' };
  }
  if (lowerExt === '.mp4' || lowerExt === '.m4a') {
    const ok = buf.length >= 8 && head.subarray(4, 8).toString('ascii') === 'ftyp';
    return { ok, note: ok ? 'Verified MP4/M4A container signature' : 'Invalid MP4/M4A container header' };
  }

  return { ok: true, note: 'Text/structured format accepted (no executable header detected)' };
}
