// Repeatable API QA suite (auth, roles, IDOR, validation, CRUD, uploads, AI grading, cleanup).
// Usage: node scripts/qa/api-suite.mjs <BASE_URL> <DIR with question.pdf + answers.pdf> [--ai] [--keep]
// Uses the seeded demo accounts, creates only "QA-TEST" records and deletes them at the end.
// Registers 3 "qa-test-*@example.test" accounts per run (there is no account-deletion API), so
// run it against a local/test database, not production. Registration is rate-limited to 10/h per IP.
import fs from "node:fs";
import path from "node:path";
const [BASE, DIR] = process.argv.slice(2);
const AI = process.argv.includes("--ai");
const results = [];
const check = (id, name, ok, info = "") => {
  results.push({ id, name, ok: !!ok, info });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} ${name}${info ? " — " + info : ""}`);
};
const file = (name, type, as) => new File([fs.readFileSync(path.join(DIR, name))], as ?? name, { type });
const txt = (name, body, type = "text/plain") => new File([body], name, { type });
async function req(method, url, cookie, body, extra = {}) {
  const headers = { ...(cookie ? { cookie } : {}) };
  let payload = body;
  if (body && !(body instanceof FormData) && typeof body !== "string") { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  if (typeof body === "string") headers["Content-Type"] = "application/json";
  const r = await fetch(BASE + url, { method, headers, body: payload, redirect: "manual", ...extra });
  const text = await r.text();
  let json = {}; try { json = JSON.parse(text); } catch {}
  return { s: r.status, d: json, h: r.headers, text };
}
async function login(email, password) {
  const r = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  return { s: r.status, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
}
const stamp = Date.now();
const created = { exams: [], submissions: [] };

// ---------- A. Public / anonymous ----------
let r = await req("GET", "/api/health");
check("A1", "health ok", r.s === 200 && r.d.status === "ok", `${r.s} db=${r.d.db} mode=${r.d.dbMode}`);
check("A2", "health does not leak secrets", !/postgres:\/\/|password|token=/i.test(r.text));
for (const p of ["/examiner/dashboard", "/student/dashboard", "/examiner/exams", "/student/history"]) {
  r = await req("GET", p);
  check("A3", `anon ${p} redirects to login`, [302, 307, 308].includes(r.s) && /\/login/.test(r.h.get("location") ?? ""), `${r.s} ${r.h.get("location")}`);
}
for (const [m, u] of [["GET", "/api/examiner/exams"], ["GET", "/api/examiner/dashboard"], ["GET", "/api/student/dashboard"], ["GET", "/api/student/submissions"], ["GET", "/api/settings"], ["POST", "/api/examiner/evaluate"], ["GET", "/api/auth/me"], ["POST", "/api/student/problem-statement"], ["GET", "/api/files/uploads/x.pdf"]]) {
  r = await req(m, u, null, m === "POST" ? {} : undefined);
  check("A4", `anon ${m} ${u} rejected`, r.s === 401 || r.s === 403, String(r.s));
}
for (const p of ["/", "/login", "/register"]) { r = await req("GET", p); check("A5", `public page ${p}`, r.s === 200, String(r.s)); }
r = await req("GET", "/");
check("A6", "security headers", r.h.get("x-content-type-options") === "nosniff" && !!r.h.get("x-frame-options") && !r.h.get("x-powered-by"));

// ---------- B. Registration validation ----------
r = await req("POST", "/api/auth/register", null, "{bad json");
check("B1", "register bad JSON -> 400", r.s === 400, String(r.s));
r = await req("POST", "/api/auth/register", null, {});
check("B2", "register empty -> 400", r.s === 400, String(r.s));
r = await req("POST", "/api/auth/register", null, { name: "QA-TEST", email: "not-an-email", password: "Password123", role: "STUDENT" });
check("B3", "register bad email -> 400", r.s === 400, String(r.s));
r = await req("POST", "/api/auth/register", null, { name: "QA-TEST", email: `qa-test-${stamp}@example.test`, password: "short", role: "STUDENT" });
check("B4", "register short password -> 400", r.s === 400, String(r.s));
r = await req("POST", "/api/auth/register", null, { name: "QA-TEST", email: `qa-test-${stamp}@example.test`, password: "Password123", role: "ADMIN" });
check("B5", "register role ADMIN rejected", r.s === 400, String(r.s));
r = await req("POST", "/api/auth/register", null, { name: "Q", email: `qa-test-${stamp}@example.test`, password: "Password123", role: "STUDENT" });
check("B6", "register 1-char name -> 400", r.s === 400, String(r.s));
r = await req("POST", "/api/auth/register", null, { name: "QA-TEST Student2", email: `qa-test-s-${stamp}@example.test`, password: "Password123", role: "STUDENT" });
check("B7", "register valid student", r.s === 200 || r.s === 201, `${r.s} ${r.d.error ?? ""}`);
const student2 = r.h.getSetCookie?.().map((c) => c.split(";")[0]).join("; ");
r = await req("POST", "/api/auth/register", null, { name: "QA-TEST Student2", email: `QA-TEST-S-${stamp}@example.test`, password: "Password123", role: "STUDENT" });
check("B8", "duplicate email (case-insensitive) -> 409", r.s === 409, `${r.s} ${r.d.error ?? ""}`);
r = await req("POST", "/api/auth/register", null, { name: "QA-TEST Examiner2", email: `qa-test-e-${stamp}@example.test`, password: "Password123", role: "EXAMINER" });
check("B9", "register valid examiner", r.s === 200 || r.s === 201, `${r.s} ${r.d.error ?? ""}`);
r = await req("POST", "/api/auth/register", null, { name: "<script>alert(1)</script>", email: `qa-test-x-${stamp}@example.test`, password: "Password123", role: "STUDENT", rollNumber: "x".repeat(41) });
check("B10", "over-long rollNumber -> 400", r.s === 400, String(r.s));

// ---------- C. Login / session ----------
r = await req("POST", "/api/auth/login", null, { email: "examiner@errordetective.edu", password: "wrong-password" });
check("C1", "wrong password -> 401 generic", r.s === 401 && /invalid email or password/i.test(r.d.error ?? ""), String(r.s));
r = await req("POST", "/api/auth/login", null, { email: `nobody-${stamp}@example.test`, password: "whatever1" });
check("C2", "unknown user -> same 401 message", r.s === 401 && /invalid email or password/i.test(r.d.error ?? ""), String(r.s));
r = await req("POST", "/api/auth/login", null, { email: "", password: "" });
check("C3", "empty login -> 400", r.s === 400, String(r.s));
const ex = await login("examiner@errordetective.edu", "Examiner@123");
const st = await login("student@errordetective.edu", "Student@123");
const ex2 = await login(`qa-test-e-${stamp}@example.test`, "Password123");
check("C4", "demo logins", ex.s === 200 && st.s === 200 && ex2.s === 200, `${ex.s} ${st.s} ${ex2.s}`);
const EX = ex.cookie, ST = st.cookie, EX2 = ex2.cookie;
r = await req("GET", "/api/auth/me", EX);
check("C5", "me returns examiner", r.s === 200 && (r.d.user?.role ?? r.d.role) === "EXAMINER", String(r.s));
check("C6", "me does not return password hash", !/passwordHash|\$argon2/.test(r.text));
r = await req("GET", "/api/auth/me", "ed_session=eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJ4Iiwicm9sZSI6IkVYQU1JTkVSIn0.forged");
check("C7", "forged JWT rejected", r.s === 401, String(r.s));
{ const tmp = await login(`qa-test-s-${stamp}@example.test`, "Password123");
  const out = await fetch(BASE + "/api/auth/logout", { method: "POST", headers: { cookie: tmp.cookie } });
  const cleared = out.headers.getSetCookie().some((c) => /ed_session=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(c));
  check("C8", "logout clears cookie", out.ok && cleared, String(out.status)); }
r = await req("GET", "/examiner/dashboard", ST);
check("C9", "student on examiner page redirected", [302, 307, 308].includes(r.s) && !/examiner/.test(r.h.get("location") ?? ""), `${r.s} ${r.h.get("location")}`);

// ---------- D. Role separation ----------
for (const u of ["/api/examiner/exams", "/api/examiner/dashboard", "/api/examiner/analytics"]) {
  r = await req("GET", u, ST); check("D1", `student -> ${u} 403`, r.s === 403, String(r.s));
}
for (const u of ["/api/student/dashboard", "/api/student/submissions", "/api/student/mistake-profile"]) {
  r = await req("GET", u, EX); check("D2", `examiner -> ${u} 403`, r.s === 403, String(r.s));
}

// ---------- E. Exams CRUD + validation ----------
const examBody = { title: `QA-TEST Exam ${stamp}`, subject: "Probability", totalMarks: 30, checkingMode: "BALANCED" };
for (const [name, b] of [["short title", { ...examBody, title: "ab" }], ["zero marks", { ...examBody, totalMarks: 0 }], ["negative marks", { ...examBody, totalMarks: -5 }], ["string marks", { ...examBody, totalMarks: "30" }], ["huge marks", { ...examBody, totalMarks: 100000 }], ["bad mode", { ...examBody, checkingMode: "LAZY" }], ["bad date", { ...examBody, examDate: "not-a-date" }]]) {
  r = await req("POST", "/api/examiner/exams", EX, b); check("E1", `create exam ${name} -> 400`, r.s === 400, String(r.s));
}
r = await req("POST", "/api/examiner/exams", EX, examBody);
const examId = r.d.exam?.id ?? r.d.id;
check("E2", "create exam", (r.s === 200 || r.s === 201) && examId, `${r.s}`);
if (examId) created.exams.push(examId);
r = await req("GET", "/api/examiner/exams", EX);
check("E3", "exam in list", r.s === 200 && JSON.stringify(r.d).includes(examId));
r = await req("GET", "/api/examiner/exams", EX2);
check("E4", "other examiner list excludes exam", r.s === 200 && !JSON.stringify(r.d).includes(examId));
r = await req("GET", `/api/examiner/exams/${examId}`, EX2);
check("E5", "IDOR: other examiner GET exam -> 404", r.s === 404, String(r.s));
r = await req("PATCH", `/api/examiner/exams/${examId}`, EX2, { title: "QA-TEST hijack" });
check("E6", "IDOR: other examiner PATCH -> 404", r.s === 404, String(r.s));
r = await req("DELETE", `/api/examiner/exams/${examId}`, EX2);
check("E7", "IDOR: other examiner DELETE -> 404", r.s === 404, String(r.s));
r = await req("PATCH", `/api/examiner/exams/${examId}`, EX, { status: "BOGUS" });
check("E8", "PATCH invalid status -> 400", r.s === 400, String(r.s));
r = await req("PATCH", `/api/examiner/exams/${examId}`, EX, { description: "QA-TEST description", status: "ACTIVE" });
check("E9", "PATCH valid", r.s === 200, `${r.s} ${r.d.error ?? ""}`);
r = await req("GET", `/api/examiner/exams/does-not-exist`, EX);
check("E10", "unknown exam -> 404", r.s === 404, String(r.s));
r = await req("GET", `/api/examiner/exams/${examId}`, EX);
const students = r.d.students ?? [];
check("E11", "exam detail + students", r.s === 200 && r.d.exam?.id === examId, `students=${students.length}`);
const demoStudentId = students.find((s) => s.user?.email === "student@errordetective.edu")?.id;

// ---------- F. Questions ----------
const qBase = { examId, questionNumber: 1, questionText: "QA-TEST question one text", maximumMarks: 5 };
for (const [name, b] of [["short text", { ...qBase, questionText: "abc" }], ["zero marks", { ...qBase, maximumMarks: 0 }], ["q number 0", { ...qBase, questionNumber: 0 }], ["no examId", { ...qBase, examId: "" }]]) {
  r = await req("POST", "/api/examiner/questions", EX, b); check("F1", `create question ${name} -> 400`, r.s === 400, String(r.s));
}
r = await req("POST", "/api/examiner/questions", EX2, qBase);
check("F2", "IDOR: other examiner add question -> 404/403", r.s === 404 || r.s === 403, String(r.s));
r = await req("POST", "/api/examiner/questions", EX, qBase);
const q1 = r.d.question?.id ?? r.d.id;
check("F3", "create question", (r.s === 200 || r.s === 201) && q1, String(r.s));
r = await req("POST", "/api/examiner/questions", EX, qBase);
check("F4", "duplicate question number rejected", r.s === 400 || r.s === 409, String(r.s));
r = await req("PATCH", "/api/examiner/questions", EX, { questionId: q1, maximumMarks: 6 });
check("F5", "patch question", r.s === 200, String(r.s));
r = await req("PATCH", "/api/examiner/questions", EX2, { questionId: q1, maximumMarks: 1 });
check("F6", "IDOR: other examiner patch question -> 404", r.s === 404 || r.s === 403, String(r.s));
r = await req("DELETE", `/api/examiner/questions?questionId=${q1}`, EX2);
check("F7", "IDOR: other examiner delete question -> 404", r.s === 404 || r.s === 403, String(r.s));
r = await req("PUT", "/api/examiner/questions", EX, { examId, questions: [] });
check("F8", "batch empty -> 400", r.s === 400, String(r.s));
r = await req("DELETE", `/api/examiner/questions?questionId=${q1}`, EX);
check("F9", "delete question", r.s === 200, String(r.s));

// ---------- G. Upload validation ----------
r = await req("POST", "/api/examiner/questions", EX, { ...qBase, questionNumber: 99 });
const qTmp = r.d.question?.id ?? r.d.id;
let f = new FormData(); f.append("examId", examId);
r = await req("POST", "/api/examiner/bulk-upload", EX, f);
check("G1", "bulk upload without files -> 400", r.s === 400, String(r.s));
f = new FormData(); f.append("examId", examId); f.append("files", txt("QA-TEST.txt", "hello"));
r = await req("POST", "/api/examiner/bulk-upload", EX, f);
check("G2", "bulk upload .txt rejected", r.s === 400, `${r.s} ${r.d.error ?? ""}`);
f = new FormData(); f.append("examId", examId); f.append("files", txt("fake.pdf", "not really a pdf", "application/pdf"));
r = await req("POST", "/api/examiner/bulk-upload", EX, f);
check("G3", "fake PDF (bad magic bytes) rejected", r.s === 400, `${r.s} ${r.d.error ?? ""}`);
f = new FormData(); f.append("examId", examId); f.append("files", file("answers.pdf", "application/pdf"));
r = await req("POST", "/api/examiner/bulk-upload", EX2, f);
check("G4", "IDOR: other examiner upload to exam -> 404", r.s === 404, String(r.s));
f = new FormData(); f.append("examId", examId); f.append("checkingMode", "NOPE"); f.append("files", file("answers.pdf", "application/pdf"));
r = await req("POST", "/api/examiner/bulk-upload", EX, f);
check("G5", "bulk upload bad mode -> 400", r.s === 400, String(r.s));
f = new FormData(); f.append("topic", "QA-TEST"); f.append("problemStatement", "QA-TEST find P(A or B)"); f.append("file", txt("fake.png", "not an image", "image/png"));
r = await req("POST", "/api/student/submissions", ST, f);
check("G5b", "student fake PNG rejected", r.s === 400, `${r.s} ${r.d.error ?? ""}`);
await req("DELETE", `/api/examiner/questions?questionId=${qTmp}`, EX);
f = new FormData(); f.append("file", txt("x.txt", "hi"));
r = await req("POST", "/api/student/problem-statement", ST, f);
check("G6", "problem-statement .txt rejected", r.s === 400, `${r.s} ${r.d.error ?? ""}`);
f = new FormData(); f.append("topic", "QA-TEST"); f.append("problemStatement", "abc"); f.append("file", file("answers.pdf", "application/pdf"));
r = await req("POST", "/api/student/submissions", ST, f);
check("G7", "submission problem too short -> 400", r.s === 400, String(r.s));
f = new FormData(); f.append("topic", "QA-TEST"); f.append("problemStatement", "QA-TEST find P(A or B)");
r = await req("POST", "/api/student/submissions", ST, f);
check("G8", "submission without file -> 400", r.s === 400, String(r.s));
r = await req("POST", "/api/uploads", EX, { type: "blob.generate-client-token", payload: { pathname: "incoming/other-user/x.pdf", clientPayload: null, multipart: false } });
check("G9", "direct upload to another user's prefix refused", r.s >= 400, `${r.s} ${r.d.error ?? ""}`);

// ---------- H. Evaluate validation ----------
r = await req("POST", "/api/examiner/evaluate", EX, {});
check("H1", "evaluate without id -> 400", r.s === 400, String(r.s));
r = await req("POST", "/api/examiner/evaluate", EX, { answerSheetId: "nope" });
check("H2", "evaluate unknown id -> 404", r.s === 404, String(r.s));
r = await req("POST", "/api/examiner/approve", EX, { evaluationId: "nope", adjustedMarks: 1 });
check("H3", "approve unknown -> 404", r.s === 404, String(r.s));
r = await req("POST", "/api/examiner/approve", EX, { evaluationId: "x", adjustedMarks: "five" });
check("H4", "approve non-numeric marks -> 400", r.s === 400, String(r.s));
r = await req("POST", "/api/examiner/page-mapping", EX, { questionAnswerId: "x", pageNumber: 0 });
check("H5", "page-mapping page 0 -> 400", r.s === 400, String(r.s));
r = await req("GET", "/api/files/..%2F..%2F.env", EX);
check("H6", "file path traversal refused", r.s >= 400 && !/AUTH_SECRET|DATABASE_URL/.test(r.text), String(r.s));

// ---------- I. Settings ----------
r = await req("GET", "/api/settings", ST);
const before = r.d;
check("I1", "student settings GET", r.s === 200, String(r.s));
r = await req("PATCH", "/api/settings", ST, { preferredMode: "SUPER" });
check("I2", "settings invalid mode -> 400", r.s === 400, String(r.s));
r = await req("PATCH", "/api/settings", ST, { targetSubject: "x" });
check("I3", "settings 1-char subject -> 400", r.s === 400, String(r.s));
r = await req("PATCH", "/api/settings", ST, { role: "EXAMINER", email: "hacked@example.test" });
r = await req("GET", "/api/auth/me", ST);
check("I4", "settings cannot change role/email (mass assignment)", (r.d.user?.role ?? r.d.role) === "STUDENT" && !JSON.stringify(r.d).includes("hacked@"), "");
void before;

// ---------- J. Dashboards / analytics ----------
for (const [u, c] of [["/api/examiner/dashboard", EX], ["/api/examiner/analytics", EX], ["/api/student/dashboard", ST], ["/api/student/mistake-profile", ST], ["/api/student/practice", ST], ["/api/student/submissions", ST]]) {
  r = await req("GET", u, c); check("J1", `GET ${u}`, r.s === 200, String(r.s));
}
r = await req("GET", "/api/examiner/dashboard", EX2);
check("J2", "new examiner dashboard has no foreign data", r.s === 200 && !JSON.stringify(r.d).includes(examId), String(r.s));

// ---------- K. AI flows with the sample papers ----------
const dnaBefore = JSON.stringify((await req("GET", "/api/student/mistake-profile", ST)).d.distribution);
if (AI) {
  const t0 = Date.now(); const el = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;
  f = new FormData(); f.append("file", file("question.pdf", "application/pdf"));
  r = await req("POST", "/api/examiner/extract-questions", EX, f);
  const qs = r.d.questions ?? [];
  check("K1", "extract questions from sample question paper", r.s === 200 && qs.length > 0, `${el()} ${r.s} n=${qs.length} marks=${qs.map((q) => q.maximumMarks).join(",")}`);
  fs.writeFileSync(path.join(DIR, "extracted.json"), JSON.stringify(qs, null, 1));
  r = await req("PUT", "/api/examiner/questions", EX, { examId, questions: qs.map((q, i) => ({ questionNumber: q.questionNumber ?? i + 1, questionText: q.questionText, maximumMarks: q.maximumMarks ?? 5, expectedAnswer: q.expectedAnswer ?? "", expectedFormula: q.expectedFormula ?? "", topic: q.topic ?? "General" })) });
  check("K2", "save extracted questions (batch)", r.s === 200 || r.s === 201, `${r.s} ${r.d.error ?? ""}`);
  f = new FormData(); f.append("examId", examId); if (demoStudentId) f.append("studentId", demoStudentId); f.append("files", file("answers.pdf", "application/pdf"));
  r = await req("POST", "/api/examiner/bulk-upload", EX, f);
  const sheetId = r.d.answerSheets?.[0]?.id ?? r.d.results?.[0]?.answerSheetId ?? r.d.sheets?.[0]?.id;
  check("K3", "upload + evaluate sample answer sheet", (r.s === 200 || r.s === 201) && sheetId, `${el()} ${r.s} ${r.d.error ?? JSON.stringify(r.d).slice(0, 200)}`);
  if (sheetId) {
    r = await req("GET", `/api/examiner/evaluation/${sheetId}`, EX);
    const sheet = r.d.answerSheet ?? r.d.sheet ?? r.d;
    const qa = sheet.questionAnswers ?? [];
    const total = qa.reduce((a, q) => a + (q.evaluationResult?.aiAwardedMarks ?? 0), 0);
    check("K4", "evaluation detail has per-question results", r.s === 200 && qa.length > 0 && qa.every((q) => q.evaluationResult), `status=${sheet.status} total=${total} ` + qa.map((q) => `Q${q.question?.questionNumber}:p${q.pageNumber}:${q.evaluationResult?.aiAwardedMarks}/${q.question?.maximumMarks}${q.evaluationResult?.requiresManualReview ? "R" : ""}`).join(" "));
    fs.writeFileSync(path.join(DIR, "evaluation.json"), JSON.stringify(sheet, null, 1));
    r = await req("GET", `/api/examiner/evaluation/${sheetId}`, EX2);
    check("K5", "IDOR: other examiner evaluation -> 404", r.s === 404, String(r.s));
    r = await req("POST", "/api/examiner/evaluate", EX2, { answerSheetId: sheetId });
    check("K6", "IDOR: other examiner re-evaluate -> 404", r.s === 404, String(r.s));
    const fr = await fetch(BASE + "/api/files/" + sheet.filePath, { headers: { cookie: EX } });
    check("K7", "examiner can open answer sheet file", fr.status === 200 && /pdf/.test(fr.headers.get("content-type") ?? ""), `${fr.status} ${fr.headers.get("content-type")}`);
    const fr2 = await fetch(BASE + "/api/files/" + sheet.filePath, { headers: { cookie: EX2 } });
    check("K8", "IDOR: other examiner cannot open file", fr2.status === 403 || fr2.status === 404, String(fr2.status));
    const first = qa[0];
    if (first?.evaluationResult) {
      const max = first.evaluationResult.maximumMarks;
      r = await req("POST", "/api/examiner/approve", EX, { evaluationId: first.evaluationResult.id, adjustedMarks: max + 1 });
      check("K9", "approve marks above max -> 400", r.s === 400, String(r.s));
      r = await req("POST", "/api/examiner/approve", EX, { evaluationId: first.evaluationResult.id, adjustedMarks: -1 });
      check("K10", "approve negative marks (no negative marking) -> 400", r.s === 400, String(r.s));
      r = await req("POST", "/api/examiner/approve", EX2, { evaluationId: first.evaluationResult.id, adjustedMarks: 0 });
      check("K11", "IDOR: other examiner approve -> 404", r.s === 404, String(r.s));
      r = await req("POST", "/api/examiner/page-mapping", EX2, { questionAnswerId: first.id, pageNumber: 1 });
      check("K12", "IDOR: other examiner page-mapping -> 404", r.s === 404, String(r.s));
      r = await req("POST", "/api/examiner/page-mapping", EX, { questionAnswerId: first.id, pageNumber: 1 });
      check("K13", "page-mapping valid", r.s === 200, `${r.s} ${r.d.error ?? ""}`);
      r = await req("POST", "/api/examiner/page-mapping", EX, { questionAnswerId: first.id, pageNumber: 400 });
      check("K14", "page-mapping beyond page count clamped to last page", r.s === 200 && r.d.questionAnswer?.pageNumber === sheet.pageCount, `${r.s} stored=${r.d.questionAnswer?.pageNumber} pageCount=${sheet.pageCount}`);
      r = await req("POST", "/api/examiner/approve", EX, { evaluationId: first.evaluationResult.id, adjustedMarks: max, comment: "QA-TEST approve" });
      check("K15", "approve within range", r.s === 200, `${r.s} ${r.d.error ?? ""}`);
      r = await req("GET", `/api/examiner/exams/${examId}`, EX);
      const qaAfter = r.d.exam?.answerSheets?.[0]?.questionAnswers?.find((x) => x.id === first.id);
      check("K16", "approved marks persisted", qaAfter?.evaluationResult?.examinerAdjustedMarks === max, String(qaAfter?.evaluationResult?.examinerAdjustedMarks));
    }
  }
  // Student: own submission with the sample answer sheet
  f = new FormData(); f.append("topic", "QA-TEST Probability"); f.append("checkingMode", "BALANCED"); f.append("action", "analyze");
  f.append("problemStatement", (qs[0]?.questionText ?? "QA-TEST: Find P(A ∪ B)").slice(0, 3900));
  f.append("file", file("answers.pdf", "application/pdf"));
  r = await req("POST", "/api/student/submissions", ST, f);
  const sub = r.d.submission;
  if (sub?.id) created.submissions.push(sub.id);
  check("K17", "student submission (sample answer PDF)", (r.s === 200 || r.s === 201) && sub?.id, `${el()} ${r.s} ${r.d.error ?? `status=${sub?.status} ${sub?.evaluationResult?.aiAwardedMarks}/${sub?.evaluationResult?.maximumMarks}`}`);
  if (sub?.id) {
    r = await req("GET", "/api/student/dashboard", ST);
    check("K18", "dashboard shows new submission", r.d.recentSubmissions?.some((s) => s.id === sub.id), "");
    r = await req("GET", "/api/student/submissions", ST);
    check("K19", "history shows new submission", JSON.stringify(r.d).includes(sub.id));
    const s2 = await login(`qa-test-s-${stamp}@example.test`, "Password123");
    r = await req("GET", `/api/student/submissions/${sub.id}`, s2.cookie);
    check("K20", "IDOR: other student GET submission -> 404", r.s === 404, String(r.s));
    r = await req("DELETE", `/api/student/submissions/${sub.id}`, s2.cookie);
    check("K21", "IDOR: other student DELETE -> 404", r.s === 404, String(r.s));
    const fr = await fetch(BASE + "/api/files/" + sub.imagePath, { headers: { cookie: s2.cookie } });
    check("K22", "IDOR: other student cannot open file", fr.status === 403 || fr.status === 404, String(fr.status));
    const fr3 = await fetch(BASE + "/api/files/" + sub.imagePath, { headers: { cookie: EX } });
    check("K23", "examiner cannot open student's private practice file", fr3.status === 403 || fr3.status === 404, String(fr3.status));
  }
  void student2;
}

// ---------- Z. Cleanup (own QA-TEST records only) ----------
for (const id of created.submissions) { r = await req("DELETE", `/api/student/submissions/${id}`, ST); check("Z1", "delete QA-TEST submission", r.s === 200, String(r.s)); }
if (created.submissions.length) {
  r = await req("GET", "/api/student/mistake-profile", ST);
  check("Z1b", "Mistake DNA back to its previous state after deleting QA-TEST submissions", JSON.stringify(r.d.distribution) === dnaBefore, "");
}
for (const id of created.exams) {
  if (process.argv.includes("--keep")) break;
  r = await req("DELETE", `/api/examiner/exams/${id}`, EX); check("Z2", "delete QA-TEST exam", r.s === 200, String(r.s));
  r = await req("GET", `/api/examiner/exams/${id}`, EX); check("Z3", "deleted exam gone", r.s === 404, String(r.s));
}
const failed = results.filter((x) => !x.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
for (const x of failed) console.log("FAILED:", x.id, x.name, x.info);
fs.writeFileSync(path.join(DIR, `results-${AI ? "ai" : "fast"}.json`), JSON.stringify(results, null, 1));
