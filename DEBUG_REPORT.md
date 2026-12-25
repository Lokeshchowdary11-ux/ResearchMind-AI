# ResearchMind AI — Audit, Google Sign-In Repair & Branding Report

**Tagline:** *Discover. Analyze. Innovate.*
**Firebase Project:** `gentle-casing-1m2sj` (`authDomain`: `gentle-casing-1m2sj.firebaseapp.com`)

---

## 1. Root Cause Found for `Firebase: Error (auth/internal-error)`

1. **Primary verified root cause — Express CSP blocked Firebase Auth scripts and iframes (`/server.ts`):**
   - `script-src` only allowed `'self' 'unsafe-inline' 'unsafe-eval'`, blocking Firebase Auth's dynamically loaded `https://apis.google.com/js/api.js` and `https://www.gstatic.com/`.
   - `frame-src` was omitted, falling back to `default-src 'self'` and blocking Firebase Auth's hidden relay iframe (`https://gentle-casing-1m2sj.firebaseapp.com/__/auth/iframe`) and `https://accounts.google.com`.
   - `Cross-Origin-Opener-Policy: same-origin-allow-popups` was added so OAuth popup windows can communicate back to the opener safely.
   - `form-action` now allows `https://accounts.google.com` and `https://*.firebaseapp.com`.
   - `vite.config.ts` `navigateFallbackDenylist` now excludes `/^\/__\//` in addition to `/^\/api\//`.
2. **Verified live configuration checks (not the cause of the error):**
   - All required keys in `/firebase-applet-config.json` are present (`projectId`, `appId`, `apiKey`, `authDomain`, `firestoreDatabaseId`, `storageBucket`, `messagingSenderId`, `oAuthClientId`).
   - `https://gentle-casing-1m2sj.firebaseapp.com/__/auth/handler` → HTTP `200`.
   - `https://gentle-casing-1m2sj.firebaseapp.com/__/auth/iframe` → HTTP `200`.
   - Identity Toolkit config endpoint → HTTP `200`.
   - All 5 authorized domains are already listed:
     - `gentle-casing-1m2sj.firebaseapp.com`
     - `gentle-casing-1m2sj.web.app`
     - `ais-dev-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app`
     - `ais-pre-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app`
     - `ais-mob-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app`
3. **Stale server status flag fixed (`/server.ts`):**
   - `/api/security/status` previously hardcoded `googleSignInConfigured: false`. It now inspects `firebase-applet-config.json` safely (boolean presence only, zero key exposure) and reports `googleSignInConfigured: true` with `firebaseProjectId` and `firebaseAuthDomain`.

---

## 2. Files Modified / Added

### Authentication & Diagnostics
- `/server.ts` — Updated CSP (`script-src`, `frame-src`, `form-action`, `worker-src`), added `Cross-Origin-Opener-Policy: same-origin-allow-popups`, updated `/api/security/status`.
- `/src/lib/firebase.ts` — Singleton `getApps()` init guard, `validateFirebaseConfig()` (no key exposure), `isEmbeddedInIframe()`, sanitized `logAuthDebugEvent()` / `getAuthDebugLog()` ring buffer (zero PII/tokens), `extractAuthErrorCode()`, `isRecoverableGoogleAuthError()`, and complete `formatFirebaseAuthError()` mapping covering 21+ `auth/*` codes.
- `/src/components/AuthViews.tsx` — Added `getRedirectResult(auth)` handler on mount, `inFlightRef` duplicate-click guard, official Google "G" icon, `<BrandLogo variant="vertical" />`, iframe detection notice, **"Open in Standalone Tab"** (`<a target="_blank" rel="noopener noreferrer">`), **"Try Redirect Sign-In"** button (`signInWithRedirect`), and copyable hostname for Authorized Domains checks.
- `/src/components/SystemDiagnostics.tsx` — Added real checks for Firebase init status, iframe vs standalone context, WebGL availability + GPU renderer string, HTTP `HEAD` checks on 6 brand/PWA assets, and sanitized Auth Event Log viewer.

