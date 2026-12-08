# QA Fix Log

## Pass 1 — grading accuracy, hardcoded data, page mapping (2026-12-05, already on `main`)
| File | Change | Reason |
|---|---|---|
| `src/services/ai/extract.ts`, `analyze.ts`, `extractQuestions.ts` | Removed demo fallbacks (F=ma, incline/SIGN_ERROR mock data); generic subject-agnostic prompts; temperature 0; capture `page_number`, `question_bbox`, `anchor_text` | Mock physics data was injected into every question |
| `src/services/ai/reconcile.ts` (new) | Override LLM deductions when SymPy verifies every part; keep high-severity reasoning errors for the examiner | False partial deductions on correct multi-part answers |
| `src/services/ai/rubric.ts` (new) | Subject-agnostic default rubric, one criterion per sub-part, Units only when the answer has a unit, normalise to question max | Physics-only rubric; rubric sum ≠ question marks |
| `src/services/ai/pipeline.ts`, `evaluateSheet.ts` | Single evaluation path, per-question transactions, preserve approved results and examiner page corrections, never leave sheet in PROCESSING | Re-evaluate route lost page numbers and wiped approvals |
| `src/services/mathematics/client.ts` | Fail closed (`UNAVAILABLE`) | Unreachable verifier reported "verified" |
| `src/services/scoring/engine.ts` | Not-auto-graded path, verification-aware review reasons, negative marking actually applied | Negative marking was a no-op |
| `python-engine/mathematics/verifier.py` | Multi-part verification, percent/fraction equivalence, arithmetic chain check, lazy OpenCV import | Multi-part answers unverifiable |
| `prisma/schema.prisma` | `pageCount`, `boundingBoxJson`, `pageSource`, `anchorText`, `verificationJson`, `reviewReasonsJson`, `autoGraded` | Persist page mapping & verification |
| `src/app/api/examiner/page-mapping/route.ts` (new) | Examiner page correction + audit log | Wrong OCR page could not be corrected |
| `src/app/examiner/evaluation/[id]/page.tsx` | Rewritten: all panels bound to the selected question, clean state, verification panel, bounded PDF paging | UI showed stale/mock data and wrong pages |
| `src/app/api/files/[...path]/route.ts`, `src/lib/storage.ts` | Examiner ownership check; path prefix fix | IDOR; path-check bypass |
| `src/lib/auth.ts` | Refuse weak `AUTH_SECRET` in production | Hardcoded secret fallback |

## Pass 2 — real question paper & answer sheet test (2026-12-05/06)
| File | Change | Reason |
|---|---|---|
| `src/services/evaluation/evaluateSheet.ts` | Re-read a question on its own when labelled parts are missing from the batch OCR | Q2 (b),(c) lost → 1.75/5 |
| `python-engine/mathematics/verifier.py` | Lowercase-only part labels; last value per clause is the answer; clause-aware arithmetic check; numeric targets; qualitative parts → `PARTIAL` | "P(A)" taken as part (a); `10/2 = 10` accepted; false inconsistency across sentences |
| `src/services/ai/rubric.ts` | Quarter-mark drift correction | 30.25 / 30 total |
| `src/services/ai/reconcile.ts`, `client.ts`, `engine.ts` | `PARTIAL` status handling | Qualitative parts blocked verification |
| `src/app/examiner/evaluation/[id]/page.tsx` | Green "No errors" only on full marks; amber note otherwise; "Numeric OK" badge | Misleading clean state |
| `src/app/globals.css` | Disable font ligatures | "(c)" rendered as "©" |
| `src/app/layout.tsx` | `suppressHydrationWarning` on body | Extension-injected attribute warning |
| `src/app/(auth)/login/page.tsx`, `register/page.tsx` | `autoComplete` attributes | Browser warning / password-manager support |

## Pass 3 — live-site audit (2026-12-07)
| File | Change | Reason |
|---|---|---|
| `src/lib/safeFetchJson.ts` | `readApiJson<T = {error?: string}>` | 3 TS2559 errors blocked the production build |
| `src/app/api/examiner/approve/route.ts` | Explicit null guards for `questionAnswer` / `examinerProfileId` | TS18047 + possible crash when the guard compared `undefined === undefined` |
| `src/lib/rateLimit.ts` (new), `src/app/api/auth/login/route.ts`, `register/route.ts` | Fixed-window limiter: 8 failed logins / 15 min per account, 24 per IP, 10 registrations / h per IP; 429 + Retry-After; reset on success | No brute-force protection (live: 10/10 attempts accepted) |
| `src/proxy.ts` (new) | JWT-verified guard for `/examiner/*` and `/student/*`, role redirect, clears invalid cookie | Protected pages rendered for signed-out users |
| `src/app/(auth)/login/page.tsx` | Honour `?next=` for same-role in-app paths only | Return users to the page they requested without an open redirect |
| `next.config.ts` | Security headers + `poweredByHeader: false` | Live site sent only HSTS |
| `QA_AUDIT_REPORT.md`, `QA_TEST_CASES.md`, `QA_FIX_LOG.md` | Audit documentation | Requested deliverables |

