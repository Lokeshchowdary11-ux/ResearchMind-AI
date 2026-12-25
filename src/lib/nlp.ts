// Genuine deterministic client-side NLP algorithms (no fake outputs)

export const ENGLISH_STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'while', 'with', 'about', 'against', 'between',
  'into', 'through', 'during', 'before', 'after', 'above', 'below', 'to', 'from', 'up', 'down',
  'in', 'out', 'on', 'off', 'over', 'under', 'again', 'further', 'then', 'once', 'here', 'there',
  'when', 'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other',
  'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 's',
  't', 'can', 'will', 'just', 'don', 'should', 'now', 'is', 'am', 'are', 'was', 'were', 'be',
  'been', 'being', 'have', 'has', 'had', 'having', 'do', 'does', 'did', 'doing', 'of', 'at', 'by',
  'for', 'this', 'that', 'these', 'those', 'it', 'its', 'he', 'him', 'his', 'she', 'her', 'we',
  'our', 'they', 'them', 'their', 'what', 'which', 'who', 'whom', 'as', 'may', 'might', 'must',
  'would', 'could', 'shall', 'also', 'however', 'thus', 'therefore', 'i', 'me', 'my', 'you', 'your',
]);

// Romanized Telugu lexicon for code-mixed detection
const TELUGU_ROMANIZED_LEXICON = new Set([
  'nenu', 'nuvvu', 'meeru', 'memu', 'vallu', 'vadu', 'ame', 'idi', 'adi', 'ekkada', 'eppudu',
  'ela', 'enduku', 'enti', 'emiti', 'chala', 'bagundi', 'baga', 'kadu', 'ledu', 'undi', 'unnadi',
  'unnaru', 'chesanu', 'chestunna', 'cheppandi', 'cheppu', 'chudandi', 'vachindi', 'vellali',
  'kavali', 'vaddu', 'manchi', 'chedu', 'pedda', 'chinna', 'kotha', 'pata', 'roju', 'ippudu',
  'repu', 'ninna', 'ikkada', 'akkada', 'kuda', 'kani', 'mariyu', 'gurinchi', 'kosam', 'nundi',
  'varaku', 'lo', 'ki', 'ku', 'tho', 'pai', 'avunu', 'ledhu', 'ayindi', 'chestamu', 'cheyali',
  'telugu', 'bhale', 'superb', 'namaskaram', 'dhanyavadalu', 'sari', 'pakka', 'nijam', 'abaddham',
  'ardham', 'ardhamainda', 'telusu', 'teliyadu', 'istam', 'bhayam', 'kopam', 'santosham',
]);

const POSITIVE_LEXICON: Record<string, number> = {
  good: 2, great: 3, excellent: 4, amazing: 4, effective: 3, accurate: 3, robust: 2, novel: 2,
  strong: 2, better: 2, best: 3, improve: 2, improves: 2, improved: 2, improvement: 2, benefit: 2,
  beneficial: 3, reliable: 3, scalable: 2, efficient: 3, breakthrough: 4, success: 3, successful: 3,
  positive: 2, promising: 2, outperform: 3, outperforms: 3, gain: 2, fast: 2, clear: 2, helpful: 2,
  happy: 3, love: 4, bagundi: 3, manchi: 2, santosham: 3, bhale: 3, awesome: 4, optimal: 3,
};

const NEGATIVE_LEXICON: Record<string, number> = {
  bad: -2, worse: -3, worst: -4, poor: -2, fail: -3, fails: -3, failed: -3, failure: -3, error: -2,
  errors: -2, bug: -2, issue: -1, problem: -2, flaw: -2, risk: -2, risks: -2, risky: -2, bias: -2,
  biased: -2, limitation: -2, limitations: -2, weak: -2, slow: -2, expensive: -2, vulnerable: -3,
  hallucination: -3, hallucinations: -3, drop: -1, degrade: -2, degrades: -2, uncertain: -1,
  difficult: -1, impossible: -3, negative: -2, harmful: -3, chedu: -2, kopam: -3, bhayam: -2,
  kadu: -1, ledu: -1,
};

