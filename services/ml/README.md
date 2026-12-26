# SplitEase synthetic ML evaluation

This service evaluates deterministic, synthetic-only financial examples. The generated dataset is not user data and must not be presented as production performance. Run:

```bash
python3 services/ml/evaluate.py
```

The script writes a fingerprinted dataset and measured evaluation artifacts under `services/ml/artifacts/`. Optional scikit-learn experiments can be added through `requirements.txt`; the standard-library baselines remain reproducible without external services.
