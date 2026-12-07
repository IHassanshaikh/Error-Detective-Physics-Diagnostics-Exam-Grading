"""
Independent mathematical verification (SymPy + Pint).

Design goals
------------
* Subject agnostic: works for physics, calculus, algebra, probability & statistics.
* Multi-part aware: an expected answer such as "(a) 3/8 (b) 0.5 (c) 25% (d) 1/3" is verified
  part-by-part against the student's own final answers, and the overall flag is True only when
  EVERY expected part has an equivalent student value.
* Never "fails open": if something cannot be parsed the result is `unverifiable`, not `verified`.
* A formula that differs from the reference formula is NOT an error by itself (alternative valid
  methods exist) - only wrong *values* and internally inconsistent arithmetic are.
"""
import re
from typing import Optional

import sympy as sp
from sympy.parsing.sympy_parser import (
    parse_expr,
    standard_transformations,
    implicit_multiplication_application,
    convert_xor,
)

try:  # Pint is only needed for unit checks
    from pint import UnitRegistry

    ureg = UnitRegistry()
except Exception:  # pragma: no cover - optional dependency
    ureg = None

TRANSFORMATIONS = standard_transformations + (
    implicit_multiplication_application,
    convert_xor,
)

_NAMESPACE = {
    "pi": sp.pi,
    "e": sp.E,
    "E": sp.E,
    "sqrt": sp.sqrt,
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "ln": sp.log,
    "log": sp.log,
    "exp": sp.exp,
    "abs": sp.Abs,
    "choose": sp.binomial,
    "C": sp.binomial,
    "binomial": sp.binomial,
    "factorial": sp.factorial,
}

PART_RE = re.compile(r"(?:^|[\s,;.])\(([a-h]|i{1,3}|iv|v)\)\s*[:.\-]?\s*")


# --------------------------------------------------------------------------- #
# Normalisation helpers
# --------------------------------------------------------------------------- #
def _clean_math_expr(expr: str) -> str:
    """Normalise LaTeX-ish / unicode math into a SymPy-parseable string."""
    s = (expr or "").strip()
    s = s.replace("−", "-").replace("–", "-").replace("×", "*").replace("·", "*").replace("÷", "/")
    s = s.replace("≈", "=").replace("≃", "=")
    s = s.replace("\\left", "").replace("\\right", "").replace("$", "")
    for _ in range(3):  # nested \frac
        s = re.sub(r"\\d?frac\{([^{}]+)\}\{([^{}]+)\}", r"((\1)/(\2))", s)
    s = re.sub(r"\\sqrt\{([^{}]+)\}", r"sqrt(\1)", s)
    s = s.replace("\\cdot", "*").replace("\\times", "*")
    s = re.sub(r"\\(sin|cos|tan|theta|alpha|beta|pi|lambda|mu|sigma)", r"\1", s)
    s = re.sub(r"(?<=\d),(?=\d{3}\b)", "", s)  # 1,000 -> 1000
    s = s.replace("^", "**")
    s = s.replace("{", "(").replace("}", ")")
    s = re.sub(r"(\d+(?:\.\d+)?)\s*%", r"(\1/100)", s)  # 25% -> (25/100)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


_UNIT_TAIL = re.compile(
    r"^\s*(?P<num>.+?)\s*(?P<unit>(?:[A-Za-zµμΩ°]+(?:\s*[/*^]\s*[A-Za-z0-9\-]+)*)\s*)?$"
)


def _split_value_unit(text: str) -> tuple[str, str]:
    """Split '9.8 m/s^2' -> ('9.8', 'm/s^2'). Pure expressions keep an empty unit."""
    t = text.strip().rstrip(".")
    m = re.match(
        r"^\s*([-+]?\s*(?:\d+(?:\.\d+)?|\.\d+)(?:\s*[eE][-+]?\d+)?(?:\s*[/*]\s*[-+]?\d+(?:\.\d+)?)?)\s*(%|[A-Za-zµμΩ°][A-Za-zµμΩ°0-9/*^\-\s]*)?\s*$",
        t,
    )
    if m:
        num = m.group(1)
        unit = (m.group(2) or "").strip()
        if unit == "%":
            return f"{num}%", ""
        return num, unit
    return t, ""


