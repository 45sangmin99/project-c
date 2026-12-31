"""Prove ownership, quiescence and durable final writes before teardown."""

import base64
import hashlib
import json
import re
import tempfile
from pathlib import Path

from control import RUN_ID, RUNTIME, aws, require, sql

LOCK = "DO $$ BEGIN PERFORM pg_advisory_xact_lock(1397770328,1); END $$;"
SHA = re.compile(r"[a-f0-9]{64}")
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


def stop_admission(runtime):
    require(RUNTIME.fullmatch(runtime), "invalid runtime")
    # Registration, queue promotion and this change serialize on the same key.
    result = sql(
        f"""
BEGIN;
{LOCK}
WITH acquired AS (
 INSERT INTO public.workspace_runtime_controls(runtime_id,drain_owner)
 SELECT :'runtime','stop:'||:'runtime'
 WHERE NOT EXISTS (SELECT FROM sphinx_ops.runs WHERE phase<>'closed')
 ON CONFLICT (runtime_id) DO UPDATE SET drain_owner=excluded.drain_owner,changed_at=now()
 WHERE workspace_runtime_controls.drain_owner IS NULL
    OR workspace_runtime_controls.drain_owner=excluded.drain_owner
 RETURNING runtime_id)
SELECT to_json(count(*)) FROM acquired;
COMMIT;""",
        runtime=runtime,
    )
    require(result == 1, "another test or drain is active")


def reopen(runtime):
    # Only the owner may release its lock, and only before mutation begins.
    sql(
        f"""
BEGIN;
{LOCK}
UPDATE public.workspace_runtime_controls SET drain_owner=NULL,changed_at=now()
 WHERE runtime_id=:'runtime' AND drain_owner='stop:'||:'runtime';
COMMIT;""",
        runtime=runtime,
    )


def current_work(runtime):
    data = sql(
        """
SELECT json_build_object(
 'held',EXISTS(SELECT FROM public.workspace_runtime_controls
   WHERE runtime_id=:'runtime' AND drain_owner='stop:'||:'runtime'),
 'other',EXISTS(SELECT FROM sphinx_ops.runs WHERE phase<>'closed'),
 'rows',COALESCE((SELECT json_agg(c) FROM sphinx_ops.checkpoints c
    WHERE runtime_id=:'runtime' OR cleaned_at IS NULL),'[]'::json));
""",
        runtime=runtime,
    )
    require(
        data and data["held"] is True and data["other"] is False,
        "drain lost or another test is active",
    )
    return data["rows"]


def proves_complete(row, head, read_manifest):
    require(UUID.fullmatch(row["id"]), "invalid attempt ID")
    require(
        row["ended_at"]
        and row["cleaned_at"]
        and row["assigned"] is False
        and row["review_pending"] is False,
        "active or uncollected attempt",
    )
    if row["state"] in ("ABANDONED", "INCOMPLETE"):
        require(not row["submission_ref"] and not row["batches"], "erasure pending")
        return
    if (
        row["state"] == "INVALIDATED"
        and not row["last_sequence"]
        and not row["batches"]
    ):
        return
    require(
        row["state"] == "SUBMITTED"
        and not row["fallback_at"]
        and not row["backup_error_at"]
        and row["logs_incomplete"] is False,
        "final save or recovery needs review",
    )
    require(
        row["submission_id"] and UUID.fullmatch(row["submission_id"]),
        "unknown submission",
    )
    prefix = f"workspaces/{row['id']}/"
    root = prefix + "submissions/" + row["submission_id"] + "/"
    require(
        row["submission_ref"] == root + "manifest.json", "unexpected submission path"
    )
    manifest = read_manifest(row["submission_ref"])
    require(isinstance(manifest.get("files"), list), "incomplete manifest")
    for file in manifest["files"]:
        require(
            SHA.fullmatch(file["sha256"])
            and isinstance(file["size"], int)
            and file["size"] >= 0,
            "malformed file metadata",
        )
        meta = head(root + "objects/" + file["sha256"])
        require(
            meta["ContentLength"] == file["size"]
            and base64.b64decode(meta["ChecksumSHA256"], validate=True).hex()
            == file["sha256"],
            "missing or changed file",
        )
    seq = 0
    numbers = set()
    for batch in row["batches"]:
        key = f"{prefix}logs/{batch['batch']}-{batch['digest']}.json.gz"
        require(
            batch["key"] == key
            and SHA.fullmatch(batch["digest"])
            and batch["first"] == seq + 1
            and batch["last"] >= batch["first"]
            and batch["batch"] not in numbers,
            "action sequence gap",
        )
        meta = head(key)
        require(
            meta.get("ChecksumSHA256")
            and meta["ContentLength"] > 0
            and meta.get("Metadata", {}).get("batch-sha256") == batch["digest"],
            "unverified action log",
        )
        seq = batch["last"]
        numbers.add(batch["batch"])
    require(
        seq > 0
        and seq == row["last_sequence"]
        and numbers
        and len(numbers) == max(numbers) == row["last_batch"]
        and min(numbers) == 1,
        "final actions missing",
    )


