from __future__ import annotations

from pydantic import BaseModel, Field, field_validator


class LineItem(BaseModel):
    description: str = Field(min_length=1, max_length=300)
    quantity: float | None = Field(default=None, ge=0)
    unit_price_minor: int | None = Field(default=None, ge=0)
    amount_minor: int = Field(ge=0)


class ReceiptExtraction(BaseModel):
    merchant: str | None = Field(default=None, max_length=300)
    receipt_date: str | None = None
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    line_items: list[LineItem] = Field(default_factory=list, max_length=200)
    subtotal_minor: int | None = Field(default=None, ge=0)
    discount_minor: int = Field(default=0, ge=0)
    tax_minor: int = Field(default=0, ge=0)
    tip_minor: int = Field(default=0, ge=0)
    total_minor: int = Field(ge=0)
    uncertainty: list[str] = Field(default_factory=list, max_length=50)
    provenance: str = Field(default="fixture", max_length=80)

    @field_validator("currency")
    @classmethod
    def uppercase_currency(cls, value: str) -> str:
        return value.upper()


class ReceiptRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    mime_type: str
    content_base64: str = Field(min_length=1)
    provider: str = "fixture"


class ReceiptResponse(BaseModel):
    receipt_id: str
    duplicate: bool
    extraction: ReceiptExtraction
