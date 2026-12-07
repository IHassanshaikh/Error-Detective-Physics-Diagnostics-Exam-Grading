import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import type { ExtractedStep } from "@/types";

const execFileAsync = promisify(execFile);
const PYTHON_URL = process.env.PYTHON_ENGINE_URL || "http://127.0.0.1:8001";
const CLI_PATH = path.resolve(process.cwd(), "python-engine", "cli.py");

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
  // 1. Try persistent FastAPI service
  try {
    const res = await fetch(`${PYTHON_URL}/preprocess`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input_path: inputPath, output_path: outputPath }),
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      return (await res.json()) as PreprocessResult;
    }
  } catch {
    // Fallback to CLI
  }

  // 2. Try CLI subprocess
  try {
    const { stdout } = await execFileAsync(
      "python",
      [CLI_PATH, "preprocess", JSON.stringify({ input_path: inputPath, output_path: outputPath })],
      { timeout: 10000 }
    );
    return JSON.parse(stdout.trim()) as PreprocessResult;
  } catch {
    // 3. Graceful fallback if OpenCV/Python deps not installed yet
    return {
      processed_path: inputPath,
      contrast_enhanced: false,
    };
  }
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

  try {
    const res = await fetch(`${PYTHON_URL}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      return (await res.json()) as VerifyStepsResult;
    }
  } catch {
    // Fallback to CLI
  }

  try {
    const { stdout } = await execFileAsync(
      "python",
      [CLI_PATH, "verify", JSON.stringify(payload)],
      { timeout: 10000 }
    );
    return JSON.parse(stdout.trim()) as VerifyStepsResult;
  } catch (err) {
    // Fail CLOSED: an unreachable verifier must never be reported as "verified".
    console.error("Math verification engine unavailable:", err);
    return unavailableVerification(
      params.steps,
      "Math verification engine unavailable (install python-engine requirements)."
    );
  }
}