### Branding, Logo & Splash Screen
- `/src/components/BrandLogo.tsx` — Reusable stylized **M** SVG monogram (cyan `#00D9FF` → violet `#8B5CF6` on deep navy `#080F20`–`#102640`) with hexagonal lattice, circuit traces, molecular nodes, and central magnifying discovery lens. Supports `full`, `horizontal`, `vertical`, `monogram`, `monochrome`, and `animated` variants.
- `/src/components/SplashScreen.tsx` — Non-blocking animated splash screen displaying real checks for **Firebase Configuration**, **Authentication Listener**, and **Research API Server** (no fake percentage bars), auto-dismissing once settled with **Enter Workspace** / **Retry Checks**.
- `/public/favicon.svg`, `/public/icon.svg`, `/public/favicon.ico` (multi-res 16/32/48), `/public/apple-touch-icon.png`, `/public/pwa-192x192.png`, `/public/pwa-512x512.png`, `/public/pwa-maskable-512x512.png`
- `/public/branding/` — `logo-full.svg`, `logo-monogram.svg`, `logo-monochrome.svg`, `logo-maskable.svg`, and PNG icons at `16`, `32`, `48`, `64`, `128`, `180`, `192`, `512`, `1024`.
- `/index.html` & `/vite.config.ts` — Wired complete favicon/icon suite, `og:image`, tagline metadata, and excluded `/^\/__\//` from Workbox `navigateFallback`.
- Integrated `<BrandLogo />` in `Sidebar.tsx`, `AuthViews.tsx`, `App.tsx` mobile header, `DocsView.tsx`, `PosterGenerator.tsx` (optional toggle), and optional attribution footer toggle in `PaperStudio.tsx`.

### Testing
- `/package.json` — Added `"test": "vitest run"` and installed `vitest` as devDependency.
- `/src/__tests__/core.test.ts` — Unit tests for `src/lib/stats.ts`, `src/lib/citationFormats.ts`, `src/lib/rag.ts`, all 21 Firebase Auth error mappings & config validation, and branding asset existence/size checks.

---

## 3. Verified Results

- `npm test` (`vitest run`): **Passed (14/14 tests, 26ms)**
- `compile_applet` (`vite build`): **Passed (0 errors)**
- `lint_applet` (`tsc --noEmit`): **Passed (0 errors)**
- Live HTTP checks against restarted dev server (`http://localhost:3000`):
  - `POST /api/auth/guest`: **HTTP 403** (`"Guest access is disabled. Please sign in with Firebase Authentication."`)
  - `GET /api/health`: **HTTP 200** (`ok: true`, `geminiConfigured: true`)
  - `GET /api/security/status`: **HTTP 200** (`googleSignInConfigured: true`, `firebaseProjectId: gentle-casing-1m2sj`, `cspEnabled: true`)
  - CSP & `Cross-Origin-Opener-Policy: same-origin-allow-popups`: **Verified present**
  - `/favicon.svg`, `/pwa-512x512.png`, `/branding/logo-full.svg`: **HTTP 200**
  - Prior Turn-4 checks (also unchanged): `/favicon.ico`, `/apple-touch-icon.png`, `/pwa-192x192.png`, `/pwa-maskable-512x512.png`, `/branding/icon-1024x1024.png`, `/manifest.webmanifest` → HTTP `200`; live Crossref DOI, OpenAlex journals, and Hugging Face datasets smoke tests passed.

---

## 4. Turn-5 Upgrade Summary (Mandatory Sign-In Gate, 3D Logo & Official Developer Branding)

- **Mandatory Auth-First Entry & URL Routing (`/src/App.tsx`, `/src/components/AuthViews.tsx`, `/server.ts`):**
  - Removed guest mode auto-login, removed guest demo buttons from `AuthViews.tsx` and `SecurityPanel.tsx`, and disabled `POST /api/auth/guest` (now returns **HTTP 403**).
  - App renders `<SplashScreen />` while checking Firebase Auth state, then enforces full-page `<AuthViews />` for unauthenticated users (`/login`, `/register`, `/forgot-password`, `/reset-password`) and unverified email accounts (`/verify-email`) before exposing `/dashboard`.
  - Sign-out clears in-memory session/report state, signs out of Firebase Auth, and runs `window.history.replaceState({}, '', '/login')` so browser Back cannot reveal protected views.
  - Added legal & identity modals (`/src/components/LegalModals.tsx`: Terms of Service, Privacy Policy, About Developer).
- **Ultra-Premium 3D Metallic M Logo (`/src/components/BrandLogo3D.tsx`):**
  - Real Three.js extruded beveled metallic silver **M** with `RoomEnvironment` PMREM reflections, cyan (`#00D9FF`) to violet (`#8B5CF6`) neural circuit inlays, discovery lens core, gyro rings, instanced orbital particles, `prefers-reduced-motion` support, software-WebGL pacing, and SVG `<BrandLogoMark />` fallback.
- **Permanent Centralized Developer Branding (`/src/config/branding.ts`):**
  - Immutable `Object.freeze` config storing exact official strings (`ResearchMind AI`, `Multi-Agent Intelligent Research Operating System Using NLP, RAG and Generative AI`, `Discover. Analyze. Innovate.`, `LOKESH CHANNAMALLU`, `Powered by LOKESH CHANNAMALLU`, dynamic `copyrightLine()`).
  - Integrated `<DeveloperCredit />` & `<AppFooter />` across Splash Screen, Sign-In/Auth pages, Sidebar footer, Dashboard footer, Overview Dashboard, Account Settings, App Settings (**About Developer** card), DocsView (**About Developer** section), Legal Modals, and optional export footers in `PresentationStudio.tsx` (PPTX), `PaperStudio.tsx` (MD/PDF/DOCX), and `PosterGenerator.tsx` (PDF/preview). Zero invented qualifications, contact info, or social links.

