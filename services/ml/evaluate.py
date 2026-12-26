"""Reproducible synthetic categorization, forecasting, and anomaly baselines."""
from __future__ import annotations

import csv
import hashlib
import json
import math
import random
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).parent
ARTIFACTS = ROOT / "artifacts"
ARTIFACTS.mkdir(parents=True, exist_ok=True)
SEED = 20261226
CATEGORIES = ("food", "transport", "lodging", "utilities")


def make_dataset() -> list[dict[str, object]]:
    rng = random.Random(SEED)
    words = {"food": ["dinner", "groceries", "cafe"], "transport": ["taxi", "metro", "fuel"], "lodging": ["hotel", "hostel", "stay"], "utilities": ["internet", "electricity", "water"]}
    start = date(2024, 1, 1)
    rows = []
    for index in range(240):
        category = CATEGORIES[index % len(CATEGORIES)]
        amount = {"food": 800, "transport": 500, "lodging": 3500, "utilities": 1200}[category] + rng.randint(-200, 400)
        rows.append({"date": (start + timedelta(days=index * 2)).isoformat(), "description": rng.choice(words[category]), "category": category, "amount_minor": amount})
    return rows


def macro_f1(actual: list[str], predicted: list[str]) -> float:
    scores = []
    for category in CATEGORIES:
        tp = sum(a == category and p == category for a, p in zip(actual, predicted))
        fp = sum(a != category and p == category for a, p in zip(actual, predicted))
        fn = sum(a == category and p != category for a, p in zip(actual, predicted))
        precision = tp / (tp + fp) if tp + fp else 0
        recall = tp / (tp + fn) if tp + fn else 0
        scores.append(2 * precision * recall / (precision + recall) if precision + recall else 0)
    return sum(scores) / len(scores)


def classify(rows: list[dict[str, object]]) -> dict[str, object]:
    train, test = rows[:180], rows[180:]
    majority = Counter(str(row["category"]) for row in train).most_common(1)[0][0]
    majority_predictions = [majority] * len(test)
    keywords = {"dinner": "food", "groceries": "food", "cafe": "food", "taxi": "transport", "metro": "transport", "fuel": "transport", "hotel": "lodging", "hostel": "lodging", "stay": "lodging", "internet": "utilities", "electricity": "utilities", "water": "utilities"}
    keyword_predictions = [keywords.get(str(row["description"]), majority) for row in test]
    actual = [str(row["category"]) for row in test]
    return {"dataset": "synthetic-v1", "test_count": len(test), "majority": {"accuracy": sum(a == p for a, p in zip(actual, majority_predictions)) / len(actual), "macro_f1": macro_f1(actual, majority_predictions)}, "keyword_baseline": {"accuracy": sum(a == p for a, p in zip(actual, keyword_predictions)) / len(actual), "macro_f1": macro_f1(actual, keyword_predictions), "confusion_matrix": {category: {pred: sum(a == category and p == pred for a, p in zip(actual, keyword_predictions)) for pred in CATEGORIES} for category in CATEGORIES}}}


def forecasts(rows: list[dict[str, object]]) -> dict[str, object]:
    values = [int(row["amount_minor"]) for row in rows]
    train, test = values[:200], values[200:]
    naive = [train[-1]] * len(test)
    moving = [sum(train[-7:]) / 7] * len(test)
    alpha = 0.3
    level = float(train[0])
    for value in train[1:]: level = alpha * value + (1 - alpha) * level
    exponential = [level] * len(test)
    def metrics(predicted: list[float]) -> dict[str, float]:
        errors = [actual - estimate for actual, estimate in zip(test, predicted)]
        return {"mae_minor": sum(abs(error) for error in errors) / len(errors), "rmse_minor": math.sqrt(sum(error * error for error in errors) / len(errors))}
    return {"train_count": len(train), "test_count": len(test), "naive": metrics(naive), "moving_average_7": metrics(moving), "exponential_smoothing": metrics(exponential), "uncertainty": {"method": "residual standard deviation", "value_minor": math.sqrt(sum((value - sum(train) / len(train)) ** 2 for value in train) / len(train))}}


def anomalies(rows: list[dict[str, object]]) -> dict[str, object]:
    amounts = [int(row["amount_minor"]) for row in rows]
    mean = sum(amounts) / len(amounts)
    deviation = math.sqrt(sum((amount - mean) ** 2 for amount in amounts) / len(amounts))
    flagged = [{"index": index, "reason": "amount exceeds 3 standard deviations", "amount_minor": amount} for index, amount in enumerate(amounts) if deviation and abs(amount - mean) > 3 * deviation]
    duplicates = [key for key, count in Counter((row["date"], row["description"], row["amount_minor"]) for row in rows).items() if count > 1]
    return {"statistical_flags": flagged, "duplicate_candidates": [list(item) for item in duplicates], "method": "interpretable z-score and exact-key duplicate candidates"}


def main() -> None:
    rows = make_dataset()
    dataset_path = ARTIFACTS / "synthetic-expenses.csv"
    with dataset_path.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["date", "description", "category", "amount_minor"], lineterminator="\n")
        writer.writeheader(); writer.writerows(rows)
    fingerprint = hashlib.sha256(dataset_path.read_bytes()).hexdigest()
    report = {"evaluation_date": date.today().isoformat(), "seed": SEED, "dataset_fingerprint": fingerprint, "synthetic_only": True, "classification": classify(rows), "forecasting": forecasts(rows), "anomaly_detection": anomalies(rows)}
    (ARTIFACTS / "evaluation.json").write_text(json.dumps(report, indent=2) + "\n")
    (ARTIFACTS / "MODEL_CARD.md").write_text(f"# Synthetic baseline model card\n\nDataset fingerprint: `{fingerprint}`\n\nAll examples are generated synthetic data. Metrics are offline baselines and are not user or production performance.\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__": main()