const EMOTION_LEXICONS: Record<string, string[]> = {
  joy: ['happy', 'joy', 'excited', 'great', 'amazing', 'love', 'success', 'breakthrough', 'santosham', 'bagundi', 'bhale'],
  trust: ['reliable', 'verified', 'accurate', 'proven', 'evidence', 'robust', 'trusted', 'validated', 'pakka', 'nijam'],
  anticipation: ['future', 'expect', 'will', 'plan', 'upcoming', 'potential', 'promising', 'hypothesis', 'repu'],
  surprise: ['unexpected', 'surprising', 'novel', 'sudden', 'remarkable', 'astonishing', 'shocking'],
  fear: ['risk', 'threat', 'vulnerable', 'danger', 'concern', 'worry', 'uncertain', 'bhayam', 'security'],
  sadness: ['fail', 'loss', 'decline', 'drop', 'poor', 'miss', 'disappoint', 'regret', 'unfortunate'],
  anger: ['flaw', 'bias', 'corrupt', 'broken', 'wrong', 'angry', 'unfair', 'violate', 'kopam'],
};

const LEMMA_MAP: Record<string, string> = {
  ran: 'run', running: 'run', runs: 'run', better: 'good', best: 'good', worse: 'bad', worst: 'bad',
  studies: 'study', studied: 'study', studying: 'study', models: 'model', modeling: 'model',
  results: 'result', analysis: 'analysis', analyses: 'analysis', analyzed: 'analyze', analyzing: 'analyze',
  retrieval: 'retrieve', retrieved: 'retrieve', retrieving: 'retrieve', findings: 'find', found: 'find',
  was: 'be', were: 'be', is: 'be', are: 'be', am: 'be', been: 'be', being: 'be',
  had: 'have', has: 'have', having: 'have', did: 'do', does: 'do', doing: 'do',
  went: 'go', gone: 'go', goes: 'go', going: 'go', children: 'child', men: 'man', women: 'woman',
  papers: 'paper', datasets: 'dataset', algorithms: 'algorithm', citations: 'citation',
};

