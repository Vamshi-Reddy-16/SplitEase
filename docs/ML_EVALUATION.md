# SplitEase ML evaluation

`services/ml/evaluate.py` generates a deterministic synthetic dataset with seed `20261226`, writes its SHA-256 fingerprint, and evaluates classification, chronological forecasting, and interpretable anomaly baselines. The current artifact contains 320 synthetic records, a 192-record training set, and a 128-record held-out classification set using separate template families. Metrics are synthetic-only and must not be interpreted as production financial performance.

The evaluated classifiers are DummyClassifier, the existing keyword baseline, TF-IDF plus Logistic Regression, and TF-IDF plus Linear SVM. The current measured results are retained in `services/ml/artifacts/evaluation.json`; the keyword baseline remains strongest on this synthetic holdout, so it is not replaced by a weaker trained model. Both trained artifacts are versioned and SHA-256 verified before inference.

Current measured synthetic run:

- Majority classifier: accuracy `0.25`, macro-F1 `0.10`.
- Keyword baseline: accuracy `1.00`, macro-F1 `1.00`.
- Naive forecast: MAE `826.45` paise, RMSE `1246.68` paise.
- No statistical anomaly flags or duplicate candidates in this generated dataset.

These values are offline synthetic benchmarks, not user-data performance. The API exposes the generated artifact to the authenticated analytics page. Scikit-learn requirements are declared for the next model-comparison iteration; no unmeasured model is presented as implemented.
