import base64
import json
import unittest

from app.main import app, validate_arithmetic
from app.schemas import ReceiptExtraction


class ReceiptContractTests(unittest.TestCase):
    def test_fixture_reconciles(self) -> None:
        extraction = ReceiptExtraction(
            merchant="Synthetic Cafe",
            currency="INR",
            line_items=[{"description": "Meal", "amount_minor": 10000}],
            subtotal_minor=10000,
            total_minor=11800,
            tax_minor=1800,
        )
        self.assertEqual(validate_arithmetic(extraction).total_minor, 11800)

    def test_fixture_payload_is_json_serializable(self) -> None:
        payload = {"merchant": "Synthetic", "currency": "INR", "line_items": [], "total_minor": 0}
        self.assertTrue(base64.b64decode(base64.b64encode(json.dumps(payload).encode())))


if __name__ == "__main__":
    unittest.main()
