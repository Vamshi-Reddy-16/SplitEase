import unittest

from evaluate import classify, forecasts, make_dataset


class MlPipelineTests(unittest.TestCase):
    def test_family_held_out_models_and_forecasts_are_measured(self):
        rows = make_dataset()
        classification = classify(rows)
        self.assertGreater(classification["test_count"], 0)
        self.assertIn("tfidf_logistic_regression", classification["models"])
        self.assertIn("tfidf_linear_svm", classification["models"])
        self.assertEqual(forecasts(rows)["status"], "evaluated")


if __name__ == "__main__":
    unittest.main()
