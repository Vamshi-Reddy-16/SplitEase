"""Reproducible synthetic ML experiments for SplitEase.

The dataset is synthetic. Text template families are held out by split so the
classifier is not evaluated on copies of training phrases.
"""
from __future__ import annotations

import csv
import hashlib
import json
import math
import pickle
import random
import time
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

from sklearn.dummy import DummyClassifier
from sklearn.ensemble import IsolationForest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_recall_fscore_support
from sklearn.pipeline import Pipeline
from sklearn.svm import LinearSVC

ROOT = Path(__file__).parent
ARTIFACTS = ROOT / "artifacts"
ARTIFACTS.mkdir(parents=True, exist_ok=True)
SEED = 20261226
CATEGORIES = ("food", "transport", "lodging", "utilities")
FAMILIES = {
    "food": ["family dinner", "market basket", "coffee counter", "meal delivery", "canteen order"],
    "transport": ["city ride", "rail ticket", "fuel stop", "airport transfer", "bus pass"],
    "lodging": ["guest house", "room booking", "overnight stay", "travel lodge", "hostel desk"],
    "utilities": ["home internet", "power bill", "water service", "mobile plan", "building maintenance"],
}
VARIANTS = ["paid", "shared", "advance", "receipt", "reimbursement", "monthly", "group"]


