import base64
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import call, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ops"))
import checks
import release
import runs
import runtime
import safety
from control import Hold

RID = "sphinx-dev-20261230-1"
RUN = "20261230-1"
ID = "1c8998fb-7491-47b3-bfa5-c7a162d01685"
SID = "f23ae9e1-8e82-4bb4-8033-a22c735cb626"
DIGEST = "a" * 64


def complete():
    return {
        "id": ID,
        "state": "SUBMITTED",
        "ended_at": "yes",
        "cleaned_at": "yes",
        "assigned": False,
        "review_pending": False,
        "logs_incomplete": False,
        "fallback_at": None,
        "backup_error_at": None,
        "submission_id": SID,
        "submission_ref": f"workspaces/{ID}/submissions/{SID}/manifest.json",
        "last_sequence": 3,
        "last_batch": 1,
        "batches": [
            {
                "key": f"workspaces/{ID}/logs/1-{DIGEST}.json.gz",
                "first": 1,
                "last": 3,
                "batch": 1,
                "digest": DIGEST,
            }
        ],
    }


class Shutdown(unittest.TestCase):
    def test_complete_requires_objects_and_logs(self):
        def head(key):
            self.assertTrue(key.startswith(f"workspaces/{ID}/"))
            return {
                "ChecksumSHA256": base64.b64encode(bytes.fromhex(DIGEST)).decode(),
                "ContentLength": 10,
                "Metadata": {"batch-sha256": DIGEST},
            }

        def manifest(key):
            return {"files": [{"sha256": DIGEST, "size": 10}]}

        safety.proves_complete(complete(), head, manifest)
        for key, value in (
            ("logs_incomplete", True),
            ("assigned", True),
            ("cleaned_at", None),
            ("review_pending", True),
            ("state", "QUEUED"),
            ("fallback_at", "yesterday"),
            ("backup_error_at", "today"),
            ("submission_ref", "another/key"),
            ("last_sequence", 4),
            ("last_batch", 2),
            ("batches", []),
        ):
            with self.subTest(key=key), self.assertRaises(Hold):
                safety.proves_complete({**complete(), key: value}, head, manifest)
        row = complete()
        row["batches"][0]["first"] = 2
        with self.assertRaises(Hold):
            safety.proves_complete(row, head, manifest)
        with self.assertRaises(Hold):
            safety.proves_complete(
                complete(), lambda key: {**head(key), "ContentLength": 9}, manifest
            )
        with self.assertRaises(Hold):
            safety.proves_complete(
                complete(), lambda key: {**head(key), "Metadata": {}}, manifest
            )

    def test_drain_blocks_unknown_state_and_active_run(self):
        with patch.object(safety, "sql", return_value=0), self.assertRaises(Hold):
            safety.stop_admission(RID)
        with (
            patch.object(
                safety, "sql", return_value={"held": True, "other": True, "rows": []}
            ),
            self.assertRaises(Hold),
        ):
            safety.current_work(RID)

    def test_plan_excludes_foundation_prod_and_replacements(self):
        item = {
            "address": "aws_eip.outbound",
            "type": "aws_eip",
            "change": {
                "actions": ["delete"],
                "before": {
                    "tags_all": {
                        "Environment": "dev",
                        "SphinxRuntime": RID,
                        "ManagedBy": "sphinx-runtime",
                    }
                },
            },
        }
        plan = {
            "complete": True,
            "variables": {
                "environment": {"value": "dev"},
                "runtime_id": {"value": RID},
            },
            "resource_changes": [item],
        }
        self.assertEqual(runtime.validate_plan(plan, True, RID), [item["address"]])
        for replacement in (
            {"type": "aws_s3_bucket"},
            {"type": "aws_db_instance"},
            {"type": "aws_vpc"},
            {"change": {"actions": ["delete", "create"]}},
            {"change": {"actions": ["delete"], "before": {"tags_all": {}}}},
        ):
            with self.assertRaises(Hold):
                runtime.validate_plan(
                    {**plan, "resource_changes": [{**item, **replacement}]}, True, RID
                )
        with self.assertRaises(Hold):
            runtime.validate_plan(plan, True, "sphinx-prod-1")
        with self.assertRaises(Hold):
            runtime.validate_plan({**plan, "complete": False}, True, RID)

    def test_unverified_storage_reopens_before_any_mutation(self):
        with (
            patch.multiple(
                runtime,
                cluster=lambda: {"name": "dev"},
                init=lambda: {"inventory": {}},
                check_shared=lambda d, s: {"runtimeId": RID},
                foundation=lambda cfg: ("one", "test", [], []),
                assert_unused=lambda: None,
                stop_admission=lambda runtime: None,
            ),
            patch.dict(os.environ, EKS_RUNTIME_INPUTS="{}"),
            patch.object(runtime, "saved", side_effect=Hold("pending")),
            patch.object(runtime, "reopen") as reopen,
            patch.object(runtime, "plan") as plan,
            self.assertRaises(Hold),
        ):
            try:
                runtime.stop()
            finally:
                reopen.assert_called_once_with(RID)
                plan.assert_not_called()

    def test_foreign_name_label_or_uid(self):
        row = {
            "isolated": True,
            "phase": "closing",
            "run_id": RUN,
            "runtime_id": RID,
            "namespace_uid": ID,
        }
        meta = {
            "name": "sphinx-check-" + RUN,
            "uid": ID,
            "labels": {"sphinx.run/check": RUN, "sphinx.run/runtime": RID},
        }
        self.assertEqual(safety.namespaces_owned(row, {"metadata": meta}), meta["name"])
        for change in (
            {"name": "dev"},
            {"name": "sphinx-check-5-1"},
            {"uid": SID},
            {"labels": {}},
        ):
            with self.assertRaises(Hold):
                safety.namespaces_owned(row, {"metadata": {**meta, **change}})

    def test_timer_does_not_remove_active_run(self):
        with (
            patch.object(runs, "run_row", return_value={"phase": "active"}),
            patch.object(runs, "github_finished", return_value=False),
            patch.object(runs, "remove_namespace") as remove,
            patch.object(runs, "sql") as sql,
        ):
            with self.assertRaises(Hold):
                runs.finish(RUN)
            remove.assert_not_called()
            sql.assert_not_called()

    def test_repeat_cleanup_never_deletes_shared_environment(self):
        with (
            patch.object(runs, "run_row", return_value={"phase": "closed"}),
            patch.object(runs, "targets", return_value={}),
            patch.object(runs, "sql"),
            patch.object(runs, "remove_namespace") as remove,
            patch.object(runs, "aws") as aws,
        ):
            runs.finish(RUN)
            runs.finish(RUN)
            remove.assert_not_called()
            aws.assert_not_called()

    def test_missing_timer_is_checked_by_daily_sweep(self):
        rows = [
            {
                "run_id": RUN,
                "expires_at": "2030-01-01T00:00:00+00:00",
                "phase": "active",
            }
        ]
        with (
            patch.object(runs, "sql", return_value=rows),
            patch.object(runs, "targets", return_value={}),
            patch.object(runs, "cluster", return_value=None),
            patch.object(runs, "finish") as finish,
        ):
            runs.scan()
            finish.assert_called_once_with(RUN)

    def test_reuse_never_creates_another_cluster(self):
        with (
            patch.object(runtime, "cluster", return_value={"existing": True}),
            patch.object(runtime, "init", return_value={}),
            patch.object(runtime, "check_shared", return_value=RID),
            patch.object(runtime, "apply_plan") as create,
        ):
            self.assertEqual(runtime.start(RUN), RID)
            create.assert_not_called()


