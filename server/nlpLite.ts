// Lightweight deterministic NLP utilities for server-side agent pipeline

const STOPWORDS = new Set([
  'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on', 'with',
  'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we', 'say', 'her',
  'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their', 'what', 'so', 'up',
  'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time',
  'no', 'just', 'him', 'know', 'take', 'into', 'your', 'some', 'could', 'them', 'see', 'other',
  'than', 'then', 'now', 'only', 'come', 'its', 'over', 'also', 'back', 'after', 'use', 'two',
  'how', 'our', 'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because', 'any', 'these',
  'is', 'are', 'was', 'were', 'been', 'being', 'has', 'had', 'does', 'did', 'may', 'might', 'can',
  'must', 'shall', 'should', 'such', 'more', 'most', 'very', 'between', 'through', 'during',
  'using', 'based', 'paper', 'study', 'results', 'method', 'methods', 'approach', 'however', 'both',
]);

const POS_WORDS = new Set([
  'improve', 'improves', 'improved', 'effective', 'accurate', 'novel', 'robust', 'significant',
  'efficient', 'strong', 'better', 'best', 'outperform', 'outperforms', 'breakthrough', 'scalable',
  'reliable', 'beneficial', 'promising', 'success', 'successful', 'enhance', 'enhanced', 'gain',
]);
const NEG_WORDS = new Set([
  'fail', 'fails', 'failed', 'limitation', 'limitations', 'error', 'errors', 'bias', 'biased',
  'risk', 'risks', 'poor', 'worse', 'worst', 'weak', 'vulnerable', 'expensive', 'slow', 'drop',
  'degrade', 'degrades', 'hallucination', 'hallucinations', 'uncertain', 'flaw', 'issue', 'problem',
]);

export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length >= 2);
}

export function extractTfIdfKeywords(documents: string[], topK = 14): Array<{ term: string; score: number }> {
  if (documents.length === 0) return [];
  const docTokens = documents.map((d) => tokenizeText(d).filter((t) => !STOPWORDS.has(t) && !/^\d+$/.test(t)));
  const df = new Map<string, number>();
  const tfTotal = new Map<string, number>();

  for (const tokens of docTokens) {
    const unique = new Set(tokens);
    for (const term of unique) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
    for (const term of tokens) {
      tfTotal.set(term, (tfTotal.get(term) ?? 0) + 1);
    }
  }

  const N = Math.max(docTokens.length, 1);
  const scored: Array<{ term: string; score: number }> = [];
  for (const [term, tf] of tfTotal.entries()) {
    const idf = Math.log((N + 1) / ((df.get(term) ?? 0) + 1)) + 1;
    const score = Number(((tf / Math.max(N, 1)) * idf).toFixed(3));
    scored.push({ term, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

export function detectSentimentBasic(text: string): { label: string; score: number } {
  const tokens = tokenizeText(text);
  let pos = 0;
  let neg = 0;
  for (const t of tokens) {
    if (POS_WORDS.has(t)) pos++;
    if (NEG_WORDS.has(t)) neg++;
  }
  const total = pos + neg;
  if (total === 0) return { label: 'neutral', score: 0 };
  const score = Number(((pos - neg) / total).toFixed(3));
  return {
    label: score > 0.15 ? 'positive' : score < -0.15 ? 'negative' : 'balanced',
    score,
  };
}

export function extractBasicEntities(text: string): Array<{ text: string; type: string }> {
  const entities = new Map<string, string>();
  const matches = text.match(/\b([A-Z][a-zA-Z0-9-]{2,}(?:\s+[A-Z][a-zA-Z0-9-]{2,}){0,2})\b/g) ?? [];
  const skip = new Set(['The', 'This', 'That', 'These', 'Those', 'However', 'Results', 'Methods', 'Introduction', 'Abstract', 'Conclusion', 'Table', 'Figure']);

  for (const m of matches) {
    if (skip.has(m)) continue;
    if (/^(University|Institute|Center|College|Laboratory|Department|Google|Microsoft|OpenAI|Meta|WHO|NIH|IEEE|ACM)\b/.test(m)) {
      entities.set(m, 'ORG');
    } else if (/^[A-Z0-9-]{2,8}$/.test(m)) {
      entities.set(m, 'ACRONYM');
    } else if (m.includes(' ')) {
      entities.set(m, 'CONCEPT');
    }
    if (entities.size >= 24) break;
  }

  return Array.from(entities.entries()).map(([entityText, type]) => ({ text: entityText, type }));
}

export function detectLanguageBasic(text: string): string {
  if (/[\u0C00-\u0C7F]/.test(text)) {
    return /[a-zA-Z]{3,}/.test(text) ? 'Telugu-English (Code-Mixed)' : 'Telugu';
  }
  if (/[\u0900-\u097F]/.test(text)) return 'Hindi / Devanagari';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'Tamil';
  if (/[\u0600-\u06FF]/.test(text)) return 'Arabic';
  if (/[\u4E00-\u9FFF]/.test(text)) return 'Chinese';
  return 'English';
}
