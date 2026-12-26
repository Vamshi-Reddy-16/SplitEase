"""Small, read-only inference service for checked-in SplitEase ML artifacts."""
from __future__ import annotations

import hashlib
import json
import pickle
from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

ROOT = Path(__file__).parent
ARTIFACTS = ROOT / "artifacts"
app = FastAPI(title="SplitEase ML Inference", version="2.0.0")


class ClassificationRequest(BaseModel):
    descriptions: list[str] = Field(min_length=1, max_length=50)


def load_model(name: str):
    report = json.loads((ARTIFACTS / "evaluation.json").read_text())
    expected = report.get("artifact_checksums", {}).get(name)
    path = ARTIFACTS / f"{name}.pkl"
    if not expected or not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise HTTPException(status_code=503, detail="Verified model artifact is unavailable.")
    with path.open("rb") as handle:
        return pickle.load(handle)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "ml-inference"}


@app.post("/v1/ml/classify")
def classify(request: ClassificationRequest) -> dict[str, object]:
    model = load_model("tfidf_logistic_regression")
    return {"model": "tfidf_logistic_regression", "version": "v2", "predictions": model.predict(request.descriptions).tolist()}
