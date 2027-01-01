import json
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml

ROOT = Path(__file__).resolve().parents[1] / "monitoring"
sys.path.insert(0, str(ROOT))

import probe


class Monitoring(unittest.TestCase):
    def test_anonymous_workload_metrics(self):
        def read(path):
            if path.endswith("/status"):
                return {"status": {"availableReplicas": 0 if "/relay/" in path else 1}}
            if path == "/api/v1/nodes":
                return {
                    "items": [
                        {
                            "metadata": {"name": "private"},
                            "status": {"allocatable": {"memory": "2Gi"}},
                        }
                    ]
                }
            if "metrics.k8s.io" in path:
                return {
                    "items": [
                        {"metadata": {"name": "private"}, "usage": {"memory": "1024Mi"}}
                    ]
                }
            if path.endswith("/jobs"):
                return {"items": [{"status": {"failed": 1}}]}
            return {
                "items": [
                    {
                        "reason": "FailedCreate",
                        "lastTimestamp": "2026-01-01T00:00:00Z",
                        "message": "private",
                    },
                    {"reason": "FailedCreate", "lastTimestamp": "2025-12-31T03:00:00Z"},
                ]
            }

        result = probe.observe_workloads(read, 1767225640)
        self.assertEqual(result['sphinx_service_ready{service="relay"}'], 0)
        self.assertEqual(result["sphinx_peak_node_memory_ratio"], 0.5)
        self.assertEqual(result["sphinx_recent_pod_failures"], 1)
        self.assertEqual(result["sphinx_failed_jobs"], 1)
        self.assertNotIn("private", json.dumps(result))

    @patch.dict(
        "os.environ",
        {"AWS_ACCOUNT_ID": "000000000000", "SPHINX_ORIGIN": "https://example.test"},
    )
    def test_budget_and_db(self):
        amount = {"Unit": "USD", "Amount": "1.5"}
        with patch.object(
            probe,
            "aws",
            return_value={
                "Budget": {
                    "BudgetLimit": amount,
                    "CalculatedSpend": {"ActualSpend": amount},
                    "TimeUnit": "MONTHLY",
                }
            },
        ):
            self.assertEqual(probe.budget_metrics()["sphinx_monthly_cost_usd"], 1.5)
        with patch.object(
            probe,
            "request",
            side_effect=[b"ok", b'{"service":"api","status":"ok"}', OSError()],
        ):
            data = {}
            probe.site_metrics(data)
            self.assertEqual(
                data,
                {
                    "sphinx_web_reachable": 1,
                    "sphinx_api_reachable": 1,
                    "sphinx_db_reachable": 0,
                },
            )

    @patch.dict("os.environ", {"AWS_ACCOUNT_ID": "111111111111"})
    def test_active_custom_budget_is_not_reported_as_monthly(self):
        budget = {
            "BudgetType": "COST",
            "TimeUnit": "CUSTOM",
            "TimePeriod": {"Start": "2026-12-01T00:00:00Z", "End": "2027-01-31T00:00:00Z"},
            "BudgetLimit": {"Unit": "USD", "Amount": "50"},
            "CalculatedSpend": {"ActualSpend": {"Unit": "USD", "Amount": "23.5"}},
        }
        with patch.object(probe, "aws", return_value={"Budget": budget}):
            with patch.object(probe.time, "time", return_value=1798675200):
                self.assertEqual(probe.budget_metrics(), {
                    "sphinx_budget_cost_usd": 23.5,
                    "sphinx_budget_limit_usd": 50.0,
                })
            with patch.object(probe.time, "time", return_value=0), self.assertRaises(ValueError):
                probe.budget_metrics()

    def test_absence_is_distinct_from_lost_read_access(self):
        data = {}
        missing = subprocess.CalledProcessError(1, [], stderr=b"(ResourceNotFoundException)")
        with patch.object(probe, "aws", side_effect=missing) as call:
            probe.cluster_metrics(data)
            call.assert_called_once_with("eks", "describe-cluster", "--name", "sphinx-dev")
        self.assertEqual(data, {"sphinx_cluster_present": 0})
        denied = subprocess.CalledProcessError(1, [], stderr=b"(AccessDenied)")
        with patch.object(probe, "aws", side_effect=denied), self.assertRaises(subprocess.CalledProcessError):
            probe.cluster_metrics({})

    def test_no_new_storage_or_public_listeners(self):
        conf = yaml.safe_load((ROOT / "compose.yaml").read_text(encoding="utf-8"))
        self.assertEqual(len(conf["volumes"]), 3)
        self.assertNotIn("discord", conf["secrets"])
        local = yaml.safe_load((ROOT / "alertmanager-local.yml").read_text(encoding="utf-8"))
        self.assertEqual(local["receivers"], [{"name": local["route"]["receiver"]}])
        overlay = yaml.safe_load((ROOT / "compose.discord.yaml").read_text(encoding="utf-8"))
        self.assertEqual(overlay["services"]["alerts"]["secrets"], ["discord"])
        for service in conf["services"].values():
            self.assertIn("mem_limit", service)
            self.assertEqual(service["network_mode"], "host")
            self.assertNotIn("ports", service)
            self.assertIn("127.0.0.1", json.dumps(service))
        store = yaml.safe_load((ROOT / "prometheus.yml").read_text(encoding="utf-8"))
        self.assertEqual(
            store["storage"]["tsdb"]["retention"], {"time": "30d", "size": "5GB"}
        )
        dashboard = json.loads(
            (ROOT / "dashboards" / "sphinx.json").read_text(encoding="utf-8")
        )
        self.assertEqual(len(dashboard["panels"]), 6)
