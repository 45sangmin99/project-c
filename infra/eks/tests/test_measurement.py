import sys
import unittest
from pathlib import Path
from typing import ClassVar

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ops"))
from control import Hold
from measurement import estimate, validate_rates


class Measurement(unittest.TestCase):
    # Synthetic rates are test fixtures, not deployment defaults.
    rates: ClassVar[dict] = {
        "region": "ap-northeast-2",
        "currency": "USD",
        "effectiveOn": "2026-01-01",
        "cluster": 0.1,
        "nat": 0.2,
        "cache": 0.2,
        "alb": 0.1,
        "publicIpv4": 0.1,
        "instances": {"example": 0.3},
    }

    def test_integrate_by_sample_duration(self):
        samples = [
            {"time": 90, "attemptPods": 1, "nodes": [{"type": "example"}]},
            {"time": 1890, "attemptPods": 4, "nodes": [{"type": "example"}] * 2},
        ]
        data = estimate(self.rates, samples, 3690)
        self.assertEqual(data["instanceSeconds"], {"example": 5400})
        self.assertEqual(data["estimatedUsd"], 1.15)
        self.assertEqual(data["intervals"][1]["estimatedUsd"], 0.65)

    def test_no_invoice_with_missing_observations(self):
        data = estimate(
            self.rates,
            [{"time": 60, "attemptPods": 1, "nodes": [{"type": "other"}]}],
            100,
        )
        self.assertIsNone(data["estimatedUsd"])
        self.assertEqual(data["missingRates"], ["other"])
        self.assertIsNone(estimate(self.rates, [], 120)["estimatedUsd"])
        for bad in (
            None,
            {**self.rates, "cluster": -2},
            {**self.rates, "cache": False},
            {**self.rates, "instances": {"example": float("nan")}},
        ):
            with self.assertRaises(Hold):
                validate_rates(bad)
