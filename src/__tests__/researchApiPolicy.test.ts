import { describe, expect, it } from 'vitest';
import { isProtectedResearchApiPath, researchAuthorizationStatus } from '../lib/researchApiPolicy';

describe('research API authorization policy', () => {
  it('requires a verified non-guest Firebase user', () => {
    expect(researchAuthorizationStatus(null)).toBe(401);
    expect(researchAuthorizationStatus({ provider: 'local', isGuest: false, emailVerified: true })).toBe(403);
    expect(researchAuthorizationStatus({ provider: 'firebase', isGuest: true, emailVerified: true })).toBe(403);
    expect(researchAuthorizationStatus({ provider: 'firebase', isGuest: false, emailVerified: false })).toBe(403);
    expect(researchAuthorizationStatus({ provider: 'firebase', isGuest: false, emailVerified: true })).toBe(200);
  });

  it('covers research tools, including streamed and case-insensitive routes', () => {
    for (const route of ['/api/research/stream', '/api/academic/search', '/api/academic/literature-review', '/api/rag/answer', '/api/voice/tts', '/api/research-tool', '/API/ACADEMIC/SEARCH/']) {
      expect(isProtectedResearchApiPath(route)).toBe(true);
    }
  });

  it('keeps startup and email verification routes available', () => {
    for (const route of ['/api/health', '/api/settings/status', '/api/auth/login', '/api/email/send-verification', '/api/email/send-password-reset']) {
      expect(isProtectedResearchApiPath(route)).toBe(false);
    }
  });
});