Also included in this commit: the pre-existing uncommitted work found on `qa/audit-fixes` (settings API & pages, question edit/delete, mistake-profile aggregation, validation hardening, UI updates) — reviewed for auth checks, type-checked, linted and built.

## Pass 4 — tester feedback (2026-12-08)
| Reported issue | Root cause | Fix |
|---|---|---|
| Examiner: "Answer sheet not found" after uploading; original sheet panel shows `{"error":"Forbidden"}`; student history and dashboard disagree; Mistake DNA / Reports empty | On Vercel the SQLite DB and uploads live in each serverless instance's own `/tmp`. A request served by another instance cannot see the sheet or submission. | `src/lib/prisma.ts`: Turso/libSQL via `@prisma/adapter-libsql` when `TURSO_DATABASE_URL` is set (same schema, bootstrapped idempotently). `src/lib/storage.ts`: files mirrored to private Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set and pulled back on demand (`materializeStorageFile`). **Needs both env vars in Vercel.** |
| Quick Check: "Uploaded file exceeds serverless payload limit (413)" | Vercel rejects request bodies > 4.5 MB | `src/lib/clientUpload.ts`: photos re-encoded in the browser (9 MB PNG → 1.6 MB JPEG); large PDFs/Word files go directly to Blob via `/api/uploads`; clear message instead of 413 when neither is possible. |
| Examiner: Word upload gives an error | Windows browsers send `.docx` with an empty/generic MIME type, which the validator rejected | MIME decided by extension + magic bytes; generic MIME accepted. |
| Examiner & student: evaluation of Word files not working | DOCX text was read by spawning `python`, which does not exist on Vercel; embedded photos were ignored; `.doc` unsupported | `src/services/ai/wordDocument.ts`: pure-Node reader returning text **and** embedded images (pasted photos of handwriting); `.doc` text via `word-extractor`. Review page shows a download card for Word files instead of a broken embed. |
| Evaluation intermittently "not working" | Routes capped at 60 s while a full sheet takes ~60–190 s; Gemini overload failed many questions at once | `maxDuration = 300` on grading routes; sheets graded concurrently with per-sheet errors; Gemini helper retries two more rounds with back-off before giving up. |
| Student: no way to upload the problem statement | Feature missing | `POST /api/student/problem-statement` + "Upload problem (photo, PDF, Word)" button fills the text box for review. AI-guessed answers are deliberately not auto-filled. |
| Student: Word file option for solutions | Picker only allowed JPG/PNG/PDF | Accepts PDF, DOC/DOCX, JPG, PNG. |
| Mistake DNA not updated for confirmed (extract → analyse) submissions | Only one of two analysis paths recorded opportunities | Shared `recordMistakeOpportunity` used by both; counted once per submission and only when auto-graded. |
| Dashboard "Top mistake: Calculation Error 0%" with no errors | Top category chosen even with 0 errors | Requires at least one recorded error. |
| `/api/health` exposed user count | — | Removed; now reports `dbMode` and `fileStorage`. |

Verified locally on a production build with a libSQL database file (same adapter code path as Turso): problem read from an image, Word solution graded 10/10, dashboard/history/DNA/reports populated and still present after a server restart, Quick Check with a Word file of pasted handwriting photos evaluated (Q2 SymPy-verified), Word file served to the examiner, 9 MB photo compressed, 5 MB PDF blocked with a clear message. **Not verified:** Vercel Blob and Turso themselves (no credentials here).

Live after deploy of `187e179` (2026-12-08): build serving; protected pages redirect to login; new routes `/api/uploads`, `/api/student/problem-statement` reject anonymous calls (501/401); security headers intact. `/api/health` reports `dbMode: temporary-sqlite`, `fileStorage: temporary` — **persistence is not active until Turso and Vercel Blob are connected in the Vercel project.** Signed-in flows were not exercised on production (no production credentials used).

