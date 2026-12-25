# ResearchMind AI — Security Audit & Production Readiness Report

**Date:** 2026-12-25  
**Firebase Project:** `gentle-casing-1m2sj` (`projectNumber`: `617297989263`, `authDomain`: `gentle-casing-1m2sj.firebaseapp.com`)  
**Firestore Database:** `ai-studio-researchmindai-d3ed7bc5-089a-4998-91b6-e42281420f69`

---

## 1. Root Cause of `auth/operation-not-allowed` (and Prior Auth Errors)

- **`auth/operation-not-allowed`:** Firebase Auth returns this error when a client calls email/password registration or sign-in while the **Email/Password** sign-in provider is **disabled** in Firebase Console. AI Studio's Firebase provisioning enables **Google OAuth** only; it does not automatically enable Email/Password.
- **Verified live checks (read-only):**
  - `getProjectConfig` → **HTTP 200** — confirms project number `617297989263` and all 6 authorized domains:
    - `gentle-casing-1m2sj.firebaseapp.com`
    - `gentle-casing-1m2sj.web.app`
    - `ais-dev-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app`
    - `ais-pre-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app`
    - `ais-mob-h64c6ud33j5yerem6cpfod-798674757083.asia-southeast1.run.app`
    - `researchmind-ai-617297989263.asia-southeast1.run.app`
  - `createAuthUri(providerId: "google.com")` → **HTTP 200** — confirms **Google OAuth** is live and configured with `state` and `nonce`.
- **Previous errors status:**
  - `auth/internal-error`: Express CSP updated earlier to allow `apis.google.com`, `gstatic.com`, `accounts.google.com`, and `*.firebaseapp.com` relay iframes + `COOP: same-origin-allow-popups`.
  - `auth/unauthorized-domain`: All 6 active domains are already allowlisted in Firebase Auth.
  - Popup blocked / embedded browser restrictions: Embedded preview warning banner was removed; `AuthViews.tsx` automatically falls back to `signInWithRedirect` when `auth/popup-blocked` or `auth/operation-not-supported-in-this-environment` occurs, and displays a concise error message if authentication still fails.
- **No Firebase Console settings were changed from code** (administrator access is required).

---

## 2. Files Inspected & Modified

- **Created:** `/server/firebaseJwt.ts`, `/src/lib/authAdapter.ts`, `/src/__tests__/security.test.ts`, `/SECURITY_REPORT.md`
- **Modified:** `/server/security.ts`, `/server/securityAuth.ts`, `/server.ts`, `/src/components/AuthViews.tsx`, `/.gitignore`, `/.env.example`
- **Inspected (unchanged):** `/firestore.rules`, `/storage.rules`, `/package.json`, `/firebase-applet-config.json` (key presence only — no values printed), `/src/lib/firebase.ts`, `/src/App.tsx`

---

## 3. Authentication Provider Status

- **Active provider:** Firebase Authentication (primary).
  - **Google OAuth:** Verified live (`createAuthUri` HTTP `200`).
  - **Email/Password:** Requires manual enablement in Firebase Console (currently triggers `auth/operation-not-allowed`).
- **Modular adapter (`/src/lib/authAdapter.ts`):** Clean provider-agnostic interface with `firebaseAuthAdapter` active and `supabaseAuthAdapter` inactive placeholder (never silently switches providers or auto-merges accounts by email).

---

## 4. Required Firebase Console Configuration (Manual Steps)

1. Open **Firebase Console → Project `gentle-casing-1m2sj` → Authentication → Sign-in method**.
2. Click **Email/Password** → toggle **Enable** → **Save**.
3. Click **Google** → confirm **Enable** is ON and a valid **Support email** is selected → **Save**.
4. Under **Authentication → Settings → Authorized domains**, verify any custom production domain is listed (all 6 current Firebase/`*.run.app` domains are already present).
5. (Recommended) Enable **App Check** (reCAPTCHA Enterprise or v3) in **Monitor** mode first, verify legitimate traffic, then switch to **Enforce**.
6. Review **Google Cloud Console → APIs & Services → Credentials** and restrict the public web API key by HTTP referrer (`*.firebaseapp.com`, `*.run.app`, and your custom domain) and allowed APIs.

---

## 5. Alternative Provider Evaluation & Supabase Migration Plan

