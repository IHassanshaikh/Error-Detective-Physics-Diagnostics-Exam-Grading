import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import type { ExtractedStep } from "@/types";

const execFileAsync = promisify(execFile);
const DEFAULT_LOCAL_PYTHON_URL = "http://127.0.0.1:8001";
const CLI_PATH = path.resolve(process.cwd(), "python-engine", "cli.py");

let pythonCliUnavailable = false;

function getConfiguredPythonUrl(): string | null {
  const configured = process.env.PYTHON_ENGINE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  // On Vercel serverless, localhost:8001 does not exist unless PYTHON_ENGINE_URL is explicitly set.
  if (process.env.VERCEL === "1") return null;
  return DEFAULT_LOCAL_PYTHON_URL;
}

/**
 * Whether the SymPy/Pint engine can actually be used right now (for /api/health).
 * "unreachable" means PYTHON_ENGINE_URL is set but the service does not answer, so every
 * answer is graded by the AI alone and flagged for review.
 */
export async function mathEngineStatus(): Promise<"reachable" | "local-cli" | "unreachable" | "not-configured"> {
  const url = getConfiguredPythonUrl();
  if (url) {
    try {
      const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) return "reachable";
    } catch {
      // fall through
    }
  }
  if (canRunLocalPythonCli()) return "local-cli";
  return process.env.PYTHON_ENGINE_URL?.trim() ? "unreachable" : "not-configured";
}

function canRunLocalPythonCli(): boolean {
  if (pythonCliUnavailable) return false;
  // Vercel Node.js serverless functions do not include the Python engine dependencies.
  if (process.env.VERCEL === "1") return false;
  return true;
}

async function runPythonCli(command: "preprocess" | "verify", payload: unknown): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      "python",
      [CLI_PATH, command, JSON.stringify(payload)],
      { timeout: 10000 }
    );
    return stdout.trim();
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      pythonCliUnavailable = true;
    }
    throw err;
  }
}

export interface PreprocessResult {
  processed_path: string;
  width?: number;
  height?: number;
  deskew_angle?: number;
  contrast_enhanced: boolean;
}

export interface VerifiedPart {
  label: string;
  expected: string;
  student: string;
  verified: boolean;
  decided: boolean;
  message: string;
  unit_message?: string;
}

export interface VerifyStepsResult {
  /** "sympy" when the Python engine ran, "unavailable" when it could not be reached. */
  engine: "sympy" | "unavailable";
  status: "VERIFIED" | "PARTIAL" | "MISMATCH" | "UNVERIFIABLE" | "NO_REFERENCE" | "UNAVAILABLE";
  sympy_verified: boolean;
  unit_verified: boolean;
  all_parts_verified: boolean;
  qualitative_parts?: string[];
  arithmetic_ok: boolean;
  parts: VerifiedPart[];
  step_results: Array<{
    step: number;
    verified: boolean;
    checked?: boolean;
    message: string;
  }>;
}

export function unavailableVerification(steps: ExtractedStep[], reason: string): VerifyStepsResult {
  return {
    engine: "unavailable",
    status: "UNAVAILABLE",
    sympy_verified: false,
    unit_verified: false,
    all_parts_verified: false,
    arithmetic_ok: true,
    parts: [],
    step_results: steps.map((s) => ({ step: s.step, verified: false, checked: false, message: reason })),
  };
}

export async function preprocessSolutionImage(
  inputPath: string,
  outputPath: string
): Promise<PreprocessResult> {
  const pythonUrl = getConfiguredPythonUrl();
  if (pythonUrl) {
    try {
      const res = await fetch(`${pythonUrl}/preprocess`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input_path: inputPath, output_path: outputPath }),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        return (await res.json()) as PreprocessResult;
      }
    } catch {
      // Fallback to CLI
    }
  }

  if (canRunLocalPythonCli()) {
    try {
      const out = await runPythonCli("preprocess", { input_path: inputPath, output_path: outputPath });
      return JSON.parse(out) as PreprocessResult;
    } catch {
      // Graceful fallback if OpenCV/Python deps not installed yet
    }
  }

  return {
    processed_path: inputPath,
    contrast_enhanced: false,
  };
}

export async function verifyMathSteps(params: {
  steps: ExtractedStep[];
  expectedFormula?: string;
  expectedAnswer?: string;
  tolerance?: number;
}): Promise<VerifyStepsResult> {
  const payload = {
    steps: params.steps,
    expected_formula: params.expectedFormula ?? null,
    expected_answer: params.expectedAnswer ?? null,
    tolerance: params.tolerance ?? 0.02,
  };

  const pythonUrl = getConfiguredPythonUrl();
  if (pythonUrl) {
    try {
      const res = await fetch(`${pythonUrl}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        return (await res.json()) as VerifyStepsResult;
      }
    } catch {
      // Fallback to CLI
    }
  }

  if (canRunLocalPythonCli()) {
    try {
      const out = await runPythonCli("verify", payload);
      return JSON.parse(out) as VerifyStepsResult;
    } catch (err) {
      console.error("Math verification engine unavailable:", err);
    }
  }

  // Fail CLOSED: an unreachable verifier must never be reported as "verified".
  return unavailableVerification(
    params.steps,
    "Math verification engine unavailable (set PYTHON_ENGINE_URL or install python-engine requirements)."
  );
}