def verify_objects(rows, bucket, runtime, after_test=False):
    def head(key):
        return aws(
            "s3api",
            "head-object",
            "--bucket",
            bucket,
            "--key",
            key,
            "--checksum-mode",
            "ENABLED",
        )

    def manifest(key):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "manifest"
            result = aws(
                "s3api",
                "get-object",
                "--bucket",
                bucket,
                "--key",
                key,
                "--checksum-mode",
                "ENABLED",
                str(path),
            )
            require(path.stat().st_size <= 16 * 1024 * 1024, "manifest too large")
            body = path.read_bytes()
            require(
                base64.b64decode(result["ChecksumSHA256"], validate=True)
                == hashlib.sha256(body).digest(),
                "manifest checksum mismatch",
            )
            return json.loads(body)

    for row in rows:
        if after_test and row["state"] == "SUBMITTED":
            # The follow-up runs on the shared API, never inside a probe namespace.
            row = {**row, "review_pending": False}
        require(row["runtime_id"] == runtime, "unresolved older attempt")
        proves_complete(row, head, manifest)
    return len(rows)


def saved(runtime, bucket):
    return verify_objects(current_work(runtime), bucket, runtime)


def test_saved(run, runtime, bucket):
    rows = sql(
        """SELECT COALESCE(json_agg(c),'[]') FROM sphinx_ops.checkpoints c
                JOIN sphinx_ops.run_attempts a ON a.attempt_id=c.id WHERE a.run_id=:'run';""",
        run=run,
    )
    require(isinstance(rows, list), "unknown storage status")
    return verify_objects(rows, bucket, runtime, after_test=True)


def register(run, runtime, isolated):
    require(
        RUN_ID.fullmatch(run) and RUNTIME.fullmatch(runtime), "invalid test identity"
    )
    lease = sql(
        f"""
BEGIN;
{LOCK}
WITH opened AS (
 INSERT INTO sphinx_ops.runs(run_id,runtime_id,isolated)
 SELECT :'run',:'runtime',:'isolated'::boolean WHERE NOT EXISTS(
   SELECT FROM public.workspace_runtime_controls WHERE runtime_id=:'runtime' AND drain_owner IS NOT NULL)
 RETURNING *)
SELECT row_to_json(o) FROM opened o;
COMMIT;""",
        run=run,
        runtime=runtime,
        isolated=isolated,
    )
    require(lease and lease["run_id"] == run, "shared cluster is draining")
    return lease


def run_row(run):
    require(RUN_ID.fullmatch(run), "invalid execution")
    return sql(
        "SELECT row_to_json(r) FROM sphinx_ops.runs r WHERE run_id=:'run';", run=run
    )


def namespaces_owned(row, namespace):
    name = "sphinx-check-" + row["run_id"]
    require(
        row["isolated"] is True
        and row["phase"] == "closing"
        and RUN_ID.fullmatch(row["run_id"])
        and RUNTIME.fullmatch(row["runtime_id"]),
        "not an isolated test",
    )
    labels = namespace["metadata"].get("labels", {})
    require(
        namespace["metadata"]["name"] == name
        and row["namespace_uid"]
        and namespace["metadata"]["uid"] == row["namespace_uid"]
        and labels.get("sphinx.run/check") == row["run_id"]
        and labels.get("sphinx.run/runtime") == row["runtime_id"],
        "foreign namespace or changed UID",
    )
    return name
