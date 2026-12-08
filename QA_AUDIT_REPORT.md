# QA Audit Report — Error Detective / ExamChecker

Live site: https://examchecker.vercel.app · Repo: `IHassanshaikh/Error-Detective-Physics-Diagnostics-Exam-Grading`
Audit dates: 2026-12-05 → 2026-12-09 · Branch: `qa/audit-fixes` (fast-forwarded to `main` for each deploy)

Legend: **PASS** tested and passed · **FAIL** tested and failed · **NOT TESTED** · **BLOCKED** external dependency.

---

## 1. Architecture overview (verified from code)

| Layer | Implementation |
|---|---|
| Frontend | Next.js 16.5 App Router, React 19.3, Tailwind 4, lucide-react, KaTeX, Recharts. Pages are client components fetching JSON APIs. |
| Backend | Next.js Route Handlers under `src/app/api/**` (Node runtime). `src/proxy.ts` (Next 16 "proxy", formerly middleware) guards `/examiner/*` and `/student/*`. |
| Database | Prisma 6. Local: **SQLite** `data/error-detective.db`. Production: **Supabase Postgres** (Vercel integration, `POSTGRES_PRISMA_URL`), tables in their own `error_detective` schema created by `prisma db push` at build (`scripts/prisma-setup.mjs`); one pooled connection per instance; demo data seeded only when empty. Turso/libSQL also supported. 17 models. |
| Auth | Email + password (argon2id), HS256 JWT in `ed_session` HttpOnly/Secure/SameSite=Lax cookie, 7-day expiry. Roles: `STUDENT`, `EXAMINER`. |
| AI | Google Gemini (`@google/genai`) for question-paper extraction, handwriting OCR (batch, one call per sheet) and step-wise grading; temperature 0, JSON-schema validated with zod. |
| Math verification | Python engine (`python-engine/`): SymPy + Pint, via FastAPI (`PYTHON_ENGINE_URL`) or CLI subprocess. Fails **closed** (status `UNAVAILABLE`) when unreachable. |
| Scoring | Deterministic policy engine (`src/services/scoring/engine.ts`): STRICT / BALANCED / LENIENT, propagated-error forgiveness, negative marking, manual-review flags. |
| Files | Uploads validated by extension + magic bytes, 15 MB cap, random names, served only through `/api/files/*` with ownership checks. Production: private **Vercel Blob** store (mirrored, pulled back on demand); files > 1.5 MB go browser → Blob directly (`/api/uploads`); photos compressed client-side. Word files read in Node (text + embedded images). |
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
- ~~Ephemeral `/tmp` SQLite on production~~ — **resolved**: Supabase Postgres + Vercel Blob (verified live, Pass 5).
- Fixed in Pass 5: P2024 deadlock when a transaction was the first query on a fresh instance; transaction time budget; Mistake DNA not reversed on delete.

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
| S9 | P3 | `/api/health` discloses config booleans publicly | Open (low risk; no secrets). Pass 5: it also returned up to 300 chars of the raw DB error — **fixed** (code only) |
| S10 | P3 | JWT sessions cannot be revoked server-side before expiry (7 d) | Open |
| S11 | P3 | Rate limiter is in-memory per serverless instance | Open — use Redis/Upstash for a global limit |
| S12 | P3 | Per-account lockout can be triggered by an attacker (15 min) | Accepted trade-off |
| S13 | P2 | Raw AI/parser exception text shown to students and examiners | **Fixed** (Pass 5) — short user-facing reasons, details only in server logs |
| S14 | P3 | Any examiner can list every student's name and roll number (exam detail / upload page) — there is no class membership model | Open — product decision |
| S15 | P3 | Deleting an exam or submission leaves its uploaded files in Blob storage | Open — storage hygiene / privacy; add Blob deletion on delete |
| S16 | — | Pass 5 IDOR sweep: 11 cross-account operations with a second examiner and a second student | **PASS** (all 404/403) |

No secrets were found committed (`.env*`, DB, storage are git-ignored).

## 8–9. UI/UX & responsiveness
- Pass 5: all 23 pages (5 public, 10 examiner, 8 student) × 1920/1440/1024/768/430/390/375 px = 161 checks: **no horizontal overflow, no page errors** (local production build of the deployed code; overflow is not masked — `overflow-x` is `visible` on html/body). Live spot checks of the student and examiner flows in the browser. 320 px: **NOT TESTED**.
- Review dashboard: all panels bound to the selected question; "No errors detected" only on full marks, amber note when marks withheld without a flagged error; keyboard-selectable rows; labelled inputs; validation messages.
- Fixed: Manrope ligature rendered "(c)" as "©" in part labels; browser-extension hydration warning suppressed on `<body>`; autocomplete attributes on auth forms.