def _to_expr(text: str):
    cleaned = _clean_math_expr(text)
    if not cleaned:
        raise ValueError("empty expression")
    return parse_expr(cleaned, local_dict=_NAMESPACE, transformations=TRANSFORMATIONS, evaluate=True)


def _as_number(text: str) -> Optional[float]:
    """Evaluate a *fully numeric* expression; None when it has free symbols / cannot parse."""
    try:
        value, _unit = _split_value_unit(text)
        expr = _to_expr(value)
        if expr.free_symbols:
            return None
        num = complex(sp.N(expr))
        if abs(num.imag) > 1e-12:
            return None
        return float(num.real)
    except Exception:
        return None


def _close(a: float, b: float, tolerance: float) -> bool:
    if b == 0:
        return abs(a) <= max(tolerance, 1e-9)
    return abs(a - b) / abs(b) <= tolerance or abs(a - b) <= 1e-9


# --------------------------------------------------------------------------- #
# Public primitives (kept backwards compatible with the API / tests)
# --------------------------------------------------------------------------- #
def verify_equation_equivalence(lhs_expr: str, rhs_expr: str) -> dict:
    """Check if two algebraic expressions or equations are mathematically equivalent."""
    try:
        l_clean = _clean_math_expr(lhs_expr)
        r_clean = _clean_math_expr(rhs_expr)

        if "=" in l_clean and "=" in r_clean:
            l1, l2 = l_clean.split("=", 1)[0], l_clean.split("=")[-1]
            r1, r2 = r_clean.split("=", 1)[0], r_clean.split("=")[-1]
            eq1 = sp.simplify(_to_expr(l1) - _to_expr(l2))
            eq2 = sp.simplify(_to_expr(r1) - _to_expr(r2))
            if eq1 == 0 and eq2 == 0:
                return {"verified": True, "message": "Equations are identically equivalent."}
            ratio = sp.simplify(eq1 / eq2) if eq2 != 0 else None
            equivalent = ratio is not None and ratio.is_number and ratio != 0
            return {
                "verified": bool(equivalent),
                "message": "Equations are algebraically equivalent."
                if equivalent
                else "Equations are not algebraically equivalent.",
            }

        diff = sp.simplify(_to_expr(l_clean) - _to_expr(r_clean))
        equivalent = diff == 0
        return {
            "verified": bool(equivalent),
            "message": "Expressions are algebraically equivalent."
            if equivalent
            else f"Difference simplifies to {diff}",
        }
    except Exception as exc:
        return {"verified": False, "message": f"Symbolic parse error: {exc}"}


def verify_numerical_value(student_value: float, expected_value: float, tolerance: float = 0.02) -> dict:
    """Verify numerical answer within relative rounding tolerance."""
    ok = _close(student_value, expected_value, tolerance)
    return {
        "verified": bool(ok),
        "student_value": student_value,
        "expected_value": expected_value,
        "tolerance": tolerance,
        "message": "Numerical value matches within tolerance."
        if ok
        else f"Expected {expected_value}, got {student_value} (outside {tolerance*100:.1f}% tolerance).",
    }


def verify_units(student_unit: str, expected_unit: str) -> dict:
    """Verify dimensional compatibility and exact unit match using Pint."""
    if not student_unit or not student_unit.strip():
        return {"verified": False, "dimensionally_compatible": False, "message": "Missing units in student answer."}
    if ureg is None:
        return {"verified": False, "dimensionally_compatible": False, "message": "Unit engine (pint) unavailable."}
    try:
        q_student = ureg.parse_expression(student_unit.replace("^", "**"))
        q_expected = ureg.parse_expression(expected_unit.replace("^", "**"))
        dim_ok = q_student.dimensionality == q_expected.dimensionality
        exact_ok = q_student == q_expected
        return {
            "verified": bool(exact_ok),
            "dimensionally_compatible": bool(dim_ok),
            "message": (
                "Units match expected SI units."
                if exact_ok
                else (
                    f"Dimensionally compatible ({student_unit} vs {expected_unit}), conversion needed."
                    if dim_ok
                    else f"Unit mismatch: got {student_unit}, expected {expected_unit}."
                )
            ),
        }
    except Exception as exc:
        return {"verified": False, "dimensionally_compatible": False, "message": f"Could not parse unit '{student_unit}': {exc}"}


