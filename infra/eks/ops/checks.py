"""Approved synthetic dev sessions only. No CI backdoor or real AI request."""

import concurrent.futures
import json
import os
import subprocess
import time
from datetime import UTC, datetime

from control import ROOT, Hold, aws, command, kube, require, resource, sql
from measurement import estimate, validate_rates
from release import ATTEMPTS, ORDER, ready, settings
from safety import verify_objects


def session_preflight(origin, load):
    spec = json.loads(os.environ["SPHINX_CHECK"])
    validate_rates(spec.get("rates"))
    sessions = json.loads(os.environ["SPHINX_CHECK_SESSIONS"])
    require(
        spec["origin"] == origin and spec["problemId"] and spec["problemVersionId"],
        "use an approved dev practice problem and origin",
    )
    require(
        len(sessions) == (16 if load else 1) and len(set(sessions)) == len(sessions),
        "pre-consented, separate dev test sessions required",
    )
    require(
        settings()["attempt"]["provider"] in ("choice", "raon"),
        "local provider selection unavailable",
    )
    if load:
        require(
            sql(
                "SELECT to_json(count(*)) FROM sphinx_ops.checkpoints WHERE cleaned_at IS NULL;"
            )
            == 0,
            "the shared cluster is in use",
        )


def probe_configuration(current):
    for role in ORDER:
        ready(role)
        access = command(
            "kubectl",
            "auth",
            "can-i",
            "--list",
            "-n",
            ATTEMPTS,
            "--as=system:serviceaccount:dev:" + role,
        )
        require(access.strip(), "missing RBAC discovery")
        for verb in ("create", "delete"):
            response = subprocess.run(
                [
                    "kubectl",
                    "auth",
                    "can-i",
                    verb,
                    "jobs.batch",
                    "-n",
                    ATTEMPTS,
                    "--as=system:serviceaccount:dev:" + role,
                ],
                capture_output=True,
                text=True,
                check=False,
                timeout=30,
            )
            require(
                (response.returncode, response.stdout.strip())
                == ((0, "yes") if role == "worker" else (1, "no")),
                "invalid workload role: " + role,
            )
        pods = resource(
            "pods", namespace="dev", labels="app.kubernetes.io/name=" + role
        )["items"]
        require(
            pods and all(not p["spec"].get("runtimeClassName") for p in pods),
            "service runtime mismatch",
        )
    for group in current["targetGroups"].values():
        targets = aws("elbv2", "describe-target-health", "--target-group-arn", group)[
            "TargetHealthDescriptions"
        ]
        require(
            any(t["TargetHealth"]["State"] == "healthy" for t in targets),
            "missing healthy ALB target",
        )
    for path in ("/health.txt", "/api/health/ready"):
        command(
            "curl", "--fail", "--silent", "--max-time", "12", current["origin"] + path
        )
    # Ask the API to check the cache from inside the VPC. Never print database addresses.
    command(
        "kubectl",
        "exec",
        "-n",
        "dev",
        "deployment/api",
        "--",
        "node",
        "--input-type=module",
        "-e",
        "import {createClient} from 'redis';const c=createClient({url:process.env.WORKSPACE_REDIS_URL,"
        "socket:{reconnectStrategy:false}});await c.connect();if(await c.ping()!=='PONG')process.exit(1);c.destroy()",
        timeout=20,
    )


def isolate_probe(run):
    namespace = "sphinx-check-" + run
    labels = {"sphinx.run/check": run}
    image = settings()["attempt"]["runner"]["image"]
    probe = {
        "apiVersion": "batch/v1",
        "kind": "Job",
        "metadata": {"name": "probe", "namespace": namespace, "labels": labels},
        "spec": {
            "backoffLimit": 0,
            "activeDeadlineSeconds": 240,
            "template": {
                "metadata": {"labels": labels},
                "spec": {
                    "restartPolicy": "Never",
                    "automountServiceAccountToken": False,
                    "nodeSelector": {"sphinx.run/pool": "services"},
                    "securityContext": {
                        "runAsNonRoot": True,
                        "runAsUser": 11001,
                        "seccompProfile": {"type": "RuntimeDefault"},
                    },
                    "containers": [
                        {
                            "name": "network",
                            "image": image,
                            "resources": {
                                "requests": {"cpu": "25m", "memory": "48Mi"},
                                "limits": {"cpu": "200m", "memory": "128Mi"},
                            },
                            "securityContext": {
                                "allowPrivilegeEscalation": False,
                                "capabilities": {"drop": ["ALL"]},
                            },
                            "command": [
                                "node",
                                "-e",
                                (
                                    "fetch('https://registry.npmjs.org/-/ping',{signal:AbortSignal.timeout(15000)})"
                                    ".then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
                                ),
                            ],
                        }
                    ],
                },
            },
        },
    }
    policy = {
        "apiVersion": "networking.k8s.io/v1",
        "kind": "NetworkPolicy",
        "metadata": {"namespace": namespace, "name": "probe", "labels": labels},
        "spec": {
            "podSelector": {},
            "policyTypes": ["Ingress", "Egress"],
            "ingress": [],
            "egress": [
                {
                    "to": [
                        {
                            "namespaceSelector": {
                                "matchLabels": {
                                    "kubernetes.io/metadata.name": "kube-system"
                                }
                            },
                            "podSelector": {"matchLabels": {"k8s-app": "kube-dns"}},
                        }
                    ],
                    "ports": [
                        {"protocol": "UDP", "port": 53},
                        {"protocol": "TCP", "port": 53},
                    ],
                },
                {
                    "to": [
                        {
                            "ipBlock": {
                                "cidr": "0.0.0.0/0",
                                "except": [
                                    "10.0.0.0/8",
                                    "169.254.0.0/16",
                                    "172.16.0.0/12",
                                    "192.168.0.0/16",
                                ],
                            }
                        }
                    ],
                    "ports": [{"protocol": "TCP", "port": 443}],
                },
            ],
        },
    }
    for item in (policy, probe):
        kube("create", "-f", "-", stdin=json.dumps(item))
    kube(
        "wait",
        "--for=condition=complete",
        "job/probe",
        "-n",
        namespace,
        "--timeout=250s",
        timeout=260,
    )


