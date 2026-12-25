import React from 'react';
import { Download } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BRANDING } from '../config/branding';
import { BrandLogo } from './BrandLogo';
import { DeveloperCredit } from './DeveloperCredit';

const DOCS_MARKDOWN = `# ResearchMind AI — Complete Technical, Security & Academic Documentation

## 1. System Architecture
ResearchMind AI is a full-stack TypeScript **AI Research Operating System** built with:
- **Client Workstation (React 19 + Vite + Tailwind v4 + PWA):** Responsive frosted glass shell, 6-theme animated Canvas background engine, \`Cmd+K\` command palette, Recharts analytics, interactive SVG knowledge graphs, deterministic 18-algorithm NLP Lab, Presentation Studio (PPTX export), Study Assistant, AI Debate Arena, Gap Finder, Model Playground, Topic Monitoring, Diagnostics, and IndexedDB offline guest storage.
- **Server Orchestrator (Express + \`tsx server.ts\`):** Keeps \`GEMINI_API_KEY\` strictly server-side, streams real-time SSE events from the 12-agent pipeline, queries 5 public scholarly APIs, validates uploaded file magic bytes, enforces SSRF-safe URL fetching, and powers multimodal extraction and audio transcription/TTS.
- **Cloud Persistence (Firebase Auth + Firestore + Storage):** Optional verified-email user accounts with Google Sign-In, email verification, password reset flows, strict owner-only \`firestore.rules\`, and \`storage.rules\`.

## 2. Firebase Console Setup Guide (Required for Full Auth & Storage)
Firestore rules are deployed automatically for this workspace. Complete these manual steps in the **Firebase Console** (project \`gentle-casing-1m2sj\`):
1. **Enable Email/Password Sign-In:** Go to *Authentication → Sign-in method → Email/Password* and toggle **Enable** (Google Sign-In is already enabled by provisioning).
2. **Authorized Domains:** Under *Authentication → Settings → Authorized domains*, verify your preview and production domains (e.g., \`ais-dev-*.run.app\`, \`ais-pre-*.run.app\`, or custom domain) are listed.
3. **Email Verification & Password Reset Templates:** Under *Authentication → Templates*, customize sender name, subject, and reply-to address for Verification and Password Reset emails.
4. **Firebase Storage Rules (for Avatar Uploads):** Open *Storage → Rules* and paste the contents of \`/storage.rules\` from this repository if you enable Firebase Storage.
5. **Security Rules Review:** Review \`/firestore.rules\` before sharing broadly; it enforces default deny, verified email writes (\`request.auth.token.email_verified == true\`), strict owner isolation, PII separation under \`/users/{uid}/private/{docId}\`, and server-timestamp enforcement.

## 3. 12-Agent Orchestration Pipeline
Runs across **8 dependency stages** with parallel lanes, shared state, bounded exponential retries, and graceful failure recovery:
1. Coordinator Agent  2. Planning Agent  3. Web Research + Academic Research (parallel)
4. NLP Analysis + Data Analysis (parallel)  5. Fact Verification + Critical Thinking + Citation (parallel)
6. Report Writer Agent  7. Reviewer Agent  8. Translation Agent

## 4. AI Research OS Modules
- **AI Debate Arena:** Runs supporting, opposing, and judge agents grounded in real scholarly results.
- **Knowledge Graph & Mind Maps:** Extracts structured entity/relation graphs from research reports with zoomable SVG rendering and JSON export.
- **Research Gap Finder:** Surfaces unexplored questions, methodological limitations, conflicting evidence, and testable hypotheses.
- **Presentation Studio:** Generates editable slide decks with speaker notes and downloads real \`.pptx\` files via \`pptxgenjs\`.
- **Study Assistant:** Builds interactive MCQs, flippable flashcards, viva questions, short/long answers, and study notes.
- **AI Model Playground:** Runs side-by-side Gemini comparisons with genuine latency and token measurements.
- **Research Monitoring:** Tracks research topics and runs real on-demand API checks across arXiv, OpenAlex, Crossref, PubMed, and Semantic Scholar (no fake background cron).
- **System Diagnostics:** Verifies Express health, Firestore reachability, auth status, local storage counts, and server-side magic-byte file headers.

## 5. 6 Dynamic Research Background Themes
1. **Neural Intelligence** (default deep navy, cyan & violet neural nodes)
2. **Scientific Discovery** (molecular helix structures & teal glow)
3. **Data Universe** (digital waves & electric blue streams)
4. **Knowledge Network** (interconnected entity hubs)
5. **Cosmic Research** (subtle galaxies & stars)
6. **Minimal Research** (calm academic geometric light mode)

Includes automatic context-based theme switching per route, mouse parallax, hidden-tab animation pause, reduced-motion compliance, performance mode, adjustable glass blur (16–24px) and opacity (50–92%), validated custom image upload, and one-click reset.

## 6. Hybrid RAG & NLP Laboratory
- **RAG:** Overlapping chunking, query expansion, BM25 + dense cosine similarity (\`gemini-embedding-2\` when configured, lexical fallback offline), Reciprocal Rank Fusion (\`RRF\`), reranking, and strict \`[C1]\` citation grounding.
- **NLP Lab (18 Algorithms):** Deterministic local tokenization, stemming, lemmatization, POS, NER, AFINN + Romanized Telugu sentiment, emotions, TF-IDF, n-grams, topic co-occurrence, similarity, extractive summarization, script detection, intent classification, and **Telugu-English Code-Mixed CMI Analysis**.

## 7. Security Architecture
- Server-only \`GEMINI_API_KEY\` (zero client API key fields).
- Firebase Auth with email verification enforcement on cloud writes and generic anti-enumeration forgot-password responses.
- CSP, \`Permissions-Policy\`, \`X-Content-Type-Options: nosniff\`, \`Referrer-Policy\`, HSTS on HTTPS, restrictive CORS, Origin CSRF checks, SSRF-safe DNS-checked URL fetching, 90 req/min/IP rate limiting, and magic-byte file header validation.
- Safe Markdown rendering via \`react-markdown\` without raw HTML injection.

## 8. Progressive Web App (PWA)
Configured with \`vite-plugin-pwa\`, \`display: "standalone"\`, \`192×192\`, \`512×512\`, maskable PNG icons, \`apple-touch-icon.png\`, Workbox caching (excluding \`/api/*\`), an in-app install button (with iOS Safari guide), and an offline indicator.

## 9. Known Limitations
- Automatic scheduled cron emails are not run server-side; **Topic Monitoring** runs genuine checks on demand when clicked.
- Enabling **Email/Password Sign-In** and **Firebase Storage** requires toggling them in the Firebase Console.
- Legacy binary \`.doc\` files are rejected; use \`.docx\`, \`.pdf\`, or \`.txt\`.
- Semantic Scholar's unauthenticated public quota may return HTTP 429 intermittently.
- Confidence scores measure evidence alignment, never guaranteed factual truth.

## 10. 50 Academic Viva Questions & Concise Answers
1. **What is ResearchMind AI?** A multi-agent AI Research OS combining Gemini orchestration, real scholarly APIs, hybrid RAG, NLP tools, and secure cloud sync.
2. **How many agents run in the core pipeline?** 12 specialized agents across 8 dependency stages.
3. **Why run agents in parallel stages?** Independent lanes (e.g., Web + Academic retrieval) reduce end-to-end latency.
4. **How are agent failures handled?** Bounded retries with exponential backoff and graceful degradation when optional providers fail.
5. **What academic APIs are integrated?** arXiv, OpenAlex, Crossref, PubMed, and Semantic Scholar.
6. **Why use Reciprocal Rank Fusion (RRF)?** It merges rank positions across unbounded BM25 scores and bounded \`[0, 1]\` cosine scores cleanly.
7. **What is the RRF formula?** \`RRF(d) = Σ 1 / (k + rank_i(d))\`, typically with \`k = 60\`.
8. **How is document chunking performed?** Overlapping windows (default 850 chars, 140 overlap) preserve cross-boundary context.
9. **What embedding model is used?** \`gemini-embedding-2\` when configured, with deterministic lexical cosine fallback offline.
10. **What is citation grounding?** Prompting synthesis strictly against numbered retrieved chunks (\`[C1]\`, \`[1]\`) to minimize unsupported claims.
11. **How is Precision@K defined?** Fraction of top-K retrieved documents that are relevant.
12. **How is Recall@K defined?** Fraction of all relevant documents found within the top-K results.
13. **What is MRR?** Mean Reciprocal Rank: average of \`1 / rank\` of the first relevant result.
14. **How does Telugu-English code-mixing detection work?** Tokens are tagged as Unicode Telugu script, Romanized Telugu lexicon, English, or numeric/other.
15. **What is the Code-Mixing Index (CMI)?** \`(1 − max(count_TE, count_EN) / totalLangTokens) × 100\`.
16. **How is intra-sentential switching measured?** Counting consecutive language-tag transitions inside a sentence.
17. **What distinguishes deterministic NLP from LLM NLP?** Deterministic algorithms produce reproducible mathematical results locally without API cost or hallucinations.
18. **How does Porter Stemming differ from Lemmatization?** Stemming strips suffixes heuristically; lemmatization maps words to dictionary base forms.
19. **How is sentiment negation handled?** Negation words invert polarity weights across a short following token window.
20. **What prevents hallucinated citations?** Real URLs/DOIs are fetched from scholarly APIs first; the Citation Agent deduplicates and assigns fixed IDs.
21. **How does the Fact Checker verify claims?** Extracts atomic claims, checks supporting/contradicting retrieved evidence, and reports alignment heuristics.
22. **What is the AI Debate Arena?** Three roles—supporting, opposing, and judge—argue using real academic papers to expose trade-offs.
23. **How does the Gap Finder work?** Analyzes recent scholarly papers to highlight unexplored questions, limitations, and hypotheses.
24. **How are PPTX presentations exported?** Client-side generation using \`pptxgenjs\` directly from editable structured slides.
25. **Why keep \`GEMINI_API_KEY\` server-side?** Exposing secrets in client bundles enables theft and unauthorized billing.
26. **What is SSRF protection?** Validating protocols (\`http/https\`), resolving DNS, and blocking loopback, link-local, and RFC-1918 private IPs.
27. **How is prompt injection mitigated?** Sanitizing override phrases and wrapping scraped content inside \`<untrusted_content>\` delimiters.
28. **Why avoid \`dangerouslySetInnerHTML\`?** It prevents stored/reflected XSS when rendering untrusted LLM or web Markdown.
29. **What is magic-byte file validation?** Checking actual binary header signatures instead of trusting file extensions or browser MIME types.
30. **Why require \`email_verified == true\` in Firestore rules?** Prevents unverified or spoofed accounts from writing cloud data.
31. **Why split PII into \`/users/{uid}/private/{docId}\`?** Isolates email addresses from general user profile documents.
32. **What does default-deny mean in security rules?** Any path not explicitly allowed by a rule is automatically rejected.
33. **How does anti-enumeration work on password reset?** Returning a generic confirmation message regardless of whether the email exists.
34. **Why store the local session token in React memory only?** Reduces exposure to persistent XSS scraping from \`localStorage\`.
35. **What is CSP?** Content-Security-Policy header restricting allowed script, style, font, and connection origins.
36. **Why omit \`X-Frame-Options: DENY\` in preview?** It would block embedding inside the AI Studio preview iframe.
37. **How is Guest Mode isolated?** Uses browser-local IndexedDB storage without reading or writing cloud Firestore records.
38. **What happens during permanent account deletion?** Deletes user cloud documents, avatar media, and Firebase Auth user after reauthentication.
39. **How does the 6-theme Canvas engine stay performant?** Scales node count in performance mode, pauses on hidden tabs, and respects \`prefers-reduced-motion\`.
40. **Why use \`100dvh\` instead of \`100vh\`?** Dynamic viewport height adjusts cleanly for mobile browser address bars and virtual keyboards.
41. **What are CSS safe-area insets?** \`env(safe-area-inset-*)\` prevents UI overlap with notches and home indicators.
42. **What makes an app a PWA?** A valid Web App Manifest, installable icons (192/512/maskable), HTTPS, and a registered service worker.
43. **Why exclude \`/api/*\` from Workbox \`navigateFallback\`?** Ensures API errors or JSON responses are never replaced with \`index.html\`.
44. **What works offline?** App shell, cached fonts, IndexedDB workspace, NLP Lab, and local IR evaluation.
45. **Why does Topic Monitoring state "manual on-demand checks"?** Transparency—no background cron daemon runs when the browser is closed.
46. **What is the Model Playground measuring?** Real wall-clock latency (\`elapsedMs\`) and returned token counts from live Gemini calls.
47. **How are duplicate papers merged?** Comparing normalized DOIs first, then lowercased titles and URLs.
48. **What is the difference between TF-IDF and BM25?** BM25 adds term-frequency saturation and document-length normalization.
49. **How is accessibility contrast maintained on glass cards?** Pairing backdrop blur (16–24px) with bounded surface opacity (50–92%) and theme-aware ink tokens.
50. **What are the main future extensions?** Scheduled Cloud Functions for email digests, collaborative multi-user projects, and pgvector/managed vector indexing.
`;