# --------------------------------------------------------------------------- #
# Multi-part answer handling
# --------------------------------------------------------------------------- #
def split_parts(text: str) -> dict[str, str]:
    """
    Split '(a) 3/8 (b) 0.5 (c) 25%' into {'a': '3/8', 'b': '0.5', 'c': '25%'}.
    Returns {} when the text has fewer than two labelled parts.
    """
    if not text:
        return {}
    matches = list(PART_RE.finditer(" " + text))
    labels = [m.group(1).lower() for m in matches]
    if len(matches) < 2 or labels[0] not in ("a", "i"):
        return {}
    padded = " " + text
    parts: dict[str, str] = {}
    for i, m in enumerate(matches):
        end = matches[i + 1].start() if i + 1 < len(matches) else len(padded)
        value = padded[m.end():end].strip().strip(",;").strip()
        if value:
            parts[labels[i]] = value
    return parts if len(parts) >= 2 else {}


def _final_value_of(text: str) -> str:
    """The last '=' separated segment is the student's stated result for that line."""
    pieces = [p for p in re.split(r"(?<![<>!=])=(?!=)", text) if p.strip()]
    return (pieces[-1] if pieces else text).strip()


def _collect_student_answers(steps: list[dict]) -> dict[str, str]:
    """Map part label -> student's final value, using labelled lines/steps."""
    answers: dict[str, str] = {}
    for step in steps:
        content = (step.get("content") or "").replace("\n", " ; ")
        # A step can hold several parts: '(a) 3/8 ; (b) 0.5'
        for m in re.finditer(
            r"(?:^|(?<=[\s;,.]))\(([a-h]|i{1,3}|iv|v)\)\s*[:.\-]?\s*(.+?)(?=(?:\s;\s*)?(?:^|(?<=[\s;,.]))\((?:[a-h]|i{1,3}|iv|v)\)\s|$)",
            content,
        ):
            label = m.group(1).lower()
            value = m.group(2).strip(" ;,")
            if value:
                # keep the LAST statement for each part (final answer wins)
                answers[label] = value
    return answers


_VALUE_SPLIT = re.compile(r"[=≈,;]|\bor\b")


def _final_numbers(text: str) -> list[float]:
    """Student side: the LAST numeric value of each clause (intermediate values are not answers)."""
    out: list[float] = []
    for clause in _CLAUSE_SPLIT.split(text or ""):
        last = None
        for seg in _EQ_SPLIT.split(clause):
            n = _as_number(seg)
            if n is not None:
                last = n
        if last is not None and not any(abs(last - o) < 1e-12 for o in out):
            out.append(last)
    return out


def _numbers_in(text: str) -> list[float]:
    out: list[float] = []
    for seg in _VALUE_SPLIT.split(text or ""):
        n = _as_number(seg)
        if n is not None and not any(abs(n - o) < 1e-12 for o in out):
            out.append(n)
    return out


def _targets(expected: str) -> list[float]:
    """Numeric values a correct answer must contain. Qualitative / inequality answers -> []."""
    if re.search(r"≠|\\neq|\\ne\b|[<>]|\\stackrel", expected or ""):
        return []
    return _numbers_in(expected)


def _matches_any(target: float, candidates: list[float], tolerance: float) -> bool:
    for c in candidates:
        if _close(c, target, tolerance):
            return True
        for factor in (100.0, 0.01):  # percent <-> probability slips
            if _close(c * factor, target, tolerance):
                return True
    return False


