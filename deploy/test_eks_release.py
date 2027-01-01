import copy
import unittest
from unittest.mock import Mock, patch

import eks_release as release

REPO = "111111111111.dkr.ecr.ap-northeast-2.amazonaws.com/sphinx/dev-eks"
BEFORE = REPO + "@sha256:" + "a" * 64
NEW = {"api": "sha256:" + "b" * 64, "web": "sha256:" + "c" * 64}


def deployment(name):
    return {
        "metadata": {"generation": 7, "namespace": "dev", "uid": "dev-" + name, "name": name},
        "spec": {
            "replicas": 1,
            "template": {"spec": {"serviceAccountName": name, "containers": [{"name": name, "image": BEFORE}]}},
        },
        "status": {"observedGeneration": 7, "replicas": 1, "updatedReplicas": 1,
                   "readyReplicas": 1, "availableReplicas": 1},
    }


class DeliveryTest(unittest.TestCase):
    def setUp(self):
        self.live = {name: deployment(name) for name in release.ORDER}
        self.updated = []
        self.check = Mock()
        self.enterContext(patch.object(release, "get", lambda name: copy.deepcopy(self.live[name])))
        self.enterContext(patch.object(release, "change", self.change))

    def change(self, role, prior, image):
        d = self.live[role]
        self.assertEqual(prior, d)
        self.updated.append(role)
        d["metadata"]["generation"] += 1
        d["status"]["observedGeneration"] += 1
        d["spec"]["template"]["spec"]["containers"][0]["image"] = image

    def test_waits_for_all_replicas_and_preserves_identity(self):
        release.rollout(REPO, NEW, self.check)
        self.assertEqual(self.updated, list(release.ORDER))
        for role, d in self.live.items():
            self.assertEqual(release.image_of(d, role), REPO + "@" + NEW["web" if role == "web" else "api"])
        release.rollout(REPO, NEW, self.check)
        self.assertEqual(self.updated, list(release.ORDER))
        for key, value in (("observedGeneration", 2), ("readyReplicas", 0), ("terminatingReplicas", 1),
                           ("availableReplicas", 0), ("updatedReplicas", 0), ("unavailableReplicas", 1)):
            d = deployment("web")
            d["status"][key] = value
            self.assertFalse(release.ready(d))

    def test_stale_head_or_unhealthy_baseline_cannot_write(self):
        self.check.side_effect = RuntimeError("stale")
        with self.assertRaisesRegex(RuntimeError, "stale"):
            release.rollout(REPO, NEW, self.check)
        self.live["web"]["status"]["availableReplicas"] = 0
        with self.assertRaisesRegex(RuntimeError, "stable"):
            release.rollout(REPO, NEW, self.check)
        self.assertEqual(self.updated, [])

    def test_unconfirmed_write_rolls_back_even_after_server_accepted_it(self):
        def interrupt(role, prior, image):
            self.change(role, prior, image)
            if role == "relay" and image != BEFORE:
                raise TimeoutError()

        with patch.object(release, "change", interrupt), self.assertRaises(TimeoutError):
            release.rollout(REPO, NEW, self.check)
        self.assertEqual(self.updated, ["api", "worker", "relay", "relay", "worker", "api"])
        self.assertTrue(all(release.image_of(d, r) == BEFORE for r, d in self.live.items()))

    def test_concurrent_change_is_not_reverted(self):
        def interrupt(role, prior, image):
            self.change(role, prior, image)
            if role == "worker" and image != BEFORE:
                self.live[role]["metadata"]["generation"] += 1
                raise TimeoutError()

        with patch.object(release, "change", interrupt), self.assertRaisesRegex(RuntimeError, "check: worker"):
            release.rollout(REPO, NEW, self.check)
        self.assertEqual(self.updated, ["api", "worker", "api"])

    def test_rejects_non_service_inputs(self):
        with self.assertRaises(RuntimeError):
            release.rollout(REPO, {**NEW, "runner": NEW["api"]}, self.check)
        with self.assertRaises(RuntimeError):
            release.rollout(REPO, {**NEW, "web": "latest"}, self.check)
        self.live["web"]["metadata"]["namespace"] = "prod"
        with self.assertRaisesRegex(RuntimeError, "identity"):
            release.rollout(REPO, NEW, self.check)
        self.assertFalse(self.updated)

    def test_branch_is_the_only_source_of_target(self):
        self.assertEqual(release.target("refs/heads/main", "push"), "prod")
        self.assertEqual(release.target("refs/heads/main", "workflow_dispatch"), "prod")
        self.assertEqual(release.target("refs/heads/dev", "push"), "dev")
        for ref, event in [("main", "push"), ("refs/heads/dev", "workflow_dispatch"),
                           ("refs/heads/main", "pull_request"), ("refs/heads/feature", "push")]:
            with self.assertRaises(RuntimeError):
                release.target(ref, event)

    def test_production_smoke_failure_rolls_back_in_reverse_even_when_hpa_scaled(self):
        prod_repo = REPO.replace("/dev-", "/prod-")
        self.enterContext(patch.object(release, "TARGET", "prod"))
        for item in self.live.values():
            item["metadata"]["namespace"] = "prod"
            item["spec"]["template"]["spec"]["containers"][0]["image"] = prod_repo + "@" + "sha256:" + "a" * 64
            self.assertFalse(release.ready(item))
            item["spec"]["replicas"] = 2
            for metric in ("replicas", "updatedReplicas", "readyReplicas", "availableReplicas"):
                item["status"][metric] = 2

        def failed_check():
            web = self.live["web"]
            web["metadata"]["generation"] += 1
            web["status"]["observedGeneration"] += 1
            web["spec"]["replicas"] = 3
            for metric in ("replicas", "updatedReplicas", "readyReplicas", "availableReplicas"):
                web["status"][metric] = 3
            raise RuntimeError("HTTPS broken")

        with self.assertRaisesRegex(RuntimeError, "HTTPS broken"):
            release.rollout(prod_repo, NEW, self.check, failed_check)
        self.assertEqual(self.updated, list(release.ORDER) + list(reversed(release.ORDER)))
        self.assertEqual(self.live["web"]["spec"]["replicas"], 3)

    def test_production_does_not_treat_a_template_change_as_scaling(self):
        old = deployment("worker")
        new = copy.deepcopy(old)
        new["metadata"]["generation"] += 2
        new["spec"]["template"]["spec"]["containers"][0]["command"] = ["changed"]
        with patch.object(release, "TARGET", "prod"):
            self.assertFalse(release.matching_revision(new, old, 8))