export const DocsView: React.FC = () => {
  const downloadDocs = () => {
    const blob = new Blob([DOCS_MARKDOWN], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ResearchMind-AI-Documentation.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl mx-auto glass-card rounded-2xl p-6 sm:p-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/50 dark:border-slate-700/40">
        <BrandLogo variant="full" size={40} showTagline />
        <button
          type="button"
          onClick={downloadDocs}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300/70 dark:border-slate-700/70 glass-subtle hover:opacity-90"
        >
          <Download className="w-3.5 h-3.5" /> Download Documentation (.md)
        </button>
      </div>
      <article className="report-prose text-[14.5px] text-slate-800 dark:text-slate-200">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{DOCS_MARKDOWN}</ReactMarkdown>
      </article>
      <section className="pt-5 border-t border-slate-200/60 dark:border-slate-700/50 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">About Developer</h2>
        <div className="glass-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-700 dark:text-slate-300">
          <div className="space-y-1">
            <div><strong>Application Name:</strong> {BRANDING.appName}</div>
            <div><strong>Project Title:</strong> {BRANDING.projectTitle}</div>
            <div><strong>Tagline:</strong> {BRANDING.tagline}</div>
            <div><strong>Developer:</strong> {BRANDING.developerName}</div>
            <div><strong>Project Category:</strong> {BRANDING.projectCategory}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">{BRANDING.copyrightLine()}</div>
          </div>
          <DeveloperCredit size="sm" align="right" />
        </div>
      </section>
    </div>
  );
};
