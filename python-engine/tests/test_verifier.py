import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from mathematics.verifier import (
    verify_equation_equivalence,
    verify_numerical_value,
    verify_units,
    verify_solution_steps,
)


def test_equation_equivalence():
    assert verify_equation_equivalence("F = m*a", "m*a = F")["verified"] is True
    assert verify_equation_equivalence("v^2 = u^2 + 2*a*s", "v**2 - u**2 = 2*a*s")["verified"] is True
    assert verify_equation_equivalence("F = m*a", "F = m/a")["verified"] is False


def test_numerical_tolerance():
    assert verify_numerical_value(9.81, 9.8, tolerance=0.02)["verified"] is True
    assert verify_numerical_value(10.0, 5.0, tolerance=0.02)["verified"] is False


def test_units():
    assert verify_units("m/s^2", "m/s^2")["verified"] is True
    dim_check = verify_units("km/h", "m/s")
    assert dim_check["dimensionally_compatible"] is True
    assert dim_check["verified"] is False
    assert verify_units("kg", "m/s^2")["dimensionally_compatible"] is False


def test_solution_steps():
    steps = [
        {"step": 1, "content": "F = m*a", "type": "formula"},
        {"step": 2, "content": "10 = 2*a", "type": "substitution"},
        {"step": 3, "content": "a = 5 m/s^2", "type": "final_answer"},
    ]
    res = verify_solution_steps(steps, expected_formula="F = m*a", expected_answer="5 m/s^2")
    assert res["sympy_verified"] is True
    assert res["unit_verified"] is True


def _s(i, content, t="calculation"):
    return {"step": i, "content": content, "type": t}


def test_multipart_all_equivalent_forms_get_verified():
    """(a)-(d) answered in different but equivalent notations must all verify."""
    expected = "(a) 3/8 (b) 0.5 (c) 25% (d) 1/3"
    steps = [
        _s(1, "P(A) = 3/8", "explanation"),
        _s(2, "(a) 0.375"),
        _s(3, "(b) 1/2"),
        _s(4, "(c) 0.25"),
        _s(5, "(d) 2/6", "final_answer"),
    ]
    res = verify_solution_steps(steps, expected_answer=expected)
    assert res["status"] == "VERIFIED", res
    assert res["all_parts_verified"] is True
    assert res["sympy_verified"] is True
    assert [p["label"] for p in res["parts"]] == ["a", "b", "c", "d"]


def test_multipart_one_wrong_part_is_reported_precisely():
    steps = [_s(1, "(a) 3/8"), _s(2, "(b) 0.4"), _s(3, "(c) 0.25"), _s(4, "(d) 1/3")]
    res = verify_solution_steps(steps, expected_answer="(a) 3/8 (b) 0.5 (c) 0.25 (d) 1/3")
    assert res["status"] == "MISMATCH"
    bad = [p["label"] for p in res["parts"] if not p["verified"]]
    assert bad == ["b"]


def test_missing_part_is_not_verified():
    steps = [_s(1, "(a) 3/8"), _s(2, "(b) 0.5")]
    res = verify_solution_steps(steps, expected_answer="(a) 3/8 (b) 0.5 (c) 0.25")
    assert res["all_parts_verified"] is False


def test_arithmetic_chain_catches_slip_without_reference():
    res = verify_solution_steps([_s(1, "a = 10 / 2 = 10", "final_answer")], expected_answer="5 m/s^2")
    assert res["status"] == "MISMATCH"
    assert res["arithmetic_ok"] is False


def test_different_but_valid_formula_is_not_a_failure():
    steps = [_s(1, "a = F/m", "formula"), _s(2, "a = 10/2 = 5 m/s^2", "final_answer")]
    res = verify_solution_steps(steps, expected_formula="F = m*a", expected_answer="5 m/s^2")
    assert res["sympy_verified"] is True


def test_percent_and_fraction_equivalence():
    steps = [_s(1, "P = 25%", "final_answer")]
    assert verify_solution_steps(steps, expected_answer="1/4")["sympy_verified"] is True


def test_no_reference_is_not_reported_verified():
    res = verify_solution_steps([_s(1, "x = 4", "final_answer")], expected_answer="")
    assert res["status"] == "NO_REFERENCE"
    assert res["sympy_verified"] is False


def test_real_world_messy_student_lines():
    steps = [
        _s(1, "(a) P(A) = 3/6 = 0.5, P(B) = 2/6 ≈ 0.333, P(A ∩ B) = 0.5 × 0.333 = 0.1667, so the events are independent"),
        _s(2, "(b) P(A ∩ B) = 0.5 × 0.333 = 0.1667"),
    ]
    res = verify_solution_steps(steps, expected_answer="(a) Yes, P(A)=1/2, P(B)=1/3, P(A \\cap B)=1/6 (b) 1/6")
    assert res["status"] == "VERIFIED", res


def test_separate_sentences_are_not_chained():
    steps = [_s(1, "P(Def) = (0.5·0.02)+(0.3·0.04)+(0.2·0.07) = 0.036. P(A|Def) = 0.01/0.036 = 0.2778; P(B|Def) = 0.012/0.036 = 0.3333")]
    assert verify_solution_steps(steps, expected_answer="")["arithmetic_ok"] is True


def test_qualitative_part_does_not_block_numeric_verification():
    steps = [_s(1, "(a) 0.12 = 0.3 × 0.4 so independent"), _s(2, "(b) 0.12/0.4 = 0.3"), _s(3, "(c) 0.4"), _s(4, "(d) C and D are independent")]
    res = verify_solution_steps(steps, expected_answer="(a) Yes, 0.12 = 0.3 \\times 0.4 (b) 0.3 (c) 0.4 (d) C and D are independent")
    assert res["status"] == "PARTIAL", res
    assert res["qualitative_parts"] == ["d"]


def test_arithmetic_slip_still_caught_in_one_clause():
    assert verify_solution_steps([_s(1, "x = 10/2 = 7")], expected_answer="")["arithmetic_ok"] is False
