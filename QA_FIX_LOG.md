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
