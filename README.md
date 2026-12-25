# ResearchMind AI

**Multi-Agent Intelligent Research Operating System** built with React 19, TypeScript, Express, Tailwind CSS v4, Firebase (Auth, Firestore, Storage), Google Gemini API, Hybrid RAG, 18-algorithm NLP Lab, and Progressive Web App (PWA) support.

## Key Capabilities

- **12-Agent Research Pipeline (SSE):** Coordinator, Planning, Web Research, Academic Research, NLP Analysis, Data Analysis, Fact Verification, Critical Thinking, Citation, Report Writer, Reviewer, and Translation agents running across 8 dependency stages with bounded retries.
- **Real Scholarly Retrieval:** Live searches across **arXiv**, **OpenAlex**, **Crossref**, **PubMed**, and **Semantic Scholar**.
- **AI Research OS Modules:** AI Debate Arena, Knowledge Graph & Mind Maps, Research Gap Finder, Presentation Studio (`.pptx` export via `pptxgenjs`), Study Assistant (MCQs, flashcards, viva, notes), AI Model Playground (side-by-side latency/token metrics), Research Monitoring (on-demand API checks), and System Diagnostics (live health, Firestore check, magic-byte file validator).
- **Hybrid RAG & 18-Algorithm NLP Lab:** BM25 + dense cosine similarity (`gemini-embedding-2`) fused with Reciprocal Rank Fusion (RRF), plus Telugu-English code-mixed CMI analysis.
- **Authentication & Cloud Sync:** Firebase Email/Password, Google Sign-In, Email Verification (60s cooldown), Forgot/Reset Password, Account Settings (avatar upload, reauthenticated password/email changes, JSON export, permanent deletion), plus isolated local Guest Mode via IndexedDB.
- **6 Dynamic Research Themes & Glassmorphism:** Neural Intelligence, Scientific Discovery, Data Universe, Knowledge Network, Cosmic Research, and Minimal Research with auto context switching, adjustable blur (16–24px) & opacity (50–92%), mouse parallax, reduced-motion support, and performance mode.
- **12 Research Environments (6 Realistic Three.js 3D Labs + 6 2D Canvas):** Realistic AI Research Lab (default on GPU devices), Molecular Laboratory (DNA double-helix), AI Supercomputer Center, Holographic Workspace, Academic Research Library, and Space Research Station — plus Neural Intelligence, Scientific Discovery, Data Universe, Knowledge Network, Cosmic Research, and Minimal Research. Includes auto context switching, graphics quality presets (`auto`/`low`/`medium`/`high`/`ultra`), reflection/lighting controls, battery saver, software-WebGL detection with `afterDraw` pacing, and reduced-motion fallbacks.
- **Scientific Laboratory & Academic Productivity Suite:** Validated Statistical Analysis (`simple-statistics` + regularized Beta/Gamma p-values), Hypothesis Testing, Safe Equation Workspace (`mathjs` + KaTeX `trust: false`, zero `eval()`), Experiment Designer, Live Dataset Discovery (Hugging Face, Zenodo, World Bank), Trend Intelligence, Bias Detector, Research Supervisor, PRISMA-inspired Systematic Literature Review, Methodology Builder, Paper Studio (MD/PDF/DOCX), AI Peer Reviewer, Citation Manager (real Crossref DOI lookup, 6 styles, BibTeX/RIS), Originality Checker, OpenAlex Journal Finder, A0/A1/A2 Poster Generator (QR code + PDF), Viva Simulator, Research Calendar, and Ethics & AI-Use Disclosure Center.
- **PWA Support:** Standalone manifest, 192/512/maskable icons, `apple-touch-icon.png`, Workbox caching, install button (with iOS Safari instructions), and offline banner.

## Local Development

```bash
npm install
npm run dev      # Express + Vite middleware on port 3000
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Production bundle
```

### Environment Variables
See `.env.example`:
- `GEMINI_API_KEY`: Required server-side secret for Gemini Interactions & Embeddings API calls (never exposed to the client).
- `APP_URL`: Runtime host URL.

## Firebase Setup (Required Manual Steps)

`firestore.rules` is deployed for the provisioned Firebase project (`gentle-casing-1m2sj`, database ID `ai-studio-researchmindai-d3ed7bc5-089a-4998-91b6-e42281420f69`). Complete these steps in the **Firebase Console**:

1. **Enable Email/Password Sign-In:** *Authentication → Sign-in method → Email/Password → Enable*. (Google Sign-In is enabled automatically during provisioning.)
2. **Authorized Domains:** Confirm your dev/prod domains appear under *Authentication → Settings → Authorized domains*.
3. **Email Templates:** Customize Verification & Password Reset templates under *Authentication → Templates*.
4. **Firebase Storage Rules:** If enabling Storage for profile avatars, paste `/storage.rules` into *Storage → Rules*.
5. **Rules Review:** Review `/firestore.rules` before sharing broadly. Rules enforce default deny, `request.auth.token.email_verified == true` for writes, owner-only access, PII splitting (`/users/{uid}/private/{docId}`), and server timestamps.

## Security Controls

- Server-only `GEMINI_API_KEY` (no client API key input UI).
- CSP, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, HSTS on HTTPS, restrictive CORS, Origin CSRF checks, 90 req/min/IP rate limiting.
- SSRF-protected DNS-checked URL fetching.
- Magic-byte file signature validation (`/api/security/validate-file`).
- Safe React Markdown rendering without `dangerouslySetInnerHTML`.
- Prompt injection mitigation inside `<untrusted_content>` delimiters.

## Known Limitations

- **Topic Monitoring** performs genuine live queries on demand; no always-on background cron scheduler sends automated emails.
- Legacy binary `.doc` files are rejected; convert to `.docx`, `.pdf`, or `.txt`.
- Semantic Scholar's public unauthenticated API shares a rate limit and may intermittently return HTTP 429.
- Confidence scores indicate evidence alignment heuristics, not guaranteed factual truth.