### Persistence activated (2026-12-08)
- Vercel Blob store (private) connected → `/api/health`: `fileStorage: vercel-blob`, `largeUploads: direct-to-blob`.
- Supabase Postgres (existing project, owner's choice) connected → `dbMode: postgres`. App tables are created by `prisma db push` on production builds inside the separate `error_detective` schema; other tables in that database are not touched (verified on a local Postgres with a decoy `public` table). Local development still uses SQLite.
- Full student + examiner flows re-run against a local Postgres build: all pass. Live: signed-out checks pass and login lookups reach Postgres. Signed-in flows on production still to be re-tested by the tester. Data created before this change lived in temporary storage and is not carried over; demo accounts are re-seeded.

## Pass 5 — full autonomous QA with the sample papers (2026-12-08/09)
Test data: the owner's 6-question probability question paper (PDF, 30 marks) and 3-page handwritten answer sheet (PDF). Live tests used only records titled/topic'd `QA-TEST …` on the demo accounts, deleted afterwards.

| Commit | Bug (how found) | Root cause | Fix | Regression test |
|---|---|---|---|---|
| `b9e1f0f` | Student analysis showed *"not auto-graded (Expected double-quoted property name in JSON at position 144…)"* (local UI run) | Gemini occasionally returns near-JSON (trailing comma / comment); `parseGeminiJson` did a bare `JSON.parse`, the answer fell back to manual review and the raw exception text was shown to the student | `repairJsonText` (string-aware: comments, trailing commas, surrounding prose) + one re-ask (`generateGeminiJson`); user-facing reasons via `userFacingAiFailureReason`; unreadable replies on question extraction → 502 with a friendly message | `gemini-json.test.ts` (6) |
| `b9e1f0f` | Student answered Q1 (a),(b) only but got 10/10 with rubric parts (a)–(d) (local UI run) | Uploading the whole question paper put all 6 questions into the problem box; rubric part labels (c),(d) came from other questions and the AI marked them MET | `missUnansweredParts`: a `Part (x)` criterion cannot be MET when the student labelled parts and never wrote (x); new "Which question did you solve?" picker on the student check page | `unanswered-parts.test.ts` (5) |
| `b9e1f0f` | Not-auto-graded answers showed a green "No physics or calculation errors detected" | Clean state did not consider `autoGraded` (and said "physics" for any subject) | Amber "could not be checked automatically" state; subject-neutral wording | — (UI) |
| `b3ab109` | Interactive transactions could exceed Prisma's 5 s default on the distant production DB (live latency measured: 1–2 s per query) | Prisma defaults (maxWait 2 s, timeout 5 s) | `TX_OPTIONS` (15 s / 60 s) on all 6 interactive transactions | — |
| `967115f` | Live "Submission failed" gave no clue | Generic message only | Response carries a non-sensitive `code` (Prisma code or error type) | `errorCode.test.ts` |
| `147ec19` | **Live: every student "Analyze Solution" failed with "Submission failed" (code P2024)** | Deadlock: one pooled connection per instance; the lazy seed-if-empty bootstrap started *inside* the route's first `$transaction` and needed a second connection | `$transaction` waits for bootstrap before opening (proxy in `withBootstrap`) | `bootstrapTransaction.test.ts` — fails without the fix, passes with it |
| `5b1b489` | Deleting a submission left its counts in Mistake DNA / Reports (live) | DELETE removed only the row | `reverseMistakeOpportunity` in the same transaction (never below zero; empty rows removed) | `mistakeTracking.test.ts` (2) + suite check Z1b |
| (this commit) | `/api/health` said `pythonEngineConfigured: true` while every live answer reported "Math verification engine unavailable" | Health checked only that the env var exists | `mathEngine: reachable / local-cli / unreachable / not-configured` (pings `/health`, 3 s) | — |
| (this commit) | `/api/health` (public) returned up to 300 chars of the raw DB error | — | Returns the error code only | — |
| (this commit) | Quick Check question boxes showed "rolled twice.Let A" | Single-line inputs drop line breaks | Line breaks joined with a space when filling | — |
| `1d456e5` | Live functions ran in `iad1` (US East); the Supabase database is in Mumbai | No region set in `vercel.json` | `regions: ["bom1"]` (owner-approved); routes 30–40 % faster, `x-vercel-id` `bom1::bom1` | live latency re-measured (TC-72) |
| `0f67835` | Could not tell database time from network time on live | — | `/api/health` sends `Server-Timing` (`db`, `math` durations only) | live check |
| `967115f` | SQLite bootstrap tests timed out at 5 s on a busy machine (flaky) | Real file I/O + argon2 | 30 s timeout for that file | — |

Not code bugs (configuration / product decisions — see `QA_AUDIT_REPORT.md` §17): Python verification engine unreachable from production; database queries still ~0.7 s each after moving functions to `bom1` (pooler region to check); grading variance between runs; Blob files not removed on delete.