---

## 5. Not Tested / Manual Verification Required

- **Live interactive Google OAuth browser sign-in** and **live WebGL screenshot rendering of `BrandLogo3D`** were **not** executed end-to-end inside this headless container (no Chromium/Playwright browser binary available). Please test **Continue with Google** inside both the preview iframe and via **Open in Standalone Tab**.
- **Unit tests on `formatFirebaseAuthError`** verify client error-code mapping only; they do not simulate Google OAuth servers.
- **External Firebase Console checks (cannot be altered from code):**
  1. Confirm **Google** sign-in provider is enabled with a valid **Support email** under *Firebase Console → Authentication → Sign-in method → Google*.
  2. Confirm **Email/Password** provider is enabled if you want email registration/login.
  3. Confirm OAuth consent screen & API key HTTP referrer restrictions (if configured in Google Cloud Console) allow `*.run.app` and `gentle-casing-1m2sj.firebaseapp.com`.
  4. Review and harden `/firestore.rules` before sharing the app broadly.

---

## 6. Vite Dev-Server Fixes & Section 35 Exact Reference Implementation

### Vite Middleware Errors Resolved
1. **`[vite] Error: WebSocket closed without opened.`**
   - Root cause: Express dev middleware mode had no WebSocket server attached, yet Vite 8's client attempted to connect on page load.
   - Fix (`/server.ts`): Set `hmr: false`, `ws: false`, and added inline post plugin `disable-hmr-ws-client` stripping `transport.connect(createHMRHandler(handleMessage));` from `vite/dist/client/client.mjs`.
2. **`[vite] SendBeforeConnectError: send was called before connect`**
   - Root cause: `vite-plugin-pwa` with `devOptions.enabled: true` sent `vite-pwa-plugin:dev-ready` over HMR before any socket opened.
   - Fix (`/vite.config.ts`, `/server.ts`): Set `devOptions: { enabled: false }` (production SW unchanged) and stripped `wsTransport.send(data);` inside `disable-hmr-ws-client`.

