# QA Audit Report — Error Detective / ExamChecker

Live site: https://examchecker.vercel.app · Repo: `IHassanshaikh/Error-Detective-Physics-Diagnostics-Exam-Grading`
Audit dates: 2026-12-05 → 2026-12-07 · Branch: `qa/audit-fixes`

Legend: **PASS** tested and passed · **FAIL** tested and failed · **NOT TESTED** · **BLOCKED** external dependency.

---

## 1. Architecture overview (verified from code)

| Layer | Implementation |
|---|---|
| Frontend | Next.js 16.5 App Router, React 19.3, Tailwind 4, lucide-react, KaTeX, Recharts. Pages are client components fetching JSON APIs. |
| Backend | Next.js Route Handlers under `src/app/api/**` (Node runtime). `src/proxy.ts` (Next 16 "proxy", formerly middleware) guards `/examiner/*` and `/student/*`. |
| Database | Prisma 6 + **SQLite**. Locally `data/error-detective.db`; on Vercel a temporary SQLite copied to `/tmp` (`/api/health` reports `dbMode: temporary-sqlite`). 17 models (users, exams, questions, rubrics, answer sheets, question answers, evaluations, criteria, errors, audit logs, …). |
| Auth | Email + password (argon2id), HS256 JWT in `ed_session` HttpOnly/Secure/SameSite=Lax cookie, 7-day expiry. Roles: `STUDENT`, `EXAMINER`. |
| AI | Google Gemini (`@google/genai`) for question-paper extraction, handwriting OCR (batch, one call per sheet) and step-wise grading; temperature 0, JSON-schema validated with zod. |
| Math verification | Python engine (`python-engine/`): SymPy + Pint, via FastAPI (`PYTHON_ENGINE_URL`) or CLI subprocess. Fails **closed** (status `UNAVAILABLE`) when unreachable. |
| Scoring | Deterministic policy engine (`src/services/scoring/engine.ts`): STRICT / BALANCED / LENIENT, propagated-error forgiveness, negative marking, manual-review flags. |
| Files | Uploads validated by extension + MIME + magic bytes, 15 MB cap, random names, served only through `/api/files/*` with ownership checks. |
| Deployment | Vercel (`vercel.json` git-ignored). Env: `DATABASE_URL`, `AUTH_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `PYTHON_ENGINE_URL`. |

## 2. Features discovered
Examiner: dashboard, exams CRUD, question CRUD, question-paper AI extraction, answer-sheet upload (single/bulk), Quick Paper Check, AI evaluation, 3-panel review (sheet / working / approval), marks adjustment + approval with audit log, page re-mapping, bulk "approve unflagged", results, analytics, settings.
Student: dashboard, self-check (upload solution), analysis view, history, mistake profile ("Mistake DNA"), practice questions, reports, settings.

## 3. Pages & routes tested
All 18 public/app pages and 404 were requested on the live site (status codes, timing). All examiner pages were rendered in a local production build at 375 px. API routes probed for authn/authz on live. See `QA_TEST_CASES.md`.

## 4. Functional results (summary)
- Auth: login / bad password / malformed input / role separation **PASS** (live). Registration duplicate & validation **PASS** (code + local).
- Exam workflow end-to-end (question paper PDF → extraction → exam → upload → evaluation → review): **PASS** locally with a real 6-question probability paper and 3-page handwritten answer sheet (30/30, every question mapped to a distinct page).
- Marks: rubric marks always sum to the question maximum (fixed: 30.25/30 bug). Examiner marks bounded by max; AI score preserved separately.
- Live write workflows (create exam / evaluate on production): **NOT TESTED** on purpose (no production data modification; production DB is ephemeral anyway).

## 5. AI evaluation results
| Check | Result |
|---|---|
| Hardcoded demo physics data injected into every question | **FAIL → fixed** (all demo fallbacks removed; no-key ⇒ "Needs marking") |
| False deductions on fully-correct multi-part answers | **FAIL → fixed** (SymPy per-part verification + deterministic reconciliation) |
| Hallucinated errors (quoting work not on the sheet) | **fixed** — ungrounded error claims are dropped and flagged |
| Long answers truncated by batch OCR (parts (b),(c) lost) | **FAIL → fixed** (missing-part detection triggers single-question re-read) |
| Intermediate value accepted as final ("a = 10/2 = 10") | **FAIL → fixed** |
| Separate sentences chained into a false "arithmetic inconsistency" | **FAIL → fixed** |
| Qualitative sub-parts ("explain why…") blocking verification | **fixed** (`PARTIAL` status, AI judges written parts) |
| Unassessed rubric criteria silently awarded full marks | **FAIL → fixed** (now partial + review flag) |
| Marks exceed maximum | **PASS** (clamped; rubric normalised to question max) |
| Modes change scoring | **PASS** (unit tests: STRICT 5, BALANCED 7, LENIENT 8 on the same evidence) |
| Wrong-answer / partially-correct / blank / poor-handwriting / diagram sheets | **NOT TESTED** end-to-end (no such sample sheets supplied) |
| Same answer graded identically across runs | partially — two runs on the same sheet gave identical totals after fixes |

## 6. Database & API
- Ownership checks on every examiner route (`examinerId === session.examinerProfileId`); students see only their own submissions/files. **PASS** (live role probes + code review).
- Evaluation writes are per-question transactions; failure resets sheet from `PROCESSING`. Re-evaluation preserves examiner-approved results and examiner page corrections.
- **Known issue (BLOCKED):** production uses ephemeral `/tmp` SQLite — data is lost on cold start / differs between instances. Needs a hosted database (Postgres/Turso) — requires credentials.

## 7. Security findings
| ID | Sev | Finding | Status |
|---|---|---|---|
| S1 | P1 | No login / registration rate limiting (10 bad logins → all 401) | **Fixed** — 8 attempts/15 min per account, 24 per IP, 10 registrations/h per IP; returns 429 + Retry-After |
| S2 | P2 | Protected pages served to signed-out users / wrong role | **Fixed** — `src/proxy.ts` JWT-verifies and redirects; forged cookies cleared |
| S3 | P2 | Missing security headers (only HSTS) and `X-Powered-By` exposed | **Fixed** — nosniff, X-Frame-Options SAMEORIGIN, Referrer-Policy, Permissions-Policy, CSP `frame-ancestors/base-uri/form-action/object-src`; powered-by removed |
| S4 | P1 | Examiners could read any examiner's uploaded files (IDOR) | **Fixed** (earlier pass) |
| S5 | P2 | Storage path check prefix bypass (`storage-evil`) | **Fixed** (earlier pass) |
| S6 | P2 | Hardcoded JWT secret fallback in production | **Fixed** — production refuses weak/missing secret |
| S7 | P2 | Post-login redirect | Implemented safely (role-area relative paths only — no open redirect) |
| S8 | — | SQL injection | Not applicable (Prisma parameterised); malformed emails rejected (400) |
| S9 | P3 | `/api/health` discloses config booleans publicly | Open (low risk; no secrets) |
| S10 | P3 | JWT sessions cannot be revoked server-side before expiry (7 d) | Open |
| S11 | P3 | Rate limiter is in-memory per serverless instance | Open — use Redis/Upstash for a global limit |
| S12 | P3 | Per-account lockout can be triggered by an attacker (15 min) | Accepted trade-off |

No secrets were found committed (`.env*`, DB, storage are git-ignored).

## 8–9. UI/UX & responsiveness
- 375 px: no horizontal overflow on dashboard, exams, create exam, quick check, analytics, settings, evaluation review (**PASS**, local prod build). 320/430/768/1024/1366/1920: **NOT TESTED** individually.
- Review dashboard: all panels bound to the selected question; "No errors detected" only on full marks, amber note when marks withheld without a flagged error; keyboard-selectable rows; labelled inputs; validation messages.
- Fixed: Manrope ligature rendered "(c)" as "©" in part labels; browser-extension hydration warning suppressed on `<body>`; autocomplete attributes on auth forms.

## 10. Performance
- Live page TTFB 50–570 ms; 404 ~1 s. Evaluation of a 6-question, 3-page sheet ≈ 64 s (Gemini) — runs inside the request; Vercel function limits apply. Recommend a background job queue.
- Lighthouse / Core Web Vitals: **NOT TESTED**.

## 11. Automated tests
- Vitest: 4 files, 22 tests (scoring engine, grading guard, rubric distribution, mistake aggregation) — **PASS**.
- Pytest (SymPy verifier): 15 tests incl. real-world messy multi-part lines — **PASS**.
- Scripted HTTP checks (auth guard, headers, rate limit, role separation) against local prod build and live site — **PASS**.
- Playwright E2E suite: **NOT CREATED** (not in dependencies; browser journeys were exercised via the built-in browser instead).

## 12–14. Bugs
See `QA_FIX_LOG.md` for every fix. Remaining known issues: S9–S12, ephemeral production DB, in-request long-running evaluation, Python verifier availability on Vercel (if `PYTHON_ENGINE_URL` is not reachable, verification reports `UNAVAILABLE` and answers are flagged for review), AI-generated reference answers must be confirmed by the examiner, Quick Check assigns sheets to the first student record.

## 15. External dependencies / blockers
Gemini API key & quota; hosted Python verification engine; a persistent database for production; Redis for global rate limiting.

## Post-deploy live verification (2026-12-07, commit `971e5f1`)
Deployed by fast-forwarding `main` to `qa/audit-fixes`; Vercel served the new build ~90 s after push.
- 13 protected pages → 307 `/login?next=…` when signed out; forged cookie → redirect + cookie cleared; student on examiner page → `/student/dashboard`. **PASS**
- Public pages 200, unknown route 404, all APIs 401/403 as before (no regressions). **PASS**
- Security headers present, `X-Powered-By` gone. **PASS**
- Login rate limit: 8×401 then 429 (Retry-After ≈ 15 min). **PASS** (probe used a non-existent address; the older crawl script also probed the demo examiner account, which therefore stays locked on that serverless instance for up to 15 min — expected behaviour, self-clears).
- `/api/health`: `db connected`, `dbMode temporary-sqlite`, Gemini & Python engine configured. Reachability of the Python engine from production was **NOT TESTED** (would require running an evaluation, i.e. writing production data).
- Live write flows (create exam, upload, evaluate) **NOT TESTED** on production by design; covered by the local end-to-end run.

## 16. Production readiness
**Demo-ready, not yet production-ready.** Grading correctness and security are substantially improved and verified, but persistent storage, a background job queue for evaluation, a reachable verification engine and a broader set of graded sample sheets (wrong / partial / blank answers) are required before real exams.
