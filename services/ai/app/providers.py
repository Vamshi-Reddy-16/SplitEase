import json
import os
from abc import ABC, abstractmethod

from .schemas import ReceiptExtraction


class ProviderUnavailable(RuntimeError):
    pass


class ReceiptProvider(ABC):
    @abstractmethod
    def extract(self, content: bytes, filename: str) -> ReceiptExtraction:
        raise NotImplementedError


class FixtureReceiptProvider(ReceiptProvider):
    """Deterministic provider for synthetic, explicitly labelled receipt fixtures."""

    def extract(self, content: bytes, filename: str) -> ReceiptExtraction:
        try:
            # Synthetic fixtures may carry a valid JPEG/PNG/PDF signature followed by JSON.
            # This keeps the upload boundary signature-aware while remaining deterministic.
            payload = json.loads(content[content.find(b"{"):].decode("utf-8"))
            return ReceiptExtraction.model_validate({**payload, "provenance": "fixture"})
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
            raise ValueError("Fixture receipts must contain a valid synthetic JSON extraction fixture.") from exc


class GeminiReceiptProvider(ReceiptProvider):
    def __init__(self) -> None:
        self.api_key = os.getenv("SPLITEASE_GEMINI_API_KEY")
        self.model = os.getenv("SPLITEASE_GEMINI_MODEL", "gemini-2.0-flash")
        if not self.api_key:
            raise ProviderUnavailable("Gemini is unavailable: SPLITEASE_GEMINI_API_KEY is not configured.")

    def extract(self, content: bytes, filename: str) -> ReceiptExtraction:
        # The official SDK is intentionally imported only when the provider is requested.
        from google import genai

        client = genai.Client(api_key=self.api_key)
        response = client.models.generate_content(
            model=self.model,
            contents=[{"mime_type": "application/octet-stream", "data": content}, "Extract the receipt as JSON matching the ReceiptExtraction schema."],
            config={"response_mime_type": "application/json"},
        )
        return ReceiptExtraction.model_validate_json(response.text).model_copy(update={"provenance": f"gemini:{self.model}"})


def provider_for(name: str) -> ReceiptProvider:
    if name == "fixture":
        return FixtureReceiptProvider()
    if name == "gemini":
        return GeminiReceiptProvider()
    raise ProviderUnavailable(f"Unknown receipt provider: {name}")