class Rollouts(unittest.TestCase):
    def test_failed_readiness_rolls_back_in_reverse(self):
        current = {"api": "one", "worker": "one", "relay": "one"}
        changes = []

        def deployment(role):
            return {
                "metadata": {"annotations": {"deployment.kubernetes.io/revision": "4"}},
                "spec": {"template": {"tag": current[role]}},
            }

        def ready(role):
            if role == "worker" and current[role] == "two":
                raise Hold("not ready")

        def roll(role):
            changes.append(role)
            current[role] = "two"

        def undo(*args):
            current[args[4].split("/")[1]] = "one"

        with (
            patch.object(release, "deployment", deployment),
            patch.object(release, "ready", ready),
            patch.object(release, "kube", side_effect=undo) as kube,
            self.assertRaises(Hold),
        ):
            try:
                release.sequential([(role, lambda r=role: roll(r)) for role in current])
            finally:
                self.assertEqual(changes, ["api", "worker"])
                self.assertEqual(set(current.values()), {"one"})
                self.assertEqual(
                    kube.call_args_list,
                    [
                        call(
                            "-n",
                            "dev",
                            "rollout",
                            "undo",
                            "deployment/" + name,
                            "--to-revision=4",
                        )
                        for name in ("worker", "api")
                    ],
                )

    def test_no_mixed_artifacts(self):
        values = json.loads(
            (ROOT / "tests" / "fixture.json").read_text(encoding="utf-8")
        )
        with (
            patch.object(release, "settings", return_value=values),
            patch.object(release, "validate_images"),
            patch.object(release, "deployment", return_value=None),
            patch.object(release, "ready"),
            patch.object(release, "kube") as calls,
        ):
            release.update("release-attempts")
            self.assertEqual(
                [s.args[4] for s in calls.call_args_list],
                ["deployment/worker", "deployment/api"],
            )
            self.assertTrue(all(s.args[3] == "env" for s in calls.call_args_list))
            calls.reset_mock()
            release.update("release-services")
            self.assertTrue(all(s.args[3] == "image" for s in calls.call_args_list))

    def test_no_traffic_before_sessions_are_validated(self):
        with (
            patch.dict(
                os.environ,
                SPHINX_CHECK='{"origin":"https://dev","problemId":"p","problemVersionId":"v"}',
                SPHINX_CHECK_SESSIONS='["fake"]',
            ),
            self.assertRaises(Hold),
        ):
            checks.session_preflight("https://dev", True)
