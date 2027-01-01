"""Production isolation and cold start/stop contracts. No AWS credentials."""

import json
from pathlib import Path
import sys
import unittest
from unittest.mock import MagicMock, patch

import kubernetes_validate
import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ops"))

from control import Hold
import prod
from prod_config import release_images, TEST_HOST, shared_network
from prod_remote import delivery_policy
import prod_host
import prod_database
from prod_state import validate_plan
import release

ACCOUNT = "000000000000"
TRIAL = "sphinx-prod-trial-0123456789"
RUN = "sphinx-prod-live-abcdef0123"
SHA = "e" * 40
DIGEST = "sha256:" + "a" * 64


def live_values():
    values = json.loads((ROOT / "tests/fixture.json").read_text(encoding="utf-8"))
    values.update(yaml.safe_load((ROOT / "chart/values-prod.yaml").read_text(encoding="utf-8")))
    values.update(runtimeId=RUN, monitoring={"enabled": True})
    return values


class Deployment(unittest.TestCase):
    def test_production_manifests(self):
        main, items = release.render(live_values(), "prod")
        docs = [doc for doc in yaml.safe_load_all(main) if doc]
        services = {name: yaml.safe_load(doc) for name, doc in items.items()}
        policies = [d for d in docs if d["kind"] == "PodDisruptionBudget"]
        hpas = [d for d in docs if d["kind"] == "HorizontalPodAutoscaler"]
        self.assertEqual(len(policies), 4)
        self.assertEqual(len(hpas), 4)
        for doc in docs + list(services.values()):
            if "namespace" in doc["metadata"]:
                self.assertIn(doc["metadata"]["namespace"], ["prod", "sphinx-attempts-prod"])
            if doc["apiVersion"].split("/")[0] not in ["karpenter.k8s.aws", "karpenter.sh", "elbv2.k8s.aws"]:
                kubernetes_validate.validate(doc, "1.36.0", strict=True)
        for name, service in services.items():
            self.assertEqual(service["spec"]["replicas"], 2)
            pod = service["spec"]["template"]["spec"]
            if name != "worker":
                self.assertEqual(pod["containers"][0]["lifecycle"]["preStop"]["sleep"]["seconds"], 15)
                self.assertGreaterEqual(pod["terminationGracePeriodSeconds"], 60)
            else:
                self.assertEqual(pod["terminationGracePeriodSeconds"], 150)
            first = pod["topologySpreadConstraints"][0]
            self.assertEqual(first["topologyKey"], "topology.kubernetes.io/zone")
            self.assertEqual(first["minDomains"], 2)
            self.assertEqual(first["matchLabelKeys"], ["pod-template-hash"])
            self.assertEqual(first["whenUnsatisfiable"], "DoNotSchedule")
            hpa = next(h for h in hpas if h["spec"]["scaleTargetRef"]["name"] == name)
            self.assertEqual(hpa["spec"]["minReplicas"], 2)
            self.assertGreater(hpa["spec"]["maxReplicas"], 2)
            self.assertEqual(next(p for p in policies if p["metadata"]["name"] == name)["spec"]["maxUnavailable"], 1)

    def test_reject_wrong_namespace_missing_ha_and_dev_shared_storage(self):
        for wrong in ({"cluster": "sphinx-dev"}, {"runtimeId": "sphinx-dev-1"},
                      {"sharedMaterialsBucket": "dev"}, {"replicas": {"api": 1}},
                      {"pool": {"compatibilityVerified": False}}):
            with self.subTest(wrong=wrong), self.assertRaises(Hold):
                release.render({**live_values(), **wrong}, "prod")
        with self.assertRaises(Hold):
            release.render(live_values(), "dev")

    def test_delivery_namespace_and_permissions(self):
        access = delivery_policy(ACCOUNT)
        self.assertNotIn("sphinx/dev-", access)
        self.assertNotIn("sphinx:dev-release", access)
        self.assertNotIn("namespace: dev", access)
        self.assertIn("sphinx/prod-eks@sha256", access)
        docs = list(yaml.safe_load_all(access))
        for doc in docs:
            kubernetes_validate.validate(doc, "1.36.0", strict=True)
        self.assertEqual(docs[0]["rules"][0]["verbs"], ["get", "patch"])
        self.assertEqual(docs[0]["rules"][0]["resources"], ["deployments"])
        self.assertEqual(set(docs[0]["rules"][0]["resourceNames"]), set(release.ORDER))

    def test_release_always_uses_the_production_registry_and_exact_commit(self):
        state = MagicMock(account=ACCOUNT, trial=False)
        ecr = state.session.client.return_value
        ecr.describe_images.return_value = {"imageDetails": [{"imageDigest": DIGEST}]}
        attempts = {n: DIGEST for n in ("gateway", "runner", "sidecar")}
        images = release_images(state, SHA, attempts)
        self.assertEqual(len(images), 5)
        self.assertTrue(all(v.endswith("/sphinx/prod-eks@" + DIGEST) for v in images.values()))
        self.assertEqual([c.kwargs["imageIds"][0]["imageTag"] for c in ecr.describe_images.call_args_list[:2]],
                         ["api-prod-" + SHA, "web-prod-" + SHA])
        with self.assertRaises(Hold):
            release_images(state, SHA, {})
        with self.assertRaises(Hold):
            release_images(state, "main", attempts)


