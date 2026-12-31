"""Temporary integration runs. No cluster or foundation deletion code."""

import base64
import json
import os
import ssl
import sys
import time
import urllib.request
from datetime import UTC, datetime

from control import (
    CLUSTER,
    RUN_ID,
    Hold,
    alert,
    aws,
    cluster,
    connect,
    kube,
    require,
    resource,
    sql,
    with_config,
)
from safety import namespaces_owned, register, run_row, test_saved

GROUP = "sphinx-dev-checks"
PREFIX = "check-"


def targets():
    schedules = aws(
        "scheduler", "list-schedules", "--group-name", GROUP, "--name-prefix", PREFIX
    )["Schedules"]
    return {item["Name"][len(PREFIX) :]: item["State"] for item in schedules}


def target(run):
    require(run == "daily" or RUN_ID.fullmatch(run), "invalid timer")
    return {
        "Arn": "arn:aws:scheduler:::aws-sdk:codebuild:startBuild",
        "RoleArn": os.environ["SCHEDULER_ROLE_ARN"],
        "Input": json.dumps(
            {
                "ProjectName": "sphinx-dev-check-cleanup",
                "EnvironmentVariablesOverride": [
                    {"Name": "SPHINX_RUN", "Value": run, "Type": "PLAINTEXT"}
                ],
            }
        ),
        "RetryPolicy": {"MaximumEventAgeInSeconds": 3600, "MaximumRetryAttempts": 3},
    }


def reserve(run, runtime, isolated):
    row = register(run, runtime, isolated)
    when = datetime.fromisoformat(row["expires_at"]).astimezone(UTC)
    # Record first. Failed scheduling cannot create a namespace. Daily reconciliation
    # catches the record even when cancellation happens between these two writes.
    aws(
        "scheduler",
        "create-schedule",
        "--group-name",
        GROUP,
        "--name",
        PREFIX + run,
        "--schedule-expression",
        when.strftime("at(%Y-%m-%dT%H:%M:%S)"),
        "--schedule-expression-timezone",
        "UTC",
        "--flexible-time-window",
        '{"Mode":"OFF"}',
        "--target",
        json.dumps(target(run)),
    )
    require(targets().get(run) == "ENABLED", "missing one-hour cleanup schedule")
    if not isolated:
        return
    manifest = {
        "apiVersion": "v1",
        "kind": "Namespace",
        "metadata": {
            "name": "sphinx-check-" + run,
            "labels": {
                "sphinx.run/check": run,
                "sphinx.run/runtime": runtime,
                "pod-security.kubernetes.io/enforce": "restricted",
            },
        },
    }
    created = json.loads(
        kube("create", "-f", "-", "-o", "json", stdin=json.dumps(manifest))
    )
    persisted = sql(
        """WITH changed AS (
      UPDATE sphinx_ops.runs SET namespace_uid=:'uid'::uuid
      WHERE run_id=:'run' AND phase='active' AND namespace_uid IS NULL
      RETURNING run_id) SELECT to_json(count(*)) FROM changed;""",
        uid=created["metadata"]["uid"],
        run=run,
    )
    require(persisted == 1, "namespace registration incomplete")
    # Limit list rights to the new read-only test namespace. Failure leaves
    # inventory unverified, so automatic removal must wait for review.
    meta = {
        "namespace": manifest["metadata"]["name"],
        "name": "probe-inventory",
        "labels": {"sphinx.run/check": run},
    }
    for rule in [
        {
            "kind": "Role",
            "rules": [{"apiGroups": ["*"], "resources": ["*"], "verbs": ["list"]}],
        },
        {
            "kind": "RoleBinding",
            "roleRef": {
                "apiGroup": "rbac.authorization.k8s.io",
                "kind": "Role",
                "name": "probe-inventory",
            },
            "subjects": [
                {
                    "kind": "Group",
                    "name": "sphinx:checks",
                    "apiGroup": "rbac.authorization.k8s.io",
                }
            ],
        },
    ]:
        kube(
            "create",
            "-f",
            "-",
            stdin=json.dumps(
                {"apiVersion": "rbac.authorization.k8s.io/v1", "metadata": meta, **rule}
            ),
        )


def github_finished(run):
    number, attempt = run.split("-")
    url = f"https://api.github.com/repos/45sangmin99/project-c/actions/runs/{number}/attempts/{attempt}"
    request = urllib.request.Request(
        url,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "sphinx-dev-ops",
        },
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        data = json.load(response)
    return (
        data.get("status") == "completed"
        and data.get("event") == "workflow_dispatch"
        and str(data.get("id")) == number
        and str(data.get("run_attempt")) == attempt
        and data.get("path") == ".github/workflows/eks-dev.yml"
    )


def verify_inventory(name, run):
    # This namespace is for one read-only, synthetic probe only. No real exam
    # or data volume may be scheduled here. All namespaced resource types are
    # checked, including CRDs. An unavailable API or missing list grant blocks cleanup.
    kinds = kube(
        "api-resources", "--verbs=list", "--namespaced", "-o", "name"
    ).splitlines()
    require(
        {"pods", "jobs.batch", "persistentvolumeclaims"}.issubset(kinds),
        "incomplete resource discovery",
    )
    allowed = {("serviceaccounts", "default"), ("configmaps", "kube-root-ca.crt")}
    for kind in kinds:
        # Event records and projected counters are not live objects.
        if kind in {"events", "events.events.k8s.io", "pods.metrics.k8s.io"}:
            continue
        items = resource(kind, namespace=name)["items"]
        for item in items:
            meta = item["metadata"]
            if (kind, meta["name"]) in allowed:
                continue
            if (
                kind
                in {
                    "roles.rbac.authorization.k8s.io",
                    "rolebindings.rbac.authorization.k8s.io",
                }
                and meta["name"] == "probe-inventory"
                and meta.get("labels", {}).get("sphinx.run/check") == run
            ):
                continue
            require(
                meta.get("labels", {}).get("sphinx.run/check") == run
                and kind in {"pods", "jobs.batch", "networkpolicies.networking.k8s.io"},
                f"unexpected resource in {name}: {kind}",
            )
            if kind == "pods":
                require(
                    item["status"].get("phase") in {"Succeeded", "Failed"},
                    "probe still running",
                )
            if kind == "jobs.batch":
                require(
                    any(
                        c["type"] in {"Complete", "Failed"} and c["status"] == "True"
                        for c in item["status"].get("conditions", [])
                    ),
                    "probe still scheduled",
                )


