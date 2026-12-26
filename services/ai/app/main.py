import base64
import hashlib
import json
import os
import secrets
from pathlib import Path

from fastapi import FastAPI, HTTPException

from .providers import ProviderUnavailable, provider_for
from .schemas import ReceiptExtraction, ReceiptRequest, ReceiptResponse

MAX_RECEIPT_BYTES = 10 * 1024 * 1024
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "application/pdf"}
STORAGE_ROOT = Path(os.getenv("SPLITEASE_RECEIPT_STORAGE", "services/ai/data/receipts"))
STORAGE_ROOT.mkdir(parents=True, exist_ok=True)
app = FastAPI(title="SplitEase Receipt Intelligence", version="0.1.0")
seen_hashes: dict[str, str] = {}


def validate_arithmetic(extraction: ReceiptExtraction) -> ReceiptExtraction:
    line_total = sum(item.amount_minor for item in extraction.line_items)
    if extraction.subtotal_minor is not None and line_total != extraction.subtotal_minor:
        raise HTTPException(status_code=422, detail="Receipt line items do not reconcile to subtotal.")
    if extraction.subtotal_minor is not None:
        expected = extraction.subtotal_minor - extraction.discount_minor + extraction.tax_minor + extraction.tip_minor
        if expected != extraction.total_minor:
            raise HTTPException(status_code=422, detail="Receipt subtotal, adjustments, and total do not reconcile.")
    return extraction


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "receipt-intelligence"}


@app.post("/v1/receipts/extract", response_model=ReceiptResponse)
def extract_receipt(request: ReceiptRequest) -> ReceiptResponse:
    if request.mime_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=415, detail="Unsupported receipt MIME type.")
    try:
        content = base64.b64decode(request.content_base64, validate=True)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Receipt content is not valid base64.") from exc
    if len(content) > MAX_RECEIPT_BYTES:
        raise HTTPException(status_code=413, detail="Receipt exceeds the upload limit.")
    digest = hashlib.sha256(content).hexdigest()
    duplicate = digest in seen_hashes
    receipt_id = seen_hashes.setdefault(digest, secrets.token_urlsafe(18))
    path = STORAGE_ROOT / f"{receipt_id}.bin"
    if not path.exists():
        path.write_bytes(content)
    try:
        extraction = validate_arithmetic(provider_for(request.provider).extract(content, request.filename))
    except ProviderUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return ReceiptResponse(receipt_id=receipt_id, duplicate=duplicate, extraction=extraction)
