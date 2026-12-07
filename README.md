<div align="center">

<img src="public/images/thumbnail.jpg" alt="Error Detective — AI Physics Diagnostics & Transparent Exam Grading" width="100%" />

<br/>

### Pinpoint the exact step where physics reasoning breaks down.

**Handwriting OCR + Independent SymPy & Pint Proof + Deterministic Rubric Scoring**

<br/>

![Next.js](https://img.shields.io/badge/Next.js_16.5-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript_5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma_6-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
<br/>
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![SymPy](https://img.shields.io/badge/SymPy-3B5526?style=for-the-badge&logo=sympy&logoColor=white)
![OpenCV](https://img.shields.io/badge/OpenCV-5C3EE8?style=for-the-badge&logo=opencv&logoColor=white)
![Gemini 2.5](https://img.shields.io/badge/Gemini_2.5_Flash-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)
![Vitest + Pytest](https://img.shields.io/badge/Tests-30_Passing-21865B?style=for-the-badge)
![License: MIT](https://img.shields.io/badge/License-MIT-F59F0A?style=for-the-badge)

<br/>

[**Highlights**](#-highlights) · [**Screenshots**](#-screenshots) · [**Verification Pipeline**](#-5-stage-fail-closed-pipeline) · [**Checking Modes**](#-checking-modes--mistake-dna) · [**Architecture**](#-architecture) · [**Quick Start**](#-quick-start) · [**Tests**](#-tests)

</div>

---

> [!NOTE]
> **Why Error Detective?** Generic AI graders hallucinate partial credit, penalize alternative valid methods, and punish students twice for a single upstream slip. **Error Detective separates extraction, mathematical proof, and scoring**: Vision AI reads the handwriting, **SymPy + Pint** independently prove algebraic and dimensional equivalence, and a **deterministic TypeScript scoring engine** awards marks under an examiner-approved rubric.

---

## ✨ Highlights

<table>
<tr>
<td width="50%" valign="top">

### 🎓 Student Learning Lab (`/student`)
- **Handwritten Check (`/student/check`):** Upload JPG, PNG, or PDF workings; OpenCV deskews and enhances contrast before Gemini transcribes numbered LaTeX steps with bounding boxes.
- **3-Column Diagnostics (`/student/analysis/[id]`):** Inspect the original scan alongside extracted KaTeX equations and step-by-step SymPy/Pint proof verdicts.
- **Mistake DNA (`/student/mistake-profile`):** Tracks error rates **normalized by opportunities** across all 7 physics error categories and accuracy progression over time.
- **Targeted Practice (`/student/practice`):** Recommends drills matched to your highest-frequency mistake category, complete with guided hints.

</td>
<td width="50%" valign="top">

### 🧑‍🏫 Examiner Suite (`/examiner`)
- **Exam & Rubric Builder (`/examiner/exams`):** Define question-wise criteria (`Formula`, `Substitution`, `Calculation`, `Final Answer`, `Units`, `Explanation`), tolerances, negative marking, and alternative methods.
- **Multi-Page Sheet Ingestion (`/examiner/exams/[id]/upload`):** Bulk or single answer sheet upload with automatic page & bounding-box mapping and persistent examiner page overrides.
- **3 Checking Policies:** Switch seamlessly between **Strict**, **Balanced** *(default)*, and **Lenient** without writing custom grading logic.
- **Human Approval Gate (`/examiner/evaluation/[id]`):** `aiAwardedMarks` is **never overwritten** — examiner adjustments and approvals write immutable `AuditLog` entries.

</td>
</tr>
</table>

---

## 📸 Screenshots

<table>
<tr>
<td width="50%">
  <img src="public/images/gallery/01-landing.png" alt="Error Detective landing page with live step-by-step diagnostic preview" />
  <p align="center"><b>Landing &amp; Live Diagnostic Preview</b> — Step-by-step error isolation and three-pillar architecture</p>
</td>
<td width="50%">
  <img src="public/images/gallery/02-student-dashboard.png" alt="Student Learning Lab dashboard showing metrics, submissions, and recommended practice" />
  <p align="center"><b>Student Learning Lab</b> — Accuracy metrics, Mistake DNA snapshot, and targeted practice drills</p>
</td>
</tr>
<tr>
<td width="50%">
  <img src="public/images/gallery/04-examiner-dashboard.png" alt="Examiner Overview dashboard with examinations list and pending reviews" />
  <p align="center"><b>Examiner Suite Overview</b> — Active examinations, pending review counts, and question-level error signals</p>
</td>
<td width="50%">
  <img src="public/images/gallery/05-exam-rubrics.png" alt="Question-wise marking rubric builder for Midterm Assessment: Newtonian Mechanics" />
  <p align="center"><b>Question-Wise Rubric Builder</b> — Expected formulas, reference answers, and criterion mark breakdowns</p>
</td>
</tr>
</table>

<details>
<summary>🧬 <b>More views: Mistake DNA Analytics screen</b></summary>
<br/>
<img src="public/images/gallery/03-mistake-dna.png" alt="Mistake DNA analytics page with error rate per category and accuracy progression" width="100%" />
<p align="center"><i>Normalized error rate per category and longitudinal accuracy progression (populated as submissions are analyzed).</i></p>
</details>

---

## 🔬 5-Stage Fail-Closed Pipeline

<img src="docs/pipeline.svg" alt="Error Detective 5-Stage Fail-Closed Verification Pipeline" width="100%" />

1. **Image Preprocessing (`python-engine/vision/preprocess.py`):** Converts uploads to grayscale, estimates skew via minimum-area foreground bounding rectangles (deskewing `0.5°–15°`), applies Non-Local Means denoising, and boosts contrast with CLAHE.
2. **Vision OCR & Bounding Boxes (`src/services/ai/extract.ts`):** Gemini `2.5 Flash` extracts numbered steps (`formula`, `substitution`, `calculation`, `diagram`, `unit`, `final_answer`, `explanation`), LaTeX, per-step OCR confidence, page numbers, and question bounding boxes (`question_bbox`). Multi-part questions missing labelled parts automatically trigger a focused single-question re-read.
3. **Independent Mathematical Proof (`python-engine/mathematics/verifier.py`):** **SymPy** verifies part-by-part algebraic & numerical equivalence (e.g., `3/8` = `0.375`, `25%` = `1/4`, rearranged formulas) and checks internal arithmetic chains (`10 / 2 = 10` is caught even without a reference). **Pint** verifies exact SI units and dimensional compatibility. **Fails closed:** unparseable expressions (`UNVERIFIABLE`) or an offline Python engine (`UNAVAILABLE`) never report `verified: true`.
4. **Guard-Rail Reconciliation (`src/services/ai/reconcile.ts`):** Compares LLM step judgments against SymPy proof. When SymPy proves every part equivalent to the reference, false LLM calculation/sign/vector deductions are automatically cleared—unless a `HIGH`-severity `CONCEPTUAL_ERROR` or `FORMULA_ERROR` warrants examiner review.
5. **Deterministic Scoring & Audit Gate (`src/services/scoring/engine.ts` + `src/app/api/examiner/approve/route.ts`):** Pure TypeScript arithmetic calculates quarter-mark rounded criterion scores under the active policy, automatically flagging submissions for manual review (`NEEDS_REVIEW`) when OCR confidence `< 72%`, AI confidence `< 75%`, verification is unavailable/unconfirmed on full marks, or rubric criteria were unassessed.

---

## ⚖️ Checking Modes & Mistake DNA

### Deterministic Checking Policies ([`engine.ts`](src/services/scoring/engine.ts))

| Policy Setting | `STRICT` | `BALANCED` *(Default)* | `LENIENT` |
|---|:---:|:---:|:---:|
| Require SI units | ✅ Yes | ✅ Yes | ❌ Optional |
| Penalize missing intermediate steps | ✅ Yes | ❌ No | ❌ No |
| Allow valid alternative methods | ✅ Yes | ✅ Yes | ✅ Yes |
| Reward partial reasoning (`50%`) | ❌ No | ✅ Yes | ✅ Yes |
| Penalize presentation errors | ✅ Yes | ❌ No | ❌ No |
| **Prevent repeated propagated deductions** | ❌ No | ✅ **Yes** | ✅ **Yes** |
| Calculation partial credit factor | `0.00` | `0.50` | `0.75` |
| Unit partial credit factor | `0.00` | `0.00` | `0.50` |

### 7 Tracked Physics Error Categories ([`types/index.ts`](src/types/index.ts))

| Category Key | Diagnostic Label | Example Caught |
|---|---|---|
| `SIGN_ERROR` | Sign Convention Error | Taking kinetic friction `+f_k` instead of `-f_k` down an incline |
| `UNIT_ERROR` | Unit / Dimensional Error | Substituting `500 g` directly without converting to `0.5 kg` |
| `FORMULA_ERROR` | Formula Selection Error | Applying wrong kinematic or equilibrium relation |
| `CALCULATION_ERROR` | Calculation Error | Solving `10 = 2 · a` as `a = 10` instead of `5 m/s²` |
| `VECTOR_ERROR` | Vector Direction Error | Swapping `sin(θ)` and `cos(θ)` components on an inclined plane |
| `CONCEPTUAL_ERROR` | Conceptual Error | Invalid physical assumption despite matching numerical output |
| `DIAGRAM_ERROR` | Diagram / FBD Error | Missing normal or tension force vector in a free-body diagram |

---

## 🏗 Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (React 19 + KaTeX + Recharts)"]
      SL["Student Learning Lab\n/student/*"]
      ES["Examiner Suite\n/examiner/*"]
    end

    subgraph NextJS["Next.js 16.5 App Router & API"]
      API["REST API Routes\nArgon2id + HS256 JWT"]
      PIPE["Pipeline & Guard-Rail\nreconcile.ts · engine.ts"]
      STOR[("Local File Storage\nstorage/")]
      DB[("SQLite via Prisma 6\n17 relational models")]
    end

    subgraph External["AI & Verification Engines"]
      GEM["Google Gemini 2.5 Flash\nOCR · BBox · Step Reasoning"]
      PY["Python FastAPI / CLI\nOpenCV · SymPy · Pint"]
    end

    SL & ES -- "HTTP-only ed_session cookie" --> API
    API --> PIPE
    API <--> DB
    API <--> STOR
    PIPE -- "Vision & Analysis" --> GEM
    PIPE -- "Preprocess & Math Proof\n(fails closed)" --> PY
```

```text
error-detective/
├── src/
│   ├── app/
│   │   ├── (auth)/             # Login & registration pages
│   │   ├── student/            # Dashboard, check, analysis/[id], mistake-profile, practice, reports
│   │   ├── examiner/           # Overview, exams builder, upload, results, evaluation/[id], analytics
│   │   └── api/                # Auth, student, examiner, and authenticated /api/files/[...path] routes
│   ├── components/             # AppShell, PublicNavbar, StatusBadge, KaTeX MathRenderer
│   ├── lib/                    # Argon2id/JWT auth, Prisma client, magic-byte file storage, Zod schemas
│   └── services/
│       ├── ai/                 # Gemini extraction, analysis, rubric defaults, reconcile guard-rail, pipeline
│       ├── evaluation/         # Multi-question sheet evaluation & transaction persistence
│       ├── mathematics/        # FastAPI client + python-engine/cli.py fallback (fail-closed)
│       └── scoring/            # Deterministic rubric engine (STRICT / BALANCED / LENIENT)
├── python-engine/
│   ├── main.py & cli.py        # FastAPI service (:8001) & subprocess CLI entrypoint
│   ├── mathematics/verifier.py # Multi-part SymPy equivalence, arithmetic chain & Pint unit verifier
│   ├── vision/preprocess.py    # OpenCV skew estimation, NLMeans denoising & CLAHE enhancement
│   └── tests/                  # Pytest verification test suite
├── prisma/
│   ├── schema.prisma           # 17-table relational schema (Users, Exams, Rubrics, MistakeDNA, AuditLog)
│   └── seed.ts                 # Demo accounts, checking modes, practice bank & 40-mark sample midterm
└── docs/pipeline.svg           # 5-stage pipeline & first-error isolation diagram
```

---

## 🚀 Quick Start

**Prerequisites:** Node.js `20+`, Python `3.11+`, and a Google AI Studio key for `GEMINI_API_KEY`.

### 1. Install dependencies

```bash
npm install

# Python verification & image preprocessing engine
python -m venv python-engine/.venv
python-engine/.venv/Scripts/pip install -r python-engine/requirements.txt    # Windows
# python-engine/.venv/bin/pip install -r python-engine/requirements.txt    # macOS / Linux
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your keys:

```env
DATABASE_URL="file:../data/error-detective.db"
AUTH_SECRET="replace-with-a-random-string-of-at-least-32-characters"
GEMINI_API_KEY="your-google-ai-studio-key"
GEMINI_MODEL="gemini-2.5-flash"
PYTHON_ENGINE_URL="http://127.0.0.1:8001"
```

### 3. Initialize & seed the SQLite database

```bash
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
```

### 4. Run the Python engine and Next.js app

```bash
# Terminal 1 — FastAPI SymPy + Pint + OpenCV service
cd python-engine
.venv/Scripts/uvicorn main:app --host 127.0.0.1 --port 8001   # Windows
# .venv/bin/uvicorn main:app --host 127.0.0.1 --port 8001     # macOS / Linux

# Terminal 2 — Next.js development server (http://localhost:3000)
npm run dev
```

*(If the FastAPI server isn't running, `client.ts` automatically falls back to invoking `python-engine/cli.py` via subprocess.)*

### Demo Accounts (from [`prisma/seed.ts`](prisma/seed.ts))

| Role | Email | Password | Seeded Data |
|---|---|---|---|
| **Examiner** | `examiner@errordetective.edu` | `Examiner@123` | *Midterm Assessment: Newtonian Mechanics* (`40` marks, `4` questions) |
| **Student** | `student@errordetective.edu` | `Student@123` | Assigned midterm + `3` targeted practice questions |

---

## ✅ Tests

Both the TypeScript scoring/guard-rail suite and the Python SymPy/Pint verifier suite run locally without external network calls:

```bash
# TypeScript scoring engine & reconciliation guard-rail tests (15 tests)
npm test

# Python SymPy, Pint & multi-part verification tests (15 tests)
python-engine/.venv/Scripts/pytest python-engine/tests -q   # Windows
# python-engine/.venv/bin/pytest python-engine/tests -q     # macOS / Linux

# Type-check & lint
npm run lint
```

---

## 🔒 Security & Audit Integrity

- **Password & Session Hardening (`src/lib/auth.ts`):** Passwords are hashed with `Argon2id`; sessions use `HS256` JWTs in `HttpOnly`, `SameSite=Lax` cookies (`Secure` in production), rejecting weak/default `AUTH_SECRET` values when `NODE_ENV=production`.
- **Safe File Handling (`src/lib/storage.ts` & `src/app/api/files/[...path]/route.ts`):** Uploads are capped at `15 MB`, validated by both extension and file magic bytes (JPG, PNG, PDF, DOC/DOCX), stored outside `public/`, and path-traversal checked before serving.
- **Immutable Audit Trail (`src/app/api/examiner/approve/route.ts`):** Original `aiAwardedMarks` are never overwritten; every examiner mark adjustment or approval logs `previousMarks`, `newMarks`, `action`, `reason`, and examiner identity in `AuditLog`.

---

<div align="center">

Built with Next.js, Prisma, Gemini, SymPy, Pint &amp; OpenCV · [MIT License](LICENSE)

</div>