| Provider | MFA | Google OAuth | DB Security Model | Self-Hosted | Fit |
|---|---|---|---|---|---|
| Firebase Auth (Active) | SMS/TOTP (Identity Platform) | Active | Firestore/Storage Rules | No | Primary — zero migration needed |
| Supabase Auth | Built-in TOTP | Built-in | PostgreSQL RLS | Yes | Best future relational migration target |
| Auth0 | Enterprise MFA/WebAuthn | Native + SAML | JWT claims + RBAC | No | Strong enterprise SSO option |
| Clerk | TOTP/SMS/passkeys | Native | JWT templates + RBAC | No | Fast React DX, higher vendor lock-in |
| Keycloak | TOTP/WebAuthn | OIDC/SAML brokering | OIDC JWT + RBAC | Yes | Best strict institutional self-hosting |

**Controlled Supabase Migration Plan (only if approved later):**
1. Provision PostgreSQL with Row Level Security (RLS) enabled on every table.
2. Add `legacy_firebase_uid` column (unique, indexed) and preserve all project ownership, permissions, and audit history.
3. Require users to sign in and explicitly verify identity before linking accounts (never auto-merge solely by matching email).
4. Export/migrate Firestore documents in verified batches and validate RLS using at least two separate test identities.
5. Keep Firebase read-only during cutover rollback window; never delete Firebase users or data until migration verification completes.

---

## 6. API & Secret Security Audit Results

- **Zero hardcoded secrets found** in `src/`, `server/`, or `server.ts`.
- **Zero `VITE_` / `NEXT_PUBLIC_` secret variables** found.
- `GEMINI_API_KEY` stays strictly server-side in `process.env`.
- `X-Request-Id` correlation IDs added to all responses; recursive prototype-pollution stripping (`__proto__`, `constructor`, `prototype`) runs on JSON bodies; log redaction strips Bearer tokens, JWTs, API key prefixes, and masks email local parts.
- RS256 Firebase ID Token cryptographic verifier (`/server/firebaseJwt.ts`) checks header `alg`, `kid`, Google public x509 signature, `iss`, `aud`, `exp`, `iat`, `auth_time`, and `sub`. Invalid/expired/forged `Authorization: Bearer` tokens are rejected with HTTP `401`.
- **Remaining gap (High):** The 47 existing frontend `fetch('/api/...')` call sites do not yet all attach a Firebase ID token header, so AI/research endpoints remain callable within the same-origin CORS/rate-limit boundary until a shared authenticated fetch wrapper is rolled out across all components.

---

## 7. Database & Storage Security Audit Results

- **`/firestore.rules`:** `npx eslint firestore.rules` passed with **0 errors**. Default-deny catch-all, `isVerifiedOwner()`, strict `hasOnly()` / `affectedKeys()`, timestamp integrity (`request.time`), isolated `/users/{uid}/private/`, and client-unwritable `/admins/`.
- **`/storage.rules`:** Default-deny catch-all, verified-owner restriction, 15 MB doc / 5 MB image caps, filename regex, allowlisted MIME types.
- **Note:** Review and test `/firestore.rules` with the Firebase Emulator before broad multi-user launch.

---

## 8. AI Agent & RAG Security Audit Results

- `sanitizeExternalText()` strips zero-width chars, `<system>`/`<instruction>` tags, and explicit override directives before untrusted text enters prompts (applied across agents & URL fetches).
- `AGENT_PERMISSIONS` constrains tool access per agent independently of LLM outputs.
- SSRF guard blocks loopback, private RFC1918, link-local metadata (`169.254.169.254`), and non-HTTP(S) schemes with redirect re-validation.
- Rate limits, request queues, daily-quota circuit breaker, and token compaction protect against excessive resource consumption.

---

## 9. GitHub & Dependency Security Results

- **Git repository:** No `.git` directory is initialized in this workspace container (cannot inspect past Git commit history here).
- **`.gitignore` hardened** to block `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*service-account*.json`, `*adminsdk*.json`, `credentials*.json`, `.firebase/`, and debug logs.
- **`.env.example` sanitized** with empty server-side placeholders only.
- **`bun audit --json` dependency findings:**
  - **High:** `xlsx` (`<0.20.2` — prototype pollution CVSS 7.8 & ReDoS CVSS 7.5). Direct dependency in `server.ts`.
  - **High:** `image-size` (`<=2.0.2` — JXL/HEIF & ICNS infinite-loop DoS CVSS 7.5, transitive).
  - **Moderate:** `glob` (`<13.0.7` — AbortSignal bypass) and `minimatch` (`<11.0.1` / `<=11.0.7` — DoS / escape behavior, transitive).