class Guardrails(unittest.TestCase):
    def plan(self, name=TRIAL):
        return {"complete": True, "variables": {"account_id": {"value": ACCOUNT},
                "environment": {"value": "prod"}, "private_trial": {"value": name == TRIAL},
                "runtime_id": {"value": name}, "trial_id": {"value": name[-10:] if name == TRIAL else ""}},
                "resource_changes": [{"address": "aws_eks_cluster.main", "type": "aws_eks_cluster",
                    "change": {"actions": ["delete"], "before": {"name": "sphinx-prod", "tags_all": {
                        "Environment": "prod", "ManagedBy": "sphinx-runtime", "SphinxRuntime": name}}}}]}

    def test_no_live_data_deletions_or_automatic_replacements(self):
        for operation in [["update"], ["create", "delete"], ["delete", "create"], ["delete"]]:
            plan = self.plan()
            plan["resource_changes"][0]["change"]["actions"] = operation
            with self.assertRaises(Hold):
                validate_plan(plan, "runtime", ACCOUNT, TRIAL, TRIAL, False)
        with self.assertRaises(Hold):
            validate_plan(self.plan(), "production", ACCOUNT, "sphinx-prod", RUN, True)
        with self.assertRaises(Hold):
            prod.cleanup(MagicMock(trial=False))

    def test_foreign_ownership_or_wrong_cluster_blocks_stop(self):
        self.assertEqual(validate_plan(self.plan(), "runtime", ACCOUNT, TRIAL, TRIAL, True),
                         ["aws_eks_cluster.main"])
        for key, wrong in [("name", "sphinx-dev"), ("tags_all", {}), ("cluster_name", "sphinx-dev")]:
            plan = self.plan()
            plan["resource_changes"][0]["change"]["before"][key] = wrong
            with self.assertRaises(Hold):
                validate_plan(plan, "runtime", ACCOUNT, TRIAL, TRIAL, True)
        with self.assertRaises(Hold):
            validate_plan(self.plan(), "runtime", "111111111111", TRIAL, TRIAL, True)

    def test_active_attempt_reopens_admission_and_prevents_teardown(self):
        state = MagicMock(trial=False)
        base = {"network": {}, "worker_cidrs": {}, "shared_db": {"vpc_id": "vpc-data", "security_group": "sg-db", "subnets": {}}}
        state.read.side_effect = lambda key: {"runtime_id": RUN, "network": {}, "shared_db": shared_network(base)
            } if key == prod.CONFIG else {"phase": "ready", "runtime": RUN}
        state.outputs.side_effect = lambda area: {"base": base} if area == "production" else {"release": {}}
        with patch.object(prod, "inventory"), patch.object(prod, "delivery", return_value={"runtime": RUN}), \
                patch.object(prod, "remote", side_effect=[Hold("active"), None]) as host, \
                patch.object(prod, "remove_runtime") as remove:
            with self.assertRaisesRegex(Hold, "active"):
                prod.stop(state)
            self.assertEqual([c.args[1] for c in host.call_args_list], ["drain", "reopen"])
            state.session.client.return_value.delete_parameter.assert_not_called()
            remove.assert_not_called()
            state.session.client.return_value.stop_db_instance.assert_not_called()

    def test_missing_ssm_plugin_or_occupied_port_prevents_tunnel(self):
        with patch.object(prod.shutil, "which", return_value=None), patch.object(prod.socket, "socket") as sock:
            with self.assertRaisesRegex(Hold, "Session Manager"):
                prod.check_db_tunnel()
            sock.assert_not_called()
        with patch.object(prod.shutil, "which", return_value="plugin"), patch.object(prod.socket, "socket") as sock:
            client = sock.return_value.__enter__.return_value
            client.bind.side_effect = OSError("in use")
            with self.assertRaisesRegex(Hold, "15432"):
                prod.check_db_tunnel()
            client.bind.assert_called_once_with(("127.0.0.1", 15432))

    def test_preflight_reads_only_secret_metadata(self):
        state = MagicMock(trial=False)
        sm = state.session.client.return_value
        sm.describe_secret.side_effect = lambda SecretId: {
            "Name": SecretId, "VersionIdsToStages": {"current": ["AWSCURRENT"]}}
        prod.check_secret_metadata(state)
        self.assertEqual({c.kwargs["SecretId"] for c in sm.describe_secret.call_args_list},
                         {"/sphinx/prod/eks/" + name for name in
                          ("api-env", "web-env", "worker-env", "relay-env", "ops", "collector")})
        sm.get_secret_value.assert_not_called()
        sm.describe_secret.side_effect = lambda SecretId: {"Name": SecretId, "VersionIdsToStages": {}}
        with self.assertRaisesRegex(Hold, "not ready"):
            prod.check_secret_metadata(state)
        with self.assertRaises(Hold):
            prod.check_secret_metadata(MagicMock(trial=True))

    def test_one_spare_eip_is_not_enough_for_live(self):
        state = MagicMock(trial=False)
        service = state.session.client.return_value
        service.describe_addresses.return_value = {"Addresses": [{}] * 4}
        service.get_service_quota.return_value = {"Quota": {"Value": 5}}
        with self.assertRaisesRegex(Hold, "need 2 free"):
            prod.quota(state)
        state.trial = True
        prod.quota(state)
        service.release_address.assert_not_called()

    def test_only_an_empty_prelaunch_can_drain_without_a_database(self):
        ctx = {"trial": False, "action": "drain", "prelaunch": True, "release": {"runtimeId": RUN}}
        ns = {"metadata": {"name": "prod", "labels": {"sphinx.run/runtime": RUN}}}
        deployments = []

        def kube_state(kind, name=None, namespace=None):
            if kind == "namespace":
                return {"items": [ns]} if name is None else (ns if name == "prod" else {})
            return {"items": deployments if kind == "deployments" else []}

        with patch.object(prod_host, "resource", side_effect=kube_state), \
                patch.object(prod_database, "admission", side_effect=Hold("access denied")) as gate:
            prod_host.shutdown(ctx)
            gate.assert_not_called()
            deployments.append({"metadata": {"name": "web"}})
            with self.assertRaises(Hold):
                prod_host.shutdown(ctx)
            deployments.clear()
            ctx["prelaunch"] = False
            with self.assertRaises(Hold):
                prod_host.shutdown(ctx)
            self.assertEqual(gate.call_count, 2)

    def test_stop_never_issues_rds_commands(self):
        state = MagicMock(trial=False)
        state.read.return_value = None
        state.items.return_value = []
        with patch.object(prod, "delivery", return_value=None):
            prod.stop(state)
            prod.stop(state)
        state.session.client.assert_not_called()
        state.apply.assert_not_called()

    def test_production_monitor_is_opt_in(self):
        path = ROOT / "monitoring"
        scrape = yaml.safe_load((path / "prometheus.yml").read_text(encoding="utf-8"))["scrape_configs"][0]
        self.assertEqual(scrape["static_configs"][0]["targets"], ["127.0.0.1:9477"])
        self.assertEqual(scrape["file_sd_configs"][0]["files"], ["targets/*.json"])
        target = json.loads((path / "targets/prod.json.example").read_text(encoding="utf-8"))[0]
        self.assertEqual(target, {"targets": ["127.0.0.1:9478"], "labels": {"environment": "prod"}})
        health = yaml.safe_load((path / "playground-health.yml").read_text(encoding="utf-8"))
        alarm = health["Resources"]["PlayGroundUnavailable"]["Properties"]
        self.assertEqual(alarm["TreatMissingData"], "breaching")
        self.assertEqual(alarm["MetricName"], "StatusCheckFailed")

    def test_private_trial_has_no_public_delivery(self):
        with self.assertRaises(Hold):
            prod.delivery(MagicMock(trial=True))
        with self.assertRaises(Hold):
            prod.descriptor({"release": {"runtimeId": TRIAL, "origin": "https://" + TEST_HOST}})
