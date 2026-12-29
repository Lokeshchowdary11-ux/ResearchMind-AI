// Keep both client credential attachment and server authorization on the same path list.
const protectedPaths = new Set([
  '/api/research/stream', '/api/academic/search', '/api/academic/literature-review',
  '/api/fetch-url', '/api/analyze-file', '/api/nlp/analyze', '/api/rag/embed',
  '/api/rag/answer', '/api/data/ask', '/api/fact-check', '/api/translate',
  '/api/voice/transcribe', '/api/voice/tts', '/api/debate/run', '/api/graph/extract',
  '/api/slides/generate', '/api/study/generate', '/api/playground/compare',
  '/api/gaps/analyze', '/api/citations/doi', '/api/journals/search',
  '/api/datasets/search', '/api/research-tool', '/api/security/validate-file',
  '/api/security/self-test',
]);

export function isProtectedResearchApiPath(pathname: string): boolean {
  return protectedPaths.has(pathname.split('?')[0].replace(/\/+$/, '').toLowerCase());
}

export function researchAuthorizationStatus(session: { provider?: string; isGuest?: boolean; emailVerified?: boolean } | null | undefined): 200 | 401 | 403 {
  if (!session) return 401;
  return session.provider === 'firebase' && session.isGuest === false && session.emailVerified === true ? 200 : 403;
}