def _values_equivalent(student_text: str, expected_text: str, tolerance: float) -> tuple[Optional[bool], str]:
    """
    Compare two answers. Returns (verdict, message); verdict None = could not decide.
    Numeric (incl. fractions/percent/decimal forms) are compared by value; symbolic ones with SymPy.
    """
    s_val, s_unit = _split_value_unit(student_text)
    e_val, e_unit = _split_value_unit(expected_text)

    s_num, e_num = _as_number(student_text), _as_number(expected_text)
    if s_num is not None and e_num is not None:
        # Percent vs probability tolerance: 25% == 0.25 already handled by _clean_math_expr
        if _close(s_num, e_num, tolerance):
            return True, f"{s_val} = {e_val} within {tolerance*100:.1f}% tolerance."
        # Student wrote a percentage for a probability (or vice-versa) without % sign
        if "%" not in student_text and "%" not in expected_text:
            for factor in (100.0, 0.01):
                if _close(s_num * factor, e_num, tolerance):
                    return True, f"{s_val} equals {e_val} after a x{factor:g} percent/probability conversion."
        return False, f"Expected {e_val}, got {s_val}."

    try:
        s_expr, e_expr = _to_expr(s_val), _to_expr(e_val)
        diff = sp.simplify(s_expr - e_expr)
        if diff == 0:
            return True, "Symbolically equivalent."
        # Equation-style answers (x = 3 or x = -2): compare solution sets
        return False, f"Difference simplifies to {diff}."
    except Exception as exc:
        return None, f"Could not parse for comparison: {exc}"


_EQ_SPLIT = re.compile(r"(?<![<>!=])(?:=|≈)(?!=)")
_CLAUSE_SPLIT = re.compile(r"[;\n]|\.\s+(?=[A-Za-z(])|,\s+(?=[A-Za-z][\w]*\s*[(=])")


def _check_arithmetic_chain(content: str, tolerance: float) -> Optional[dict]:
    """
    For '10/2 = 5' style clauses: every *numeric* side of ONE equation chain must agree.
    Sentences / clauses are checked independently ('P(A)=0.2. P(B)=0.3' is two chains).
    Returns None when nothing is numerically checkable.
    """
    checked = False
    for clause in _CLAUSE_SPLIT.split(content or ""):
        if "=" not in clause and "≈" not in clause:
            continue
        sides = [x for x in _EQ_SPLIT.split(clause) if x.strip()]
        numeric = [(x.strip(), n) for x in sides if (n := _as_number(x)) is not None]
        if len(numeric) < 2:
            continue
        checked = True
        base_text, base = numeric[0]
        loose = max(tolerance, 0.01) if "≈" in clause else max(tolerance, 0.005)
        for text, value in numeric[1:]:
            if not _close(value, base, loose):
                return {
                    "verified": False,
                    "message": f"Arithmetic inconsistency: '{base_text}' = {base:g} but '{text}' = {value:g}.",
                }
    return {"verified": True, "message": "Arithmetic is internally consistent."} if checked else None


