# QA Test Cases

Env: **LIVE** = https://examchecker.vercel.app (baseline before deploy, re-tested after deploy of `971e5f1` on 2026-12-07) · **LOCAL** = local production build (`next build && next start`) or dev server · **UNIT** = automated tests.

| ID | Feature | Scenario | Test data | Expected | Actual | Status | Sev |
|---|---|---|---|---|---|---|---|
| TC-01 | Pages | All public & app pages respond | 18 routes | 200 | 200 (TTFB 54–571 ms) | PASS | — |
| TC-02 | Pages | Unknown route | `/does-not-exist` | 404 | 404 | PASS | — |
| TC-03 | Auth | Valid examiner login | demo examiner | 200 + HttpOnly Secure cookie | 200, cookie flags correct | PASS | — |
| TC-04 | Auth | Wrong password | demo email + wrong pw | 401 generic message | 401 "Invalid email or password" | PASS | — |
| TC-05 | Auth | Empty / malformed credentials | `""`, `' OR 1=1 --@x.com` | 400 | 400 | PASS | — |
| TC-06 | Auth | Brute force (10 wrong passwords) | same account | 429 after limit | LIVE before: all 401 → LIVE after deploy: 401×8 then 429, Retry-After 898 s | FAIL → PASS | P1 |
| TC-07 | Authz | Anonymous API access | 9 examiner/student/file APIs | 401 | 401 | PASS | — |
| TC-08 | Authz | Student calls examiner APIs | student cookie | 403 | 403 | PASS | — |
| TC-09 | Authz | Examiner calls student APIs | examiner cookie | 403 | 403 | PASS | — |
| TC-10 | Authz | Anonymous opens `/examiner/dashboard` | no cookie | redirect to login | LIVE before: 200 (empty shell) → LIVE after: 307 `/login?next=…` on all 13 protected pages | FAIL → PASS | P2 |
| TC-11 | Authz | Forged session cookie | `ed_session=garbage` | redirect + cookie cleared | LIVE: 307, cookie cleared | PASS | — |
| TC-12 | Authz | Student opens examiner page | student cookie | redirect to student dashboard | LIVE: 307 `/student/dashboard` | PASS | — |
| TC-13 | Auth | Return to requested page after login | `/login?next=/examiner/evaluation/…` | lands on evaluation page | lands on evaluation page (LOCAL prod build) | PASS | — |
| TC-14 | Security | Path traversal via file API | `/api/files/../../etc/passwd` | blocked | 403 | PASS | — |
| TC-15 | Security | Security headers | `/` | nosniff, frame, referrer, CSP | LIVE before: only HSTS → LIVE after: all present, no X-Powered-By | FAIL → PASS | P2 |
| TC-16 | Security | Examiner reads other examiner's file | foreign file path | 403 | 403 (code + fixed IDOR) | PASS | P1 |
| TC-17 | Exam | Extract questions from question-paper PDF | 6-question probability paper | 6 questions, marks 5/5/4/6/6/4 | exactly that, total 30 | PASS | — |
| TC-18 | Exam | Create exam + save extracted questions | above | 201, rubrics sum to marks | 201; sums exact | PASS | — |
| TC-19 | Upload | Upload 3-page PDF answer sheet | handwritten sheet | 201, pageCount 3 | 201, pageCount 3 | PASS | — |
| TC-20 | AI eval | Evaluate full sheet | above | all 6 graded | 200 in 64 s | PASS | — |
| TC-21 | AI eval | Question→page mapping | above | each question on its real page | Q1–3 p3, Q4–5 p2, Q6 p1 (stable across 3 runs) | PASS | — |
| TC-22 | AI eval | Correct multi-part answer gets full marks | Q2 (a)(b)(c) | 5/5, SymPy verified | first run 1.75/5 (truncated OCR) → 5/5 VERIFIED | FAIL → PASS | P1 |
| TC-23 | AI eval | Rubric totals | Q6 (4 marks, 4 parts) | max 4 | 4.25 → 4 | FAIL → PASS | P1 |
| TC-24 | AI eval | Equivalent forms accepted | 0.375 vs 3/8, 25% vs 1/4, 56/380 ≈ 0.1474 vs 14/95 | verified | verified | PASS (UNIT) | — |
| TC-25 | AI eval | Wrong part detected precisely | (b) 0.4 vs 0.5 | only (b) fails | only (b) fails | PASS (UNIT) | — |
| TC-26 | AI eval | Intermediate value is not the answer | `a = 10/2 = 10` vs 5 | MISMATCH | was VERIFIED → MISMATCH | FAIL → PASS | P1 |
| TC-27 | AI eval | Separate sentences not chained | Bayes posterior line | arithmetic OK | was inconsistent → OK | FAIL → PASS | P2 |
| TC-28 | AI eval | Hallucinated deductions removed when all parts verified | synthetic LLM output | full marks, 0 errors | full marks | PASS (UNIT) | — |
| TC-29 | AI eval | High-severity reasoning error kept for examiner | synthetic | not overridden, flagged | as expected | PASS (UNIT) | — |
| TC-30 | AI eval | Verifier unavailable | engine down | no auto "verified" | status UNAVAILABLE + review flag | PASS (UNIT) | — |
| TC-31 | AI eval | No API key | key unset | no fake data, "Needs marking" | as expected | PASS (code) | — |
| TC-32 | Modes | STRICT / BALANCED / LENIENT differ | same evidence | 5 / 7 / 8 | 5 / 7 / 8 | PASS (UNIT) | — |
| TC-33 | Review UI | Panels follow selected question | click Q1/Q2/Q3 | steps, criteria, errors, marks, PDF page switch | all switch; PDF `#page=` follows | PASS | — |
| TC-34 | Review UI | Clean state | full-marks question | green "No errors detected" | shown | PASS | — |
| TC-35 | Review UI | Withheld marks without error | partial marks, no errors | no green box | amber note shown | PASS | P2 |
| TC-36 | Review UI | Part label "(c)" | Manrope font | "(c)" | rendered "©" → fixed | FAIL → PASS | P3 |
| TC-37 | Review UI | Marks input validation | empty / >max | blocked with message | blocked | PASS | — |
| TC-38 | Responsive | 375 px examiner pages | 7 pages | no horizontal overflow | none | PASS | — |
| TC-39 | Responsive | 320/430/768/1024/1366/1920 px | — | — | — | NOT TESTED | — |
| TC-40 | Student | Submit solution & analysis | — | — | — | NOT TESTED (live write) | — |
| TC-41 | AI eval | Blank / irrelevant / poor handwriting / diagram answers | — | — | no sample sheets | BLOCKED | — |
| TC-42 | Perf | Core Web Vitals | — | — | — | NOT TESTED | — |
| TC-43 | Data | Persistence across cold starts on Vercel | — | data persists | ephemeral /tmp SQLite | FAIL (BLOCKED: needs hosted DB) | P1 |
| TC-44 | Build | Type-check / lint / build | — | clean | working tree had 4 TS errors → fixed; lint clean; build OK | FAIL → PASS | P0 (deploy blocker) |