### Section 35 Exact Visual, Logo & Asset Implementation
- **Exact Angular Metallic M Logo (`/src/components/BrandLogo.tsx`, SVGs, PNGs & ICO):**
  - Replaced hexagon/magnifying-glass SVG monogram with the exact angular geometric beveled metallic **M** logo (sharp upper corners, deep V center, metallic bevels clipped strictly inside the structural outline, cyan left `#00D9FF`, violet right `#8B5CF6`, silver-white rim, integrated neural circuit lines, glowing white nodes, transparent background).
  - Synced all vector assets (`/public/favicon.svg`, `/public/icon.svg`, `/public/branding/logo-monogram.svg`, `/public/branding/logo-monochrome.svg`, `/public/branding/logo-full.svg`, `/public/branding/logo-maskable.svg`) and rasterized matching PNG/ICO assets (`16`–`1024px`, `apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `favicon.ico`) using pure Node `pngjs` + ImageMagick ICO packing.
- **Photorealistic AI Research Laboratory Background (`/src/components/LabBackground.tsx`, `/public/branding/lab-background.jpg`):**
  - Full-viewport widescreen `16:9` photorealistic dark navy AI research lab featuring scientists at a microscope with holographic blue brain display, cyan ceiling illumination, violet accents, subtle vignette, and reduced-motion-safe slow zoom (with `staticFallback` support in performance mode).
- **Exact Sign-In Card & Typography (`/src/components/AuthViews.tsx`, `/src/components/SplashScreen.tsx`, `/index.html`, `/src/index.css`):**
  - Loaded `Inter` (`400;500;600;700`) and set `--font-sans` / `--font-display` to `"Inter"`.
  - Auth card: `435px` desktop width (`max-w-[440px]`), `24px` padding, `26px` radius, `rgba(8, 15, 32, 0.85)`, subtle backdrop blur, `86×80px` transparent **M** logo, `ResearchMind` (white) + `AI` (`#00D9FF`), `Discover. Analyze. Innovate.`, `Welcome Back`, `Sign in to your research workspace`, `64px` dark glass inputs with `Mail`/`Lock`/`Eye` icons, `#155E75` deep teal-blue Sign In button (`62px`), Google G button, Create Account link, stacked `Powered by` / cyan-to-violet `LOKESH CHANNAMALLU`, and dynamic copyright.
  - Note: Visual screenshot comparison against the reference and interactive Google OAuth popup sign-in cannot be executed inside this headless container (no Chromium/Playwright binary). Please verify visually in the preview or standalone browser tab.

---

## 7. Startup "Rate exceeded." Diagnosis & Rate-Limit Resilience

### Root Cause Identification
1. **No `"Rate exceeded."` origin inside ResearchMind AI's own code or server startup:**
   - The literal `"Rate exceeded."` string does not appear anywhere in `server.ts`, `server/*`, or `src/*`.
   - Server startup executes **zero** Gemini API calls, embeddings, image generation, AI agent runs, or external research API requests (`cachedClient` and `cachedAudioClient` are initialized strictly lazily inside `getGeminiClient()` / `getAudioGeminiClient()`).
   - Live local checks return HTTP `200` on `/`, `/api/health`, `/api/security/status`, `/api/settings/status`, `/api/rate-limit/status`, `/branding/lab-background.jpg`, `/favicon.svg`, and `/branding/logo-monogram.svg`.
2. **Real startup request burst amplified dev-preview proxy rate limiting:**
   - Previously, `/src/App.tsx` eagerly imported all **75 `.ts`/`.tsx` modules** (including Three.js, Recharts, jsPDF, docx, pptxgenjs, and all 40+ dashboard views) on initial page load before Sign-in. In Vite dev middleware mode, this triggered dozens of simultaneous unbundled ESM module requests just to render the login card.
   - `/src/App.tsx` also fired `testFirestoreConnection()` and `fetch('/api/settings/status')` before authentication, and `/src/lib/rateLimitClient.ts` would retry `/api/health` on HTTP `429`/`503`.
3. **Runtime rate-limit amplifiers also addressed earlier:**
   - Nested Gemini retry loops (`server/agents.ts` × `server/gemini.ts`), parallel Gemini bursts (`agents.ts` Stage 4, `/api/debate/run`, `/api/playground/compare`), unqueued `embedTexts()` and audio calls, missing `Retry-After` headers on backend Express `429` responses, and unpaced parallel academic provider calls (especially Semantic Scholar).

### Changes Applied
- **`/src/App.tsx` & `/src/AuthenticatedApp.tsx`:** Decoupled the authenticated dashboard into a `React.lazy(() => import('./AuthenticatedApp'))` module loaded **only after** Firebase Auth verifies the user. Moved `testFirestoreConnection()`, `ensureUserProfileInFirestore()`, IndexedDB workspace hydration, and `fetch('/api/settings/status')` into `AuthenticatedApp.tsx`. Unauthenticated Sign-in now renders strictly from the lightweight auth shell with zero Gemini, AI agent, embeddings, image generation, research API, or Firestore requests.
- **`/src/lib/rateLimitClient.ts`:** Excluded `/api/health` from automatic `429`/`503` retries, caching, and toast banners so startup health checks degrade silently to `'warn'` without blocking or crashing the Sign-in page.
- **`/server/rateControl.ts`, `/server/gemini.ts`, `/server/academic.ts`, `/server/scientific.ts`, `/server/agents.ts`, `/server/security.ts`, `/server.ts`:** Implemented equal-jitter exponential backoff (max 3 retries), `Retry-After` header support, request queues with concurrency caps, singleflight duplicate coalescing, TTL caching, sequential agent/debate/compare execution, token whitespace compaction, cancellation via `AbortSignal`, daily-quota circuit breaker (zero retries on exhausted daily quotas), separate backend status limit (`240/min`) vs API limit (`90/min`), and read-only `/api/rate-limit/status` (zero keys/PII).

### Verified Results
- `npm test` (`vitest run`): **15/15 passed**
- `compile_applet` (`vite build`): **Passed**
- `lint_applet` (`tsc --noEmit`): **Passed**
- `restart_dev_server`: **Succeeded**
- Live HTTP checks on `http://localhost:3000`:
  - `GET /`: **HTTP 200**
  - `GET /api/health`: **HTTP 200** (`X-RateLimit-Limit: 240`, `geminiConfigured: true`)
  - `GET /api/rate-limit/status`: **HTTP 200** (`totalProcessed: 0` across all Gemini & academic queues; `geminiDailyQuotaBreaker.open: false`; zero secrets/PII)
  - `GET /api/security/status`: **HTTP 200** (`googleSignInConfigured: true`)
  - `POST /api/auth/guest`: **HTTP 403**
  - `/branding/lab-background.jpg`, `/favicon.svg`, `/branding/logo-monogram.svg`: **HTTP 200**
- **Note on external platform limits:** If `"Rate exceeded."` still appears in the external `*.run.app` AI Studio preview URL before the page reaches the container, that response is being returned by Google AI Studio's preview proxy / shared platform rate limiter or attached Gemini API quota (which cannot be inspected or bypassed from inside application code).