def sample():
    pods = resource("pods", namespace=ATTEMPTS)["items"]
    require(
        all(
            p["spec"]["runtimeClassName"] == "gvisor"
            and not p["spec"]["automountServiceAccountToken"]
            and len(p["spec"]["containers"]) == 3
            for p in pods
        ),
        "unexpected isolation",
    )
    nodes = resource("nodes", labels="sphinx.run/pool")["items"]
    workers = [
        {
            "type": node["metadata"]["labels"]["node.kubernetes.io/instance-type"],
            "pool": node["metadata"]["labels"]["sphinx.run/pool"],
        }
        for node in nodes
    ]
    stats = []
    for ns in ("dev", ATTEMPTS):
        usage = json.loads(
            kube(
                "get",
                "--raw",
                "/apis/metrics.k8s.io/v1beta1/namespaces/" + ns + "/pods",
            )
        )
        for item in usage["items"]:
            stats.extend(
                {
                    "role": c["name"],
                    "cpu": c["usage"]["cpu"],
                    "memory": c["usage"]["memory"],
                }
                for c in item["containers"]
            )
    return {
        "time": int(time.time()),
        "nodes": workers,
        "attemptPods": len(pods),
        "containers": stats,
    }


def execute():
    env = {
        k: os.environ[k]
        for k in (
            "PATH",
            "SPHINX_CHECK",
            "SPHINX_CHECK_SESSIONS",
            "SPHINX_RUN",
            "EKS_ACTION",
        )
    }
    child = subprocess.run(
        ["node", str(ROOT / "ops" / "acceptance.mjs")],
        env=env,
        capture_output=True,
        text=True,
        timeout=2400,
        check=False,
    )
    require(child.stdout.strip(), "missing client report")
    return json.loads(child.stdout), child.returncode


def save_report(run, report):
    # S3 receives metrics and error counts only. No cookies, files, CLI logs or identifiers.
    key = "load-results/dev/" + run + "/measurements.json"
    body = json.dumps(report, ensure_ascii=False)
    command(
        "aws",
        "s3",
        "cp",
        "-",
        "s3://" + os.environ["RESULTS_BUCKET"] + "/" + key,
        "--region",
        "ap-northeast-2",
        "--content-type",
        "application/json",
        "--only-show-errors",
        stdin=body,
    )
    meta = aws(
        "s3api", "head-object", "--bucket", os.environ["RESULTS_BUCKET"], "--key", key
    )
    require(
        meta["ContentLength"] == len(body.encode()), "test metrics storage not verified"
    )
    print("metrics: " + key, flush=True)


def verify_attempts(runtime, ids):
    for _ in range(40):
        data = sql(
            """SELECT COALESCE(json_agg(c),'[]') FROM sphinx_ops.checkpoints c
              WHERE runtime_id=:'runtime' AND id=ANY(string_to_array(:'ids',',')::uuid[]);""",
            runtime=runtime,
            ids=",".join(ids),
        )
        if len(data) == len(ids) and all(row["cleaned_at"] for row in data):
            verify_objects(data, settings()["bucket"], runtime, after_test=True)
            return
        time.sleep(3)
    raise Hold("final Pod or storage confirmation pending")


def run_test(current, run, isolated):
    report = {
        "samples": [],
        "startedAt": datetime.now(UTC).isoformat(),
        "success": False,
    }
    try:
        probe_configuration(current)
        if isolated:
            isolate_probe(run)
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            task = pool.submit(execute)
            while True:
                report["samples"].append(sample())
                concurrent.futures.wait([task], timeout=5)
                if task.done():
                    report["samples"].append(sample())
                    break
            client, code = task.result()
        ids = client.pop("attempts")
        report["client"] = client
        require(not code and client["errors"] == 0, "synthetic session failed")
        require(
            any(s["attemptPods"] for s in report["samples"]), "no measured gVisor Pod"
        )
        verify_attempts(current["runtimeId"], ids)
        report["success"] = True
    finally:
        report["endedAt"] = datetime.now(UTC).isoformat()
        report["cost"] = estimate(
            json.loads(os.environ["SPHINX_CHECK"])["rates"],
            report["samples"],
            int(time.time()),
        )
        save_report(run, report)
        require(
            report["cost"]["status"] == "estimate",
            "incomplete sample window or hourly rates",
        )