## 10. Performance
- Live page TTFB 50–570 ms; 404 ~1 s. Evaluation of a 6-question, 3-page sheet ≈ 64 s (Gemini) — runs inside the request; Vercel function limits apply. Recommend a background job queue.
- Pass 5 live latency (functions run in `iad1`): `/api/auth/me` (no DB) 0.3 s; `/api/settings` 2.0 s; student dashboard 3.1 s; examiner dashboard 6.5 s; analytics 4.0 s. Each DB query costs ~0.3–2 s ⇒ the database is far from the functions. Grading: student check 27 s, 6-question sheet 81 s, Quick Check 96 s, question-paper read 26–37 s.
- Region change (`1d456e5`, `vercel.json` `regions: ["bom1"]`, owner-approved; Supabase project is in Mumbai / ap-south-1): `x-vercel-id` now `bom1::bom1`. Warm latency before → after: `/api/settings` 2.1 → 1.3–1.5 s; examiner dashboard 3.1 → 2.1 s; analytics 1.9 → 1.3 s; `/api/health` 1.2 → 0.75 s; `/api/auth/me` (no DB) 0.3 → 0.08 s.
- `/api/health` now sends `Server-Timing: db;dur=…, math;dur=…` (`0f67835`). Measured on live after the move: one `user.count()` takes **657–742 ms** warm (2.4 s cold). A same-region query should take a few ms, so the database connection still crosses regions — see §17 item B.
- Lighthouse / Core Web Vitals: **NOT TESTED**.

## 11. Automated tests
- Vitest: 4 files, 22 tests (scoring engine, grading guard, rubric distribution, mistake aggregation) — **PASS**.
- Pytest (SymPy verifier): 15 tests incl. real-world messy multi-part lines — **PASS**.
- Scripted HTTP checks (auth guard, headers, rate limit, role separation) against local prod build and live site — **PASS**.
- Pass 5: Vitest **12 files, 50 tests — PASS**. API suite `scripts/qa/api-suite.mjs` (auth, roles, IDOR, validation, CRUD, uploads, AI grading with the sample papers, cleanup): **127/127 PASS** locally.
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

## 17. Pass 5 — full autonomous QA (2026-12-08/09)

**Data:** the owner's 6-question probability paper and 3-page handwritten answer sheet. **Live writes:** only `QA-TEST …` records on the demo accounts (approved by the owner), deleted afterwards. Sign-in on production was done by the owner (Demo buttons); no passwords were entered on production.

**What was broken (and is fixed and deployed)**
1. **Student "Analyze Solution" failed on production every time** ("Submission failed", P2024 deadlock) — fixed `147ec19`, verified live.
2. Malformed AI JSON turned answers into "not auto-graded" and showed the raw parser error — fixed `b9e1f0f`.
3. False credit for unanswered parts when the problem box held several questions — fixed `b9e1f0f` (guard + question picker).
4. Deleted submissions stayed in Mistake DNA / Reports — fixed `5b1b489`, verified live.
5. Health endpoint leaked raw DB errors and misreported the math engine; Quick Check glued question text — fixed in the documentation commit.

**Verified on live after the fixes:** student check (problem from PDF, picker, analysis 10/10, dashboard / history / Mistake DNA / reports, file view, delete); examiner create exam (UI) → extract 6 questions → save → upload & evaluate (28.75/30, original PDF shown) → approve (bounds enforced) → page remap → analytics / dashboard; Quick Check (27.25/30, no 413). Signed-out guards, headers, validation.

**Still needs attention (not fixable in code alone)**
| # | Issue | Impact | What is needed |
|---|---|---|---|
| A | **SymPy verification engine unreachable from production** (`PYTHON_ENGINE_URL` is set but does not answer) | Every live answer is AI-judged only and flagged "requires review" | Deploy `python-engine/` (FastAPI) somewhere public (Render / Railway / Fly) and set its URL; `/api/health` → `mathEngine` now shows `reachable` / `unreachable` |
| B | **Database queries still slow after moving functions to `bom1`** (done in `1d456e5`; routes 30–40 % faster) | One warm `count()` still takes ~0.66–0.74 s (`Server-Timing` on `/api/health`); dashboards ~2 s | Check in Supabase → Connect that the pooler host in `POSTGRES_PRISMA_URL` is `aws-…-ap-south-1.pooler.supabase.com` and uses the transaction pooler (port 6543). If it names another region, the project or its pooler is not in Mumbai; pick the Vercel region that matches it |
| C | **Grading variance** | Same sheet: 27.25–28.75 / 30 across runs (Q1 2.5–5, Q5 3.25–6) | Keep examiner review/approval; consider majority-vote grading or stricter rubrics with examiner-entered reference answers |
| D | Leftover QA-TEST rows in the demo student's Mistake DNA (from deletes made before `5b1b489` was live) and QA-TEST PDFs in Blob | Demo student's DNA shows 3 opportunities / 0 errors per category | Run in Supabase SQL: `DELETE FROM error_detective.mistake_profiles WHERE student_id = 'demo-student-profile' AND topic LIKE 'QA-TEST%';` — Blob files under `answer-sheets/` uploaded 2026-12-08/09 can be removed in the Blob dashboard |
| E | S10, S11, S14, S15, Quick Check assigns sheets to the first student, evaluation runs inside the request | see §7 | product / infrastructure decisions |

The site is **not** claimed to be bug-free: AI grading quality depends on the model and on sample coverage (wrong / blank / diagram answers remain untested end-to-end).
