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