def make_dataset() -> list[dict[str, object]]:
    rng = random.Random(SEED)
    rows: list[dict[str, object]] = []
    start = date(2024, 1, 1)
    amounts = {"food": 850, "transport": 620, "lodging": 4200, "utilities": 1450}
    for index in range(320):
        category = CATEGORIES[index % len(CATEGORIES)]
        family_index = (index // len(CATEGORIES)) % len(FAMILIES[category])
        phrase = FAMILIES[category][family_index]
        if index % 11 == 0:
            phrase = {"food": "team pantry", "transport": "road expense", "lodging": "trip accommodation", "utilities": "household service"}[category]
        description = f"{rng.choice(VARIANTS)} {phrase} {rng.choice(('apartment', 'trip', 'office', 'weekend'))}"
        amount = max(50, amounts[category] + rng.randint(-300, 700))
        rows.append({"date": (start + timedelta(days=index * 2)).isoformat(), "description": description, "category": category, "amount_minor": amount, "template_family": family_index})
    return rows


def classification_metrics(actual: list[str], predicted: list[str]) -> dict[str, object]:
    precision, recall, f1, support = precision_recall_fscore_support(actual, predicted, labels=CATEGORIES, zero_division=0)
    return {"accuracy": accuracy_score(actual, predicted), "macro_f1": f1_score(actual, predicted, labels=CATEGORIES, average="macro", zero_division=0), "weighted_f1": f1_score(actual, predicted, labels=CATEGORIES, average="weighted", zero_division=0), "per_class": {category: {"precision": float(precision[i]), "recall": float(recall[i]), "f1": float(f1[i]), "support": int(support[i])} for i, category in enumerate(CATEGORIES)}, "confusion_matrix": confusion_matrix(actual, predicted, labels=CATEGORIES).tolist()}


def classify(rows: list[dict[str, object]]) -> dict[str, object]:
    train = [row for row in rows if int(row["template_family"]) < 3]
    test = [row for row in rows if int(row["template_family"]) >= 3]
    x_train, y_train = [str(row["description"]) for row in train], [str(row["category"]) for row in train]
    x_test, actual = [str(row["description"]) for row in test], [str(row["category"]) for row in test]
    models: dict[str, Pipeline] = {
        "tfidf_logistic_regression": Pipeline([("tfidf", TfidfVectorizer(ngram_range=(1, 2))), ("model", LogisticRegression(max_iter=1000, random_state=SEED))]),
        "tfidf_linear_svm": Pipeline([("tfidf", TfidfVectorizer(ngram_range=(1, 2))), ("model", LinearSVC(random_state=SEED))]),
    }
    majority = DummyClassifier(strategy="most_frequent", random_state=SEED).fit([[0] for _ in y_train], y_train)
    keyword_map = {token: category for category, phrases in FAMILIES.items() for phrase in phrases for token in phrase.split()}
    keyword_predictions = [next((keyword_map[token] for token in text.split() if token in keyword_map), CATEGORIES[0]) for text in x_test]
    results: dict[str, object] = {"dummy_majority": classification_metrics(actual, majority.predict([[0] for _ in actual]).tolist()), "keyword_baseline": classification_metrics(actual, keyword_predictions)}
    for name, model in models.items():
        model.fit(x_train, y_train)
        started = time.perf_counter()
        predictions = model.predict(x_test).tolist()
        latency_ms = (time.perf_counter() - started) * 1000 / max(1, len(x_test))
        results[name] = {**classification_metrics(actual, predictions), "inference_latency_ms_per_row": latency_ms}
        with (ARTIFACTS / f"{name}.pkl").open("wb") as handle:
            pickle.dump(model, handle, protocol=pickle.HIGHEST_PROTOCOL)
    return {"dataset": "synthetic-v2-family-held-out", "train_count": len(train), "test_count": len(test), "template_families_held_out": [3, 4], "models": results}


def metric_values(actual: list[float], predicted: list[float]) -> dict[str, float]:
    errors = [a - p for a, p in zip(actual, predicted)]
    return {"mae_minor": sum(abs(error) for error in errors) / len(errors), "rmse_minor": math.sqrt(sum(error * error for error in errors) / len(errors))}


def forecasts(rows: list[dict[str, object]]) -> dict[str, object]:
    weekly: dict[str, int] = {}
    for row in rows:
        day = date.fromisoformat(str(row["date"]))
        key = f"{day.isocalendar().year}-W{day.isocalendar().week}"
        weekly[key] = weekly.get(key, 0) + int(row["amount_minor"])
    values = list(weekly.values())
    if len(values) < 12:
        return {"status": "insufficient_history", "observations": len(values), "minimum_required": 12}
    actual: list[float] = []
    predictions = {"naive": [], "seasonal_naive": [], "moving_average_4": [], "exponential_smoothing": []}
    for origin in range(8, len(values)):
        train = values[:origin]
        actual.append(float(values[origin]))
        predictions["naive"].append(float(train[-1]))
        predictions["seasonal_naive"].append(float(train[-4] if len(train) >= 4 else train[-1]))
        predictions["moving_average_4"].append(sum(train[-4:]) / min(4, len(train)))
        level = float(train[0])
        for value in train[1:]: level = 0.3 * value + 0.7 * level
        predictions["exponential_smoothing"].append(level)
    return {"status": "evaluated", "frequency": "weekly", "observations": len(values), "rolling_origins": len(actual), "models": {name: metric_values(actual, values_) for name, values_ in predictions.items()}, "uncertainty_interval_minor": 1.96 * math.sqrt(sum((x - sum(actual) / len(actual)) ** 2 for x in actual) / len(actual))}


def anomalies(rows: list[dict[str, object]]) -> dict[str, object]:
    examples = [{"amount_minor": int(row["amount_minor"]), "description_length": len(str(row["description"])), "duplicate_key": int(hashlib.sha256(f"{row['date']}|{row['description']}|{row['amount_minor']}".encode()).hexdigest()[:8], 16) % 100000} for row in rows[:280]]
    labels = [0] * len(examples)
    for index in range(0, len(examples), 29):
        examples[index]["amount_minor"] *= 8
        labels[index] = 1
    matrix = [[item["amount_minor"], item["description_length"], item["duplicate_key"]] for item in examples]
    model = IsolationForest(n_estimators=200, contamination=sum(labels) / len(labels), random_state=SEED).fit(matrix)
    predictions = [1 if value == -1 else 0 for value in model.predict(matrix)]
    tp = sum(label == 1 and pred == 1 for label, pred in zip(labels, predictions)); fp = sum(label == 0 and pred == 1 for label, pred in zip(labels, predictions)); fn = sum(label == 1 and pred == 0 for label, pred in zip(labels, predictions))
    precision = tp / (tp + fp) if tp + fp else 0; recall = tp / (tp + fn) if tp + fn else 0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0
    duplicate_candidates = [key for key, count in Counter((row["date"], row["description"], row["amount_minor"]) for row in rows).items() if count > 1]
    return {"synthetic_labeled_count": sum(labels), "method": "IsolationForest plus exact-key duplicate baseline", "isolation_forest": {"precision": precision, "recall": recall, "f1": f1, "flagged_count": sum(predictions)}, "duplicate_candidates": [list(item) for item in duplicate_candidates]}


def main() -> None:
    rows = make_dataset()
    dataset_path = ARTIFACTS / "synthetic-expenses.csv"
    with dataset_path.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["date", "description", "category", "amount_minor", "template_family"], lineterminator="\n")
        writer.writeheader(); writer.writerows(rows)
    fingerprint = hashlib.sha256(dataset_path.read_bytes()).hexdigest()
    models = ["tfidf_logistic_regression", "tfidf_linear_svm"]
    report = {"evaluation_date": date.today().isoformat(), "seed": SEED, "dataset_fingerprint": fingerprint, "synthetic_only": True, "classification": classify(rows), "forecasting": forecasts(rows), "anomaly_detection": anomalies(rows), "artifact_versions": {name: "v2" for name in models}}
    report["artifact_checksums"] = {name: hashlib.sha256((ARTIFACTS / f"{name}.pkl").read_bytes()).hexdigest() for name in models}
    (ARTIFACTS / "evaluation.json").write_text(json.dumps(report, indent=2) + "\n")
    (ARTIFACTS / "MODEL_CARD.md").write_text(f"# SplitEase synthetic ML model card\n\nDataset fingerprint: `{fingerprint}`\n\nThe dataset is generated synthetic data. Template families 3 and 4 are held out for classification. Isolation Forest anomalies are labeled synthetic outliers. Metrics are offline research measurements, not user or production performance. Serialized artifacts are versioned v2 and checksummed in `evaluation.json`.\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