# --------------------------------------------------------------------------- #
# Whole-solution verification
# --------------------------------------------------------------------------- #
def verify_solution_steps(
    steps: list[dict],
    expected_formula: Optional[str] = None,
    expected_answer: Optional[str] = None,
    tolerance: float = 0.02,
) -> dict:
    """
    Verify arithmetic of each step, then the final answer(s) against the reference.

    Result keys
      engine                 "sympy"
      status                 VERIFIED | PARTIAL | MISMATCH | UNVERIFIABLE | NO_REFERENCE
      sympy_verified         True only when status == VERIFIED
      unit_verified          False only when a reference unit exists and the student's differs/missing
      all_parts_verified     every expected part matched (single-answer questions count as one part)
      parts                  [{label, expected, student, verified, message}]
      arithmetic_ok          no internally inconsistent step was found
      step_results           per-step diagnostics
    """
    step_results: list[dict] = []
    arithmetic_ok = True

    for step in steps:
        content = step.get("content", "") or ""
        step_num = step.get("step", 1)
        chain = _check_arithmetic_chain(content, tolerance)
        if chain is None:
            step_results.append({"step": step_num, "verified": True, "checked": False, "message": "Step recorded (nothing numerically checkable)."})
        else:
            if not chain["verified"]:
                arithmetic_ok = False
            step_results.append({"step": step_num, "verified": chain["verified"], "checked": True, "message": chain["message"]})

    parts: list[dict] = []
    unit_verified = True
    status = "NO_REFERENCE"

    if expected_answer and expected_answer.strip() and re.search(r"\d", expected_answer):
        expected_parts = split_parts(expected_answer)
        student_labelled = _collect_student_answers(steps)
        final_texts = [(s.get("content") or "") for s in steps if s.get("type") == "final_answer"]
        if not final_texts and steps:
            final_texts = [steps[-1].get("content") or ""]
        fallback_text = _final_value_of(final_texts[-1]) if final_texts else ""

        def judge(stu_text: str, exp_text: str) -> tuple[Optional[bool], str]:
            targets = _targets(exp_text)
            if targets:
                cands = _final_numbers(stu_text)
                missing = [t for t in targets if not _matches_any(t, cands, tolerance)]
                if not missing:
                    return True, "All expected values found: " + ", ".join(f"{t:g}" for t in targets) + "."
                return False, "Expected value(s) not found: " + ", ".join(f"{t:g}" for t in missing) + "."
            # No numeric targets: try a symbolic comparison, otherwise it is qualitative (AI-judged)
            if not re.search(r"≠|\\neq|[<>]", exp_text):
                verdict, msg = _values_equivalent(_final_value_of(stu_text), exp_text, tolerance)
                if verdict is not None and re.search(r"[A-Za-z]", exp_text) and _as_number(exp_text) is None:
                    try:
                        if _to_expr(_split_value_unit(exp_text)[0]).free_symbols:
                            return verdict, msg
                    except Exception:
                        pass
            return None, "Qualitative answer - judged by the AI examiner."

        if expected_parts:
            for label, exp_text in expected_parts.items():
                stu_text = student_labelled.get(label, "")
                if not stu_text:
                    parts.append({"label": label, "expected": exp_text, "student": "", "verified": False, "decided": True,
                                  "message": f"No answer found for part ({label})."})
                    continue
                verdict, msg = judge(stu_text, exp_text)
                parts.append({"label": label, "expected": exp_text, "student": stu_text,
                              "verified": bool(verdict), "decided": verdict is not None, "message": msg})
        else:
            whole = " ; ".join((s_.get("content") or "") for s_ in steps)
            stu_text = fallback_text or whole
            verdict, msg = judge(whole, expected_answer) if whole else (None, "No student answer found.")
            parts.append({"label": "", "expected": expected_answer, "student": stu_text,
                          "verified": bool(verdict), "decided": verdict is not None, "message": msg})

        # Units: only when the reference carries one
        for p in parts:
            _, e_unit = _split_value_unit(p["expected"])
            _, s_unit = _split_value_unit(p["student"]) if p["student"] else ("", "")
            if e_unit and not e_unit.startswith("%"):
                u = verify_units(s_unit, e_unit)
                p["unit_message"] = u["message"]
                if not u["verified"]:
                    unit_verified = False

        decided = [p for p in parts if p["decided"]]
        if any(not p["verified"] for p in decided):
            status = "MISMATCH"
        elif parts and len(decided) == len(parts):
            status = "VERIFIED"
        elif decided:
            status = "PARTIAL"  # every numeric part verified; qualitative parts are AI-judged
        else:
            status = "UNVERIFIABLE"
    elif not arithmetic_ok:
        status = "MISMATCH"

    all_parts = bool(parts) and all(p["verified"] and p["decided"] for p in parts)
    if status == "VERIFIED" and not arithmetic_ok:
        # Final answer matches but a working line is inconsistent: keep verified-values flag but surface it.
        pass

    return {
        "engine": "sympy",
        "status": status,
        "sympy_verified": status == "VERIFIED",
        "unit_verified": unit_verified,
        "all_parts_verified": all_parts,
        "qualitative_parts": [p["label"] for p in parts if not p["decided"]],
        "arithmetic_ok": arithmetic_ok,
        "parts": parts,
        "step_results": step_results,
    }