def remove_namespace(data, name, uid):
    # A name may be reused. The Kubernetes server must check the immutable UID.
    require(
        name.startswith("sphinx-check-") and RUN_ID.fullmatch(name[13:]),
        "invalid namespace",
    )
    ca = base64.b64decode(data["certificateAuthority"]["data"]).decode("ascii")
    token = aws("eks", "get-token", "--cluster-name", CLUSTER)["status"]["token"]
    req = urllib.request.Request(
        data["endpoint"] + "/api/v1/namespaces/" + name,
        method="DELETE",
        headers={
            "Authorization": "Bearer " + token,
            "Content-Type": "application/json",
        },
        data=json.dumps(
            {"kind": "DeleteOptions", "apiVersion": "v1", "preconditions": {"uid": uid}}
        ).encode(),
    )
    with urllib.request.urlopen(
        req, timeout=30, context=ssl.create_default_context(cadata=ca)
    ) as reply:
        require(reply.status in (200, 202), "failed to remove test namespace")
    for _ in range(60):
        if resource("namespace", name) is None:
            return
        time.sleep(2)
    raise Hold("namespace still exists: " + name)


def finish(run, local=False):
    row = run_row(run)
    if not row:
        require(run not in targets(), "missing execution ledger")
        return
    if row["phase"] != "closed":
        if local:
            require(
                run
                == os.environ["GITHUB_RUN_ID"] + "-" + os.environ["GITHUB_RUN_ATTEMPT"],
                "wrong owner",
            )
        else:
            require(github_finished(run), "workflow still active or status unknown")
        sql(
            """UPDATE sphinx_ops.runs SET phase='closing'
                 WHERE run_id=:'run' AND phase='active';""",
            run=run,
        )
        row = run_row(run)
        test_saved(run, row["runtime_id"], os.environ["WORKSPACE_PRIVATE_BUCKET"])
        if row["isolated"]:
            data = cluster()
            require(
                data and data["tags"]["SphinxRuntime"] == row["runtime_id"],
                "missing original cluster",
            )
            connect(data)
            name = "sphinx-check-" + run
            ns = resource("namespace", name)
            if ns:
                namespaces_owned(row, ns)
                verify_inventory(name, run)
                remove_namespace(data, name, row["namespace_uid"])
            require(resource("namespace", name) is None, "namespace remains")
        # There are no user attempts in a test-only namespace. The shared DB,
        # dev namespace, NAT and all shared workloads stay up until explicit stop.
        sql(
            """UPDATE sphinx_ops.runs SET phase='closed',closed_at=now()
                 WHERE run_id=:'run' AND phase='closing';""",
            run=run,
        )
    require(run_row(run)["phase"] == "closed", "final state unavailable")
    if run in targets():
        aws(
            "scheduler",
            "delete-schedule",
            "--group-name",
            GROUP,
            "--name",
            PREFIX + run,
        )
    require(run not in targets(), "cleanup schedule remains")
    sql(
        "UPDATE sphinx_ops.runs SET schedule_removed=true WHERE run_id=:'run';", run=run
    )
    print(
        json.dumps(
            {
                "run": run,
                "temporary_resources": [],
                "preserved": ["dev", CLUSTER, "foundation"],
            }
        )
    )


def scan():
    rows = sql("""SELECT COALESCE(json_agg(r),'[]') FROM sphinx_ops.runs r
                WHERE phase<>'closed' OR NOT schedule_removed;""")
    pending = targets()
    unknown = set(pending) - {r["run_id"] for r in rows}
    data = cluster()
    if data:
        connect(data)
        actual = resource("namespaces", labels="sphinx.run/check")["items"]
        known = {
            r["namespace_uid"] for r in rows if r["isolated"] and r["phase"] != "closed"
        }
        unknown.update(
            item["metadata"]["name"]
            for item in actual
            if item["metadata"]["uid"] not in known
        )
    failures = []
    for row in rows:
        run = row["run_id"]
        expired = datetime.fromisoformat(row["expires_at"]) <= datetime.now(UTC)
        if row["phase"] != "active" or expired or pending.get(run) != "ENABLED":
            try:
                finish(run)
            except Exception as error:  # noqa: BLE001 - Report each scope and continue with unrelated runs.
                reason = str(error) if isinstance(error, Hold) else type(error).__name__
                alert(
                    f"회수 보류 · {reason} · schedule={pending.get(run)} namespace={row['namespace_uid']}",
                    run,
                )
                failures.append(run)
    require(
        not failures and not unknown,
        "unresolved resources: " + repr(sorted(unknown) + failures),
    )


def main():
    run = os.environ["SPHINX_RUN"]
    if run == "daily":
        scan()
    else:
        finish(run, local=sys.argv[1:] == ["--finished-here"])


if __name__ == "__main__":
    with_config(main)
