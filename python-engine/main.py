from typing import Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from mathematics.verifier import (
    verify_equation_equivalence,
    verify_numerical_value,
    verify_units,
    verify_solution_steps,
)

app = FastAPI(title="Error Detective Python Verification Engine", version="1.0.0")


class PreprocessRequest(BaseModel):
    input_path: str
    output_path: str


class VerifyStepsRequest(BaseModel):
    steps: list[dict]
    expected_formula: Optional[str] = None
    expected_answer: Optional[str] = None
    tolerance: float = 0.02


class EquivalenceRequest(BaseModel):
    lhs_expr: str
    rhs_expr: str


class UnitCheckRequest(BaseModel):
    student_unit: str
    expected_unit: str


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/preprocess")
def api_preprocess(req: PreprocessRequest):
    try:
        from vision.preprocess import preprocess_image  # lazy import

        return preprocess_image(req.input_path, req.output_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/verify")
def api_verify(req: VerifyStepsRequest):
    return verify_solution_steps(
        steps=req.steps,
        expected_formula=req.expected_formula,
        expected_answer=req.expected_answer,
        tolerance=req.tolerance,
    )


@app.post("/equivalence")
def api_equivalence(req: EquivalenceRequest):
    return verify_equation_equivalence(req.lhs_expr, req.rhs_expr)


@app.post("/units")
def api_units(req: UnitCheckRequest):
    return verify_units(req.student_unit, req.expected_unit)
