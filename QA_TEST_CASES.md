# QA Test Cases

Env: **LIVE** = https://examchecker.vercel.app (baseline before deploy, re-tested after deploy of `971e5f1` on 2026-12-07; Pass 5 on 2026-12-08/09 up to `5b1b489`) · **LOCAL** = local production build (`next build && next start`) or dev server · **UNIT** = automated tests.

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
| TC-40 | Student | Submit solution & analysis | sample answer PDF + Q1 text | analysed, stored, visible on dashboard/history/DNA/reports | LIVE before `147ec19`: "Submission failed" (P2024) → after: analysed in 27 s, 10/10, dashboard/history/DNA/reports updated, file served | FAIL → PASS | P0 |
| TC-41 | AI eval | Blank / irrelevant / poor handwriting / diagram answers | — | — | no sample sheets | BLOCKED | — |
| TC-42 | Perf | Core Web Vitals | — | — | — | NOT TESTED | — |
| TC-43 | Data | Persistence across cold starts on Vercel | — | data persists | Supabase Postgres + Vercel Blob connected; records and files visible across requests/instances | FAIL → PASS | P1 |
| TC-44 | Build | Type-check / lint / build | — | clean | working tree had 4 TS errors → fixed; lint clean; build OK | FAIL → PASS | P0 (deploy blocker) |

## Pass 5 (2026-12-08/09) — automated suite `scripts/qa/api-suite.mjs` + browser runs

Run: `node scripts/qa/api-suite.mjs http://localhost:3100 <dir> --ai` (dir holds `question.pdf`, `answers.pdf`). Final local run: **127/127 PASS**. Rows below group the suite's checks; LIVE rows were run in the browser with the demo accounts.

| ID | Feature | Scenario | Expected | Actual | Env | Status |
|---|---|---|---|---|---|---|
| TC-45 | Health | `/api/health` ok, no secrets in body | 200, no URLs/passwords | ok; DB error now code-only | LOCAL, LIVE | PASS |
| TC-46 | Guard | 4 protected pages signed out | 307 → /login | 307 → /login | LOCAL, LIVE | PASS |
| TC-47 | Guard | 9 protected APIs signed out | 401 | 401 (GET `/api/uploads` returns only `{enabled}` by design) | LOCAL, LIVE | PASS |
| TC-48 | Register | bad JSON, empty, bad email, short password, role ADMIN, 1-char name, 41-char roll no. | 400 | 400 | LOCAL (+LIVE invalid case) | PASS |
| TC-49 | Register | valid student/examiner; duplicate email in other case | 201; 409 | 201; 409 | LOCAL | PASS |
| TC-50 | Register | 11th registration in an hour | 429 | 429 | LOCAL | PASS |
| TC-51 | Login | wrong password / unknown user | identical generic 401 | identical | LOCAL, LIVE | PASS |
| TC-52 | Session | forged JWT; logout clears cookie; `/me` hides hash | 401; cleared; no hash | as expected | LOCAL | PASS |
| TC-53 | Roles | student → 3 examiner APIs; examiner → 3 student APIs | 403 | 403 | LOCAL | PASS |
| TC-54 | Exams | 7 invalid create payloads (short title, 0/negative/string/huge marks, bad mode, bad date) | 400 | 400 | LOCAL | PASS |
| TC-55 | Exams | create, list, patch, invalid status, unknown id, delete | 201/200/400/404/200 | as expected | LOCAL, LIVE (create via UI, delete) | PASS |
| TC-56 | IDOR | 2nd examiner GET/PATCH/DELETE exam, add/patch/delete question, upload to exam, view evaluation, re-evaluate, approve, page-map, open file | 404/403 | 404/403 everywhere | LOCAL | PASS |
| TC-57 | Questions | 4 invalid payloads, duplicate number, empty batch | 400/409 | 400/409 | LOCAL | PASS |
| TC-58 | Uploads | no file, `.txt`, fake PDF/PNG (magic bytes), bad mode, direct upload to another user's prefix | 400 / refused | 400 / refused | LOCAL | PASS |
| TC-59 | Settings | invalid mode, 1-char subject; role/email mass-assignment | 400; ignored | 400; ignored | LOCAL | PASS |
| TC-60 | Extraction | sample question paper → questions | 6 questions, 5/5/4/6/6/4 = 30 | as expected (6 s local, 26–37 s live) | LOCAL, LIVE | PASS |
| TC-61 | Evaluation | sample answer sheet via exam upload | evaluated, per-question marks, pages mapped | 27.5–28.75/30 across runs; pages p1–p3 | LOCAL, LIVE (81 s) | PASS (variance noted) |
| TC-62 | Review | approve above max / negative / valid; remap page; persisted | 400/400/200/200; stored | as expected | LOCAL, LIVE | PASS |
| TC-63 | Review | page beyond page count | clamped to last page | clamped | LOCAL | PASS |
| TC-64 | Files | examiner opens own sheet; other examiner / other student / examiner on student file | 200 PDF; 403 | as expected | LOCAL (+LIVE own) | PASS |
| TC-65 | Quick Check | question PDF auto-fills 6 Qs/30 marks; answer PDF graded | no 413; evaluated | 27.25/30 in 96 s | LIVE | PASS |
| TC-66 | Student | problem statement from PDF; multi-question picker | 6 options; chosen Q fills box | as expected | LOCAL, LIVE | PASS (new) |
| TC-67 | Student | only Q1 solved but 4-part rubric | unanswered parts get 0 | (c),(d) = 0 → 5.5/10 | LOCAL + unit | FAIL → PASS |
| TC-68 | Student | malformed AI JSON | repaired or re-asked; no raw error shown | unit-tested; raw error no longer reachable | UNIT | FAIL → PASS |
| TC-69 | Student | delete submission | gone from history/dashboard; DNA counts reversed | reversed (suite Z1b; live after `5b1b489`) | LOCAL, LIVE | FAIL → PASS |
| TC-70 | Responsive | 23 pages × 1920/1440/1024/768/430/390/375 | no horizontal overflow, no page errors | 161/161 clean (local prod build, same build as live) | LOCAL | PASS |
| TC-71 | Verification | SymPy engine on production | reachable | "Math verification engine unavailable" on every live answer → all flagged for review | LIVE | FAIL (configuration) |
| TC-72 | Performance | live API latency | < 1 s | Before (`iad1`): `/api/auth/me` 0.3 s; DB routes 1.2–6.5 s. After `bom1` (`1d456e5`): `/api/auth/me` 0.08 s; health 0.75 s (DB 0.66–0.74 s per query); settings 1.3–1.5 s; dashboard 2.1 s | LIVE | FAIL (configuration — DB still far, see audit §17 B) |
| TC-73 | Consistency | same sheet graded repeatedly | same marks | totals 27.25–28.75; Q1 2.5–5, Q5 3.25–6 | LOCAL, LIVE | FAIL (open) |