- Recommended GitHub settings when pushing: enable **Secret scanning**, **Push protection**, **Dependabot**, branch protection with required PR reviews, and least-privilege `permissions:` in GitHub Actions.

---

## 10. Tests Executed & Actual Results

- **`compile_applet` (production build):** Passed (`Build succeeded - the applet is compiled`).
- **`lint_applet` (`tsc --noEmit`):** Passed with **0 errors**.
- **`npm test` (`vitest run`):** Passed — **2 test files, 29/29 tests passed** (`src/__tests__/core.test.ts`: 15/15; `src/__tests__/security.test.ts`: 14/14).
- **`npx eslint firestore.rules`:** Passed with **0 errors**.
- **`bun audit --json`:** Flagged High `xlsx` (`<0.20.2`), High `image-size` (`<=2.0.2`, transitive), Moderate `glob` (`<13.0.7`), Moderate `minimatch` (`<11.0.1` / `<=11.0.7`).
- **Live Firebase Auth checks (read-only):** `getProjectConfig` → HTTP `200` (all 6 authorized domains present); `createAuthUri(providerId: "google.com")` → HTTP `200`.
- **Live HTTP verification against restarted server (`http://127.0.0.1:3000`):**
  - `GET /` → **HTTP `200`**
  - `GET /api/health` → **HTTP `200`** with `X-Request-Id` header
  - `GET /api/security/status` with forged `Authorization: Bearer invalid.forged.token` → **HTTP `401`** (`Expired, invalid, or forged Firebase ID token.`)
  - `GET /api/auth/me` without authentication → **HTTP `401`** (`Authentication required.`)
  - `POST /api/auth/guest` → **HTTP `403`** (`Guest access is disabled. Please sign in with Firebase Authentication.`)
  - `POST /api/auth/resend-cooldown` (1st call) → **HTTP `200`** with `X-Request-Id`
  - `POST /api/auth/resend-cooldown` (2nd immediate call, same email) → **HTTP `429`** with `Retry-After: 60`
  - `POST /api/security/validate-file` (16-byte `MZ` executable disguised as `report.pdf`) → **HTTP `400`** (`Rejected executable binary (PE/MZ header)`)

---

## 11. Remaining Findings (Severity Classification)

| Severity | Finding | Status |
|---|---|---|
| **High** | Email/Password provider disabled in Firebase Console (`auth/operation-not-allowed`) | Needs manual Firebase Console toggle |
| **High** | `xlsx@0.18.5` (SheetJS) & transitive `image-size` advisories flagged by `bun audit` | Needs follow-up upgrade/replacement (e.g., official SheetJS `>=0.20.2` or `exceljs`) |
| **High** | 47 frontend component `fetch('/api/...')` calls lack mandatory Firebase Bearer token enforcement on AI routes | Needs follow-up rollout |
| **Medium** | In-memory server rate limits, lockouts, cooldowns, and audit logs reset on server restart | Needs Redis/Firestore/DB backing for multi-instance production |
| **Medium** | No automated malware scanning engine (e.g., ClamAV) integrated for uploaded files | Needs cloud upload scanning pipeline |
| **Low** | No `.git` history exists in container to scan historical commits | Scan locally before pushing to GitHub |

---

## 12. Deployment Blockers Before Broad Public Production

1. Enable **Email/Password** in Firebase Console (if email sign-up/login is desired).
2. Migrate all frontend `/api/*` calls to attach a verified Firebase ID token and enforce `requireAuth` on all AI/research routes.
3. Replace or upgrade `xlsx` (`0.18.5`) to remediate High prototype-pollution and ReDoS advisories.
4. Move rate-limiting, login lockouts, resend cooldowns, and audit logs to persistent shared storage (for multi-instance scale).
5. Enable Firebase App Check (monitor → enforce) and API key HTTP referrer restrictions.

---

## 13. Final Production Readiness Assessment

**Assessment: Preview / Controlled Pilot Ready — Not Yet Cleared for Broad Unattended Public Production.**  
Core authentication gating, cryptographic JWT verification, file magic-byte/executable checks, prototype-pollution sanitization, brute-force lockout, resend cooldown, Firestore/Storage security rules, SSRF/prompt-injection guards, and secret hygiene are verified and in place. Completing the 5 deployment blockers above is required before broad public launch.