export function tokenize(text: string): string[] {
  return text
    .match(/[\u0C00-\u0C7F]+|[\u0900-\u097F]+|[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) ?? [];
}

export function segmentSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?।])\s+(?=[A-Z\u0C00-\u0C7F\u0900-\u097F0-9"'])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function removeStopwords(tokens: string[]): { kept: string[]; removed: string[] } {
  const kept: string[] = [];
  const removed: string[] = [];
  for (const t of tokens) {
    if (ENGLISH_STOPWORDS.has(t.toLowerCase())) removed.push(t);
    else kept.push(t);
  }
  return { kept, removed };
}

// Compact Porter-style stemmer
export function porterStem(word: string): string {
  let w = word.toLowerCase();
  if (w.length <= 3 || /[\u0C00-\u0C7F]/.test(w)) return w;
  if (w.endsWith('sses')) w = w.slice(0, -2);
  else if (w.endsWith('ies')) w = w.slice(0, -2);
  else if (!w.endsWith('ss') && w.endsWith('s')) w = w.slice(0, -1);

  if (w.endsWith('ational')) w = w.slice(0, -7) + 'ate';
  else if (w.endsWith('tional')) w = w.slice(0, -2);
  else if (w.endsWith('ization')) w = w.slice(0, -7) + 'ize';
  else if (w.endsWith('ation')) w = w.slice(0, -5) + 'ate';
  else if (w.endsWith('ement')) w = w.slice(0, -5);
  else if (w.endsWith('ment') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ness') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('able') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ible') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith('ed') && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith('ly') && w.length > 4) w = w.slice(0, -2);

  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

export function lemmatize(word: string): string {
  const lower = word.toLowerCase();
  if (LEMMA_MAP[lower]) return LEMMA_MAP[lower];
  if (/[\u0C00-\u0C7F]/.test(lower)) return lower;
  if (lower.length > 4 && lower.endsWith('ies')) return lower.slice(0, -3) + 'y';
  if (lower.length > 4 && lower.endsWith('ing')) return lower.slice(0, -3);
  if (lower.length > 4 && lower.endsWith('ed')) return lower.slice(0, -2);
  if (lower.length > 3 && lower.endsWith('s') && !lower.endsWith('ss')) return lower.slice(0, -1);
  return lower;
}

export function heuristicPosTag(tokens: string[]): Array<{ token: string; tag: string; description: string }> {
  const dets = new Set(['a', 'an', 'the', 'this', 'that', 'these', 'those', 'some', 'any', 'every', 'each']);
  const preps = new Set(['in', 'on', 'at', 'of', 'for', 'with', 'by', 'from', 'to', 'into', 'over', 'under', 'between', 'through']);
  const conjs = new Set(['and', 'or', 'but', 'nor', 'yet', 'so', 'because', 'although', 'while', 'if']);
  const prons = new Set(['i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them', 'my', 'our', 'their']);
  const aux = new Set(['is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'can', 'could', 'will', 'would', 'should', 'may', 'might', 'must']);

  return tokens.map((token, idx) => {
    const l = token.toLowerCase();
    if (/^\d+(\.\d+)?$/.test(token)) return { token, tag: 'CD', description: 'Cardinal number' };
    if (dets.has(l)) return { token, tag: 'DT', description: 'Determiner' };
    if (preps.has(l)) return { token, tag: 'IN', description: 'Preposition' };
    if (conjs.has(l)) return { token, tag: 'CC', description: 'Conjunction' };
    if (prons.has(l)) return { token, tag: 'PRP', description: 'Pronoun' };
    if (aux.has(l)) return { token, tag: 'VB/MD', description: 'Auxiliary / Modal' };
    if (l.endsWith('ly')) return { token, tag: 'RB', description: 'Adverb' };
    if (l.endsWith('ing')) return { token, tag: 'VBG', description: 'Gerund / Present participle' };
    if (l.endsWith('ed')) return { token, tag: 'VBD/VBN', description: 'Past tense / Participle' };
    if (/(tion|ment|ness|ity|ship|ance|ence)$/.test(l)) return { token, tag: 'NN', description: 'Noun (derived suffix)' };
    if (/(ous|ful|able|ible|al|ive|ic|ary)$/.test(l)) return { token, tag: 'JJ', description: 'Adjective' };
    if (idx > 0 && /^[A-Z]/.test(token)) return { token, tag: 'NNP', description: 'Proper noun (heuristic)' };
    if (l.endsWith('s') && l.length > 3) return { token, tag: 'NNS', description: 'Plural noun' };
    return { token, tag: 'NN', description: 'Noun / Content word' };
  });
}

export function extractNerHeuristic(text: string): Array<{ text: string; type: string; count: number }> {
  const counts = new Map<string, { type: string; count: number }>();
  const add = (val: string, type: string) => {
    const k = val.trim();
    if (k.length < 2) return;
    const prev = counts.get(k);
    counts.set(k, { type, count: (prev?.count ?? 0) + 1 });
  };

  // Years & Dates
  for (const m of text.matchAll(/\b(19|20)\d{2}\b/g)) add(m[0], 'DATE');
  // Percentages & numeric metrics
  for (const m of text.matchAll(/\b\d+(?:\.\d+)?%\b/g)) add(m[0], 'METRIC');
  // DOIs
  for (const m of text.matchAll(/10\.\d{4,9}\/[^\s,;)]+/g)) add(m[0], 'DOI');
  // Acronyms
  for (const m of text.matchAll(/\b[A-Z]{2,6}\b/g)) {
    if (!['THE', 'AND', 'FOR', 'NOT', 'BUT', 'ALL'].includes(m[0])) add(m[0], 'ACRONYM');
  }
  // Multi-word capitalized entities
  for (const m of text.matchAll(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\b/g)) {
    const phrase = m[1];
    const type = /(University|Institute|Laboratory|College|Center|Foundation|Association|Google|OpenAI|Microsoft|Meta|Elsevier|Springer)/.test(phrase)
      ? 'ORG'
      : 'ENTITY/PERSON';
    add(phrase, type);
  }
  // URLs
  for (const m of text.matchAll(/https?:\/\/[^\s)]+/g)) add(m[0], 'URL');

  return Array.from(counts.entries())
    .map(([entText, info]) => ({ text: entText, ...info }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 30);
}

export function analyzeSentimentLexicon(text: string): {
  label: 'positive' | 'negative' | 'neutral';
  score: number;
  comparative: number;
  positiveHits: string[];
  negativeHits: string[];
} {
  const tokens = tokenize(text).map((t) => t.toLowerCase());
  let score = 0;
  const positiveHits: string[] = [];
  const negativeHits: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const negated = i > 0 && ['not', 'never', 'no', 'hardly', "don't", 'without'].includes(tokens[i - 1]);
    const mult = negated ? -0.75 : 1;
    if (POSITIVE_LEXICON[t]) {
      score += POSITIVE_LEXICON[t] * mult;
      (mult > 0 ? positiveHits : negativeHits).push(negated ? `not ${t}` : t);
    } else if (NEGATIVE_LEXICON[t]) {
      score += NEGATIVE_LEXICON[t] * mult;
      (mult > 0 ? negativeHits : positiveHits).push(negated ? `not ${t}` : t);
    }
  }

  const comparative = tokens.length ? Number((score / tokens.length).toFixed(4)) : 0;
  return {
    label: score > 0.5 ? 'positive' : score < -0.5 ? 'negative' : 'neutral',
    score: Number(score.toFixed(2)),
    comparative,
    positiveHits: Array.from(new Set(positiveHits)),
    negativeHits: Array.from(new Set(negativeHits)),
  };
}

export function classifyEmotionsLexicon(text: string): Array<{ emotion: string; hits: number; ratio: number }> {
  const tokens = tokenize(text).map((t) => t.toLowerCase());
  const raw = Object.entries(EMOTION_LEXICONS).map(([emotion, list]) => {
    const set = new Set(list);
    const hits = tokens.filter((t) => set.has(t)).length;
    return { emotion, hits };
  });
  const total = Math.max(raw.reduce((a, b) => a + b.hits, 0), 1);
  return raw
    .map((r) => ({ ...r, ratio: Number((r.hits / total).toFixed(3)) }))
    .sort((a, b) => b.hits - a.hits);
}

export function computeTfIdf(text: string): Array<{ term: string; tf: number; idf: number; tfidf: number }> {
  const sents = segmentSentences(text);
  const docs = sents.length > 1 ? sents : [text];
  const docTokens = docs.map((d) => removeStopwords(tokenize(d).map((t) => t.toLowerCase())).kept.filter((t) => t.length > 2));
  const totalCounts = new Map<string, number>();
  const df = new Map<string, number>();

  for (const toks of docTokens) {
    const seen = new Set<string>();
    for (const t of toks) {
      totalCounts.set(t, (totalCounts.get(t) ?? 0) + 1);
      seen.add(t);
    }
    for (const t of seen) df.set(t, (df.get(t) ?? 0) + 1);
  }

  const N = Math.max(docTokens.length, 1);
  const maxTf = Math.max(...Array.from(totalCounts.values()), 1);

  return Array.from(totalCounts.entries())
    .map(([term, count]) => {
      const tf = Number((count / maxTf).toFixed(3));
      const idf = Number((Math.log((N + 1) / ((df.get(term) ?? 0) + 1)) + 1).toFixed(3));
      return { term, tf, idf, tfidf: Number((tf * idf).toFixed(3)) };
    })
    .sort((a, b) => b.tfidf - a.tfidf)
    .slice(0, 25);
}

export function extractNgrams(text: string, n = 2, topK = 15): Array<{ ngram: string; count: number }> {
  const tokens = tokenize(text).map((t) => t.toLowerCase());
  const counts = new Map<string, number>();
  for (let i = 0; i <= tokens.length - n; i++) {
    const slice = tokens.slice(i, i + n);
    if (slice.every((t) => ENGLISH_STOPWORDS.has(t))) continue;
    const ng = slice.join(' ');
    counts.set(ng, (counts.get(ng) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([ngram, count]) => ({ ngram, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, topK);
}

export function topicModelCooccurrence(text: string, numTopics = 4): Array<{ topic: string; weight: number; terms: string[] }> {
  const sents = segmentSentences(text);
  const keywords = computeTfIdf(text).slice(0, 20).map((k) => k.term);
  if (keywords.length === 0) return [];

  const buckets: string[][] = Array.from({ length: Math.min(numTopics, keywords.length) }, () => []);
  const seeds = keywords.slice(0, numTopics);
  seeds.forEach((seed, i) => buckets[i].push(seed));

  // Assign remaining keywords by sentence co-occurrence affinity
  for (const kw of keywords.slice(numTopics)) {
    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < seeds.length; i++) {
      let co = 0;
      for (const s of sents) {
        const lower = s.toLowerCase();
        if (lower.includes(kw) && lower.includes(seeds[i])) co++;
      }
      if (co > bestScore) {
        bestScore = co;
        bestIdx = i;
      }
    }
    buckets[bestIdx].push(kw);
  }

  const totalTerms = Math.max(buckets.reduce((a, b) => a + b.length, 0), 1);
  return buckets
    .filter((b) => b.length > 0)
    .map((terms, i) => ({
      topic: `Topic ${i + 1}: ${terms.slice(0, 2).join(' & ')}`,
      weight: Number((terms.length / totalTerms).toFixed(3)),
      terms: terms.slice(0, 6),
    }));
}

export function cosineSimilarityStrings(a: string, b: string): {
  similarity: number;
  sharedTerms: string[];
  jaccard: number;
} {
  const toksA = removeStopwords(tokenize(a).map((t) => lemmatize(t))).kept;
  const toksB = removeStopwords(tokenize(b).map((t) => lemmatize(t))).kept;
  const vecA = new Map<string, number>();
  const vecB = new Map<string, number>();
  toksA.forEach((t) => vecA.set(t, (vecA.get(t) ?? 0) + 1));
  toksB.forEach((t) => vecB.set(t, (vecB.get(t) ?? 0) + 1));

  const vocab = new Set([...vecA.keys(), ...vecB.keys()]);
  let dot = 0;
  let magA = 0;
  let magB = 0;
  const sharedTerms: string[] = [];

  for (const term of vocab) {
    const va = vecA.get(term) ?? 0;
    const vb = vecB.get(term) ?? 0;
    dot += va * vb;
    magA += va * va;
    magB += vb * vb;
    if (va > 0 && vb > 0) sharedTerms.push(term);
  }

  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  const union = vocab.size || 1;
  return {
    similarity: denom > 0 ? Number((dot / denom).toFixed(4)) : 0,
    sharedTerms: sharedTerms.slice(0, 20),
    jaccard: Number((sharedTerms.length / union).toFixed(4)),
  };
}

export function cosineSimilarityVectors(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export function extractiveSummarize(text: string, maxSentences = 3): {
  summary: string;
  rankedSentences: Array<{ sentence: string; score: number }>;
  compressionRatio: number;
} {
  const sents = segmentSentences(text);
  if (sents.length <= maxSentences) {
    return {
      summary: text.trim(),
      rankedSentences: sents.map((sentence) => ({ sentence, score: 1 })),
      compressionRatio: 1,
    };
  }

  const tf = computeTfIdf(text);
  const weightMap = new Map(tf.map((k) => [k.term, k.tfidf]));

  const scored = sents.map((sentence, idx) => {
    const toks = removeStopwords(tokenize(sentence).map((t) => t.toLowerCase())).kept;
    const score = toks.reduce((sum, t) => sum + (weightMap.get(t) ?? 0), 0) / Math.max(Math.sqrt(toks.length), 1);
    // Slight lead bonus for first sentence
    return { sentence, score: Number((score * (idx === 0 ? 1.15 : 1)).toFixed(3)), idx };
  });

  const top = [...scored].sort((a, b) => b.score - a.score).slice(0, maxSentences).sort((a, b) => a.idx - b.idx);
  const summary = top.map((s) => s.sentence).join(' ');
  return {
    summary,
    rankedSentences: scored.map(({ sentence, score }) => ({ sentence, score })).sort((a, b) => b.score - a.score),
    compressionRatio: Number((summary.length / Math.max(text.length, 1)).toFixed(3)),
  };
}

export function detectLanguage(text: string): {
  language: string;
  scriptCounts: { telugu: number; devanagari: number; latin: number; other: number };
  isCodeMixed: boolean;
  confidenceNote: string;
} {
  const telugu = (text.match(/[\u0C00-\u0C7F]/g) ?? []).length;
  const devanagari = (text.match(/[\u0900-\u097F]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const tokens = tokenize(text).map((t) => t.toLowerCase());
  const romanTeluguHits = tokens.filter((t) => TELUGU_ROMANIZED_LEXICON.has(t)).length;

  let language = 'English';
  let isCodeMixed = false;
  if (telugu > 0 && latin > 3) {
    language = 'Telugu-English (Code-Mixed)';
    isCodeMixed = true;
  } else if (telugu > 0) {
    language = 'Telugu';
  } else if (romanTeluguHits >= 2) {
    language = 'Telugu-English Romanized (Tenglish)';
    isCodeMixed = true;
  } else if (devanagari > 0 && latin > 3) {
    language = 'Hindi-English (Code-Mixed)';
    isCodeMixed = true;
  } else if (devanagari > 0) {
    language = 'Hindi / Devanagari';
  } else if (latin === 0 && text.trim().length > 0) {
    language = 'Other / Non-Latin Script';
  }

  return {
    language,
    scriptCounts: { telugu, devanagari, latin, other: Math.max(0, text.replace(/\s/g, '').length - telugu - devanagari - latin) },
    isCodeMixed,
    confidenceNote: 'Deterministic Unicode script & Romanized Telugu lexicon heuristic.',
  };
}

export function classifyIntentHeuristic(text: string): {
  intent: string;
  signals: string[];
  scores: Array<{ intent: string; score: number }>;
} {
  const l = text.toLowerCase();
  const scores: Record<string, number> = {
    question_exploratory: 0,
    comparative: 0,
    argumentative: 0,
    instructional: 0,
    factual_reporting: 0,
    request_action: 0,
  };
  const signals: string[] = [];

  if (/\?|\b(what|why|how|when|where|which|explain|define)\b/.test(l)) { scores.question_exploratory += 3; signals.push('Interrogative marker'); }
  if (/\b(compare|versus|vs\.?|difference|outperform|better than|worse than|contrast)\b/.test(l)) { scores.comparative += 3; signals.push('Comparative cue'); }
  if (/\b(should|must|argue|believe|claim|evidence suggests|however|critique|bias)\b/.test(l)) { scores.argumentative += 2; signals.push('Evaluative/argumentative cue'); }
  if (/\b(step|install|configure|run|build|create|follow|tutorial|guide)\b/.test(l)) { scores.instructional += 2; signals.push('Procedural cue'); }
  if (/\b(\d+%|\b(19|20)\d{2}\b|study found|results show|reported|data|dataset)\b/.test(l)) { scores.factual_reporting += 2; signals.push('Empirical reporting marker'); }
  if (/\b(please|generate|summarize|analyze|translate|export|search|find)\b/.test(l)) { scores.request_action += 3; signals.push('Imperative request verb'); }

  const ranked = Object.entries(scores)
    .map(([intent, score]) => ({ intent, score }))
    .sort((a, b) => b.score - a.score);

  return {
    intent: ranked[0].score > 0 ? ranked[0].intent : 'informational',
    signals,
    scores: ranked,
  };
}

export function analyzeTeluguEnglishCodeMix(text: string): {
  matrixLanguage: string;
  codeMixIndex: number;
  switchPoints: number;
  counts: { teluguScript: number; teluguRoman: number; english: number; other: number };
  tokens: Array<{ token: string; tag: 'TE-SCRIPT' | 'TE-ROMAN' | 'EN' | 'NUM/OTHER' }>;
  sentiment: ReturnType<typeof analyzeSentimentLexicon>;
} {
  const toks = tokenize(text);
  let teluguScript = 0;
  let teluguRoman = 0;
  let english = 0;
  let other = 0;
  let switchPoints = 0;
  let prevLang: string | null = null;

  const tagged = toks.map((token) => {
    let tag: 'TE-SCRIPT' | 'TE-ROMAN' | 'EN' | 'NUM/OTHER' = 'NUM/OTHER';
    if (/[\u0C00-\u0C7F]/.test(token)) {
      tag = 'TE-SCRIPT';
      teluguScript++;
    } else if (TELUGU_ROMANIZED_LEXICON.has(token.toLowerCase())) {
      tag = 'TE-ROMAN';
      teluguRoman++;
    } else if (/^[A-Za-z][A-Za-z'-]*$/.test(token)) {
      tag = 'EN';
      english++;
    } else {
      other++;
    }

    const coarse = tag.startsWith('TE') ? 'TE' : tag === 'EN' ? 'EN' : null;
    if (coarse && prevLang && coarse !== prevLang) switchPoints++;
    if (coarse) prevLang = coarse;

    return { token, tag };
  });

  const teTotal = teluguScript + teluguRoman;
  const totalLang = Math.max(teTotal + english, 1);
  // Code-Mixing Index (Gambäck & Das, 2014): 1 - max(count_i)/total
  const maxShare = Math.max(teTotal, english) / totalLang;
  const codeMixIndex = Number(((1 - maxShare) * 100).toFixed(1));
  const matrixLanguage =
    teTotal === 0 && english === 0
      ? 'Undetermined'
      : teTotal > english
        ? 'Telugu'
        : english > teTotal
          ? 'English'
          : 'Balanced Telugu-English';

  return {
    matrixLanguage,
    codeMixIndex,
    switchPoints,
    counts: { teluguScript, teluguRoman, english, other },
    tokens: tagged,
    sentiment: analyzeSentimentLexicon(text),
  };
}
