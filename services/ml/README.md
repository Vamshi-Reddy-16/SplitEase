# SplitEase synthetic ML evaluation

This service evaluates deterministic, synthetic-only financial examples. The generated dataset is not user data and must not be presented as production performance. Run:

```bash
python3 services/ml/evaluate.py
```

The script writes a fingerprinted dataset, measured evaluation artifacts, and checksummed versioned model files under `services/ml/artifacts/`. It trains TF-IDF + Logistic Regression and TF-IDF + Linear SVM models, compares them with a DummyClassifier and keyword baseline, evaluates Isolation Forest on labeled synthetic outliers, and uses rolling-origin weekly forecasting. Install `scikit-learn` before running it.
