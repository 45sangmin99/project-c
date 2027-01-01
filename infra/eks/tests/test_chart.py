"""No cloud or kubeconfig required. Validate rendered manifests, not template strings."""

import json
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import kubernetes_validate
import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ops"))

import release
from control import Hold

FIXTURE = json.loads((ROOT / "tests" / "fixture.json").read_text(encoding="utf-8"))


class Chart(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base, services = release.render(FIXTURE)
        cls.services = {k: yaml.safe_load(s) for k, s in services.items()}
        cls.items = [d for d in yaml.safe_load_all(base) if d] + list(
            cls.services.values()
        )
        cls.job = json.loads(
            subprocess.check_output(
                [
                    "node",
                    "--input-type=module",
                    "-e",
                    """
              import {createJob} from './apps/api/src/workspaces/pod-spec.ts';
              import {readFileSync} from 'node:fs';
              const spec=JSON.parse(readFileSync('infra/eks/tests/fixture.json','utf8')).attempt;
              const job=createJob({launchId:crypto.randomUUID(),attemptId:crypto.randomUUID(),
                generation:1,podSpec:{namespace:'sphinx-attempts-dev',...spec}},
                'public','https://collector.dev.svc:4443','-----BEGIN CERTIFICATE-----');
              process.stdout.write(JSON.stringify(job));""",
                ],
                cwd=ROOT.parents[1],
            )
        )

    def test_builtin_api_schemas(self):
        for item in self.items + [self.job]:
            if item["apiVersion"].split("/")[0] in {
                "elbv2.k8s.aws",
                "karpenter.sh",
                "karpenter.k8s.aws",
            }:
                continue
            with self.subTest(kind=item["kind"], name=item["metadata"]["name"]):
                kubernetes_validate.validate(item, "1.35.0", strict=True)

    def test_one_worker_account_can_create(self):
        roles = [r for r in self.items if r["kind"] == "RoleBinding"]
        self.assertEqual(len(roles), 1)
        self.assertEqual(
            roles[0]["subjects"],
            [{"kind": "ServiceAccount", "name": "worker", "namespace": "dev"}],
        )
        for name, deployment in self.services.items():
            pod = deployment["spec"]["template"]["spec"]
            self.assertEqual(pod["automountServiceAccountToken"], name == "worker")
            self.assertNotIn("runtimeClassName", pod)
            self.assertEqual(pod["nodeSelector"], {"sphinx.run/pool": "services"})
            self.assertEqual(
                deployment["spec"]["strategy"]["rollingUpdate"]["maxUnavailable"], 0
            )
        self.assertEqual(
            {
                i["metadata"]["name"]
                for i in self.items
                if i["kind"] == "TargetGroupBinding"
            },
            {"web", "api", "relay"},
        )

    def test_private_attempt_and_policy(self):
        pod = self.job["spec"]["template"]["spec"]
        self.assertEqual(pod["runtimeClassName"], "gvisor")
        self.assertFalse(pod["automountServiceAccountToken"])
        self.assertEqual(len(pod["containers"]), 3)
        self.assertEqual(
            [
                c["name"]
                for c in pod["containers"]
                if "COLLECTOR_TOKEN" in json.dumps(c)
            ],
            ["sidecar"],
        )
        policy = next(
            p
            for p in self.items
            if p["kind"] == "NetworkPolicy"
            and p["metadata"]["name"] == "isolate-attempts"
        )
        egress = policy["spec"]["egress"]
        denied = next(
            entry["to"][0]["ipBlock"]["except"]
            for entry in egress
            if "ipBlock" in entry["to"][0]
        )
        self.assertTrue(
            set(denied)
            >= {"169.254.0.0/16", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"}
        )
        nodepool = next(p for p in self.items if p["kind"] == "NodePool")
        self.assertEqual(
            nodepool["spec"]["disruption"]["consolidationPolicy"], "WhenEmpty"
        )
        self.assertEqual(nodepool["spec"]["template"]["spec"]["expireAfter"], "Never")

    def test_trial_egress_is_separate_from_member_internet(self):
        cidr = "192.0.2.0/24"
        base, apps = release.render({**FIXTURE, "trialStorageCidrs": [cidr]})
        policies = {
            doc["metadata"]["name"]: doc["spec"]
            for doc in yaml.safe_load_all(base)
            if doc and doc["kind"] == "NetworkPolicy"
        }
        for name, operator in [("isolate-attempts", "DoesNotExist"), ("isolate-trials", "Exists")]:
            self.assertEqual(policies[name]["podSelector"]["matchExpressions"], [
                {"key": "sphinx.run/trial", "operator": operator}
            ])
        outbound = [entry for entry in policies["isolate-trials"]["egress"]
                    if "ipBlock" in entry["to"][0]]
        self.assertEqual(outbound, [{"to": [{"ipBlock": {"cidr": cidr}}],
                                     "ports": [{"port": 443, "protocol": "TCP"}]}])
        env = yaml.safe_load(apps["api"])["spec"]["template"]["spec"]["containers"][0]["env"]
        self.assertIn({"name": "WORKSPACE_TRIAL_STORAGE_READY", "value": "true"}, env)
        with self.assertRaises((Hold, subprocess.CalledProcessError)):
            release.render({**FIXTURE, "trialStorageCidrs": ["0.0.0.0/0"]})

    def test_pilot_reaches_only_job_creators_and_needs_a_pinned_image(self):
        attempt = FIXTURE["attempt"]
        pilot = {
            "users": ["11111111-1111-4111-8111-111111111111"],
            "provider": "pi",
            "runner": attempt["runner"],
            "pi": {"api": "openai-completions", "models": [{"id": "m"}]},
        }

        def env_of(app):
            containers = app["spec"]["template"]["spec"]["containers"]
            return {e["name"]: e.get("value") for e in containers[0]["env"]}

        for name, app in self.services.items():
            self.assertNotIn("WORKSPACE_PILOT", env_of(app), name)
        _, apps = release.render({**FIXTURE, "pilot": pilot})
        for name, text in apps.items():
            env = env_of(yaml.safe_load(text))
            self.assertEqual("WORKSPACE_PILOT" in env, name in ("api", "worker"))
            if name in ("api", "worker"):
                self.assertEqual(json.loads(env["WORKSPACE_PILOT"]), pilot)
                self.assertEqual(
                    json.loads(env["WORKSPACE_POD_SPEC"])["provider"],
                    attempt["provider"],
                )
        loose = {**pilot, "runner": {**attempt["runner"], "image": "sphinx:latest"}}
        with self.assertRaises((Hold, subprocess.CalledProcessError)):
            release.render({**FIXTURE, "pilot": loose})

    def test_attempt_release_turns_the_pilot_on_and_off(self):
        runner = {**FIXTURE["attempt"]["runner"], "image": "r/pi@sha256:" + "b" * 64}
        for pilot, expected in [
            ({"users": ["u"], "runner": runner}, "WORKSPACE_PILOT={"),
            ({}, "WORKSPACE_PILOT-"),
        ]:
            with (
                patch.object(release, "settings", return_value={**FIXTURE, "pilot": pilot}),
                patch.object(release, "validate_images") as checked,
                patch.object(release, "kube") as kube,
                patch.object(release, "sequential", side_effect=lambda steps: [f() for _, f in steps]),
            ):
                release.update("release-attempts")
            self.assertEqual(runner["image"] in checked.call_args.args[0], bool(pilot))
            self.assertEqual(kube.call_count, 2)
            for call in kube.call_args_list:
                self.assertTrue(call.args[-1].startswith(expected))

    def test_shared_mounts_and_existing_instance_profile(self):
        pool = {**FIXTURE["pool"], "instanceProfile": "precreated-attempts"}
        base, apps = release.render(
            {**FIXTURE, "pool": pool, "proctoring": True}
        )
        node = next(
            x["spec"]
            for x in yaml.safe_load_all(base)
            if x and x["kind"] == "EC2NodeClass"
        )
        self.assertEqual(node["instanceProfile"], "precreated-attempts")
        self.assertNotIn("role", node)
        self.assertIn('pod_annotations = ["dev.gvisor.spec.mount.*"]', node["userData"])
        hints = self.job["spec"]["template"]["metadata"]["annotations"]
        for volume in ["runner-link", "collector-link", "work"]:
            self.assertEqual(hints[f"dev.gvisor.spec.mount.{volume}.share"], "pod")
        self.assertNotIn("dev.gvisor.spec.mount.journal.share", hints)
        for name, app in apps.items():
            env = yaml.safe_load(app)["spec"]["template"]["spec"]["containers"][0]["env"]
            by_name = {entry["name"]: entry.get("value") for entry in env}
            self.assertEqual("S3_BUCKET" in by_name, name == "api")
            if name == "api":
                self.assertEqual(by_name["S3_BUCKET"], FIXTURE["bucket"])
                self.assertEqual(by_name["S3_BUCKET"], by_name["WORKSPACE_PRIVATE_BUCKET"])
            self.assertEqual("PROCTORING" in app, name == "web")

    def test_post_migration_observer_can_only_read(self):
        self.assertFalse(
            any(o["metadata"]["name"] == "sphinx-monitor" for o in self.items)
        )
        base, _ = release.render({**FIXTURE, "monitoring": {"enabled": True}})
        roles = [
            r
            for r in yaml.safe_load_all(base)
            if r and r["metadata"]["name"] == "sphinx-monitor"
        ]
        self.assertEqual(len(roles), 6)
        for item in roles:
            kubernetes_validate.validate(item, "1.35.0", strict=True)
            for rule in item.get("rules", []):
                self.assertTrue(set(rule["verbs"]) <= {"get", "list"})
                self.assertTrue(
                    set(rule["resources"])
                    <= {"events", "jobs", "deployments/status", "nodes"}
                )

    def test_no_unverified_or_unpinned_release(self):
        for patch in (
            {"pool": {**FIXTURE["pool"], "compatibilityVerified": False}},
            {"images": {**FIXTURE["images"], "api": "app:latest"}},
            {"origin": "http://public.example.test"},
            {"runtimeId": "../../bad"},
        ):
            with self.assertRaises(Hold):
                release.render({**FIXTURE, **patch})
