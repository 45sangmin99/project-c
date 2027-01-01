"""Read-only host probe for the existing PlayGround EC2, after migration."""

import base64
import json
import os
import re
import shutil
import ssl
import subprocess
import threading
import time
import urllib.request
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

# No command output, credentials, incident details or response bodies are logged.
READ_ERRORS = (
    OSError,
    ValueError,
    KeyError,
    TypeError,
    TimeoutError,
    subprocess.SubprocessError,
)
ENVIRONMENT = os.environ.get("SPHINX_ENVIRONMENT", "dev")
if ENVIRONMENT not in ("dev", "prod"):
    raise ValueError("unknown monitoring scope")
CLUSTER = "sphinx-" + ENVIRONMENT
LIFECYCLE = "EXPECT_" + ENVIRONMENT.upper()
REGION = "ap-northeast-2"
METRICS = b"sphinx_probe_ready 0\n"


def aws(service, action, *args):
    data = subprocess.run(
        [
            "aws",
            "--no-cli-pager",
            "--region",
            REGION,
            "--output",
            "json",
            "--cli-connect-timeout",
            "4",
            "--cli-read-timeout",
            "8",
            service,
            action,
            *args,
        ],
        capture_output=True,
        check=True,
        timeout=20,
    )
    return json.loads(data.stdout)


class DirectOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        # Never forward the short-lived EKS bearer token.
        return None


def request(url, context=None, token=None):
    client = urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        DirectOnly(),
        urllib.request.HTTPSHandler(context=context),
    )
    headers = {"Authorization": "Bearer " + token} if token else {}
    with client.open(
        urllib.request.Request(url, headers=headers), timeout=4
    ) as response:
        return response.read(8 * 1024 * 1024)


def memory_bytes(value):
    part = re.fullmatch(r"([0-9]+)(Ki|Mi|Gi|Ti)?", value)
    if not part:
        raise ValueError("unknown Kubernetes memory quantity")
    return int(part[1]) * 1024 ** [None, "Ki", "Mi", "Gi", "Ti"].index(part[2])


def observe_workloads(read, now):
    metrics = {}
    for role in ("web", "api", "worker", "relay"):
        state = read(f"/apis/apps/v1/namespaces/{ENVIRONMENT}/deployments/" + role + "/status")
        metrics['sphinx_service_ready{service="' + role + '"}'] = int(
            state.get("status", {}).get("availableReplicas", 0) >= (2 if ENVIRONMENT == "prod" else 1)
        )
    memory = {
        n["metadata"]["name"]: memory_bytes(n["status"]["allocatable"]["memory"])
        for n in read("/api/v1/nodes")["items"]
    }
    usage = {
        n["metadata"]["name"]: memory_bytes(n["usage"]["memory"])
        for n in read("/apis/metrics.k8s.io/v1beta1/nodes")["items"]
    }
    metrics["sphinx_nodes"] = len(memory)
    metrics["sphinx_node_metrics_complete"] = int(
        bool(memory) and memory.keys() <= usage.keys()
    )
    metrics["sphinx_peak_node_memory_ratio"] = max(
        (usage[k] / v for k, v in memory.items() if k in usage), default=0
    )
    jobs = read(f"/apis/batch/v1/namespaces/sphinx-attempts-{ENVIRONMENT}/jobs")["items"]
    metrics["sphinx_attempt_jobs"] = len(jobs)
    metrics["sphinx_failed_jobs"] = sum(
        bool(j.get("status", {}).get("failed")) for j in jobs
    )
    recent = 0
    for event in read(f"/api/v1/namespaces/sphinx-attempts-{ENVIRONMENT}/events")["items"]:
        if event.get("reason") not in {
            "FailedCreate",
            "FailedMount",
            "FailedCreatePodSandBox",
            "Failed",
            "BackOff",
            "Evicted",
        }:
            continue
        timestamp = (
            (event.get("series") or {}).get("lastObservedTime")
            or event.get("lastTimestamp")
            or event.get("eventTime")
            or event["metadata"]["creationTimestamp"]
        )
        if now - datetime.fromisoformat(timestamp.replace("Z", "+00:00")).timestamp() < 300:
            recent += 1
    metrics["sphinx_recent_pod_failures"] = recent
    return metrics


def cluster_metrics(metrics):
    try:
        details = aws("eks", "describe-cluster", "--name", CLUSTER)["cluster"]
    except subprocess.CalledProcessError as error:
        if b"(ResourceNotFoundException)" not in (error.stderr or b""):
            raise
        metrics["sphinx_cluster_present"] = 0
        return
    metrics["sphinx_cluster_present"] = 1
    account = os.environ["AWS_ACCOUNT_ID"]
    if (
        details["arn"] != f"arn:aws:eks:{REGION}:{account}:cluster/{CLUSTER}"
        or details["resourcesVpcConfig"]["endpointPublicAccess"]
        or (ENVIRONMENT == "prod" and not details.get("tags", {}).get("SphinxRuntime", "").startswith("sphinx-prod-live-"))
    ):
        raise ValueError("unexpected EKS endpoint")
    context = ssl.create_default_context(
        cadata=base64.b64decode(details["certificateAuthority"]["data"]).decode()
    )
    token = aws("eks", "get-token", "--cluster-name", CLUSTER)["status"]["token"]

    def read(path):
        return json.loads(request(details["endpoint"] + path, context, token))

    metrics.update(observe_workloads(read, time.time()))


def site_metrics(metrics):
    origin = os.environ["SPHINX_ORIGIN"]
    if ENVIRONMENT == "prod" and origin in ("https://sphinxjudge.duckdns.org", "https://sphinx-prod.test"):
        raise ValueError("production hostname required")
    if not re.fullmatch(r"https://[a-z0-9.-]+", origin):
        raise ValueError("invalid site origin")
    for name, path in (
        ("web", "/health.txt"),
        ("api", "/api/health"),
        ("db", "/api/health/ready"),
    ):
        try:
            data = request(origin + path)
            metrics["sphinx_" + name + "_reachable"] = int(
                data.strip() == b"ok"
                if name == "web"
                else json.loads(data) == {"service": "api", "status": "ok"}
            )
        except READ_ERRORS:
            metrics["sphinx_" + name + "_reachable"] = 0


def budget_metrics():
    budget = aws(
        "budgets",
        "describe-budget",
        "--account-id",
        os.environ["AWS_ACCOUNT_ID"],
        "--budget-name",
        os.environ.get("BUDGET_NAME", "sphinx-monthly"),
    )["Budget"]
    spent = budget["CalculatedSpend"]["ActualSpend"]
    limit = budget["BudgetLimit"]
    period = budget["TimeUnit"]
    if period == "CUSTOM":
        bounds = budget["TimePeriod"]
        start, end = (
            datetime.fromisoformat(bounds[k].replace("Z", "+00:00")).timestamp()
            for k in ("Start", "End")
        )
        if not start <= time.time() < end:
            raise ValueError("inactive budget")
    if (
        period not in ("MONTHLY", "CUSTOM")
        or budget.get("BudgetType", "COST") != "COST"
        or spent["Unit"] != "USD"
        or limit["Unit"] != "USD"
        or float(limit["Amount"]) <= 0
    ):
        raise ValueError("unexpected cost units")
    metrics = {
        "sphinx_budget_cost_usd": float(spent["Amount"]),
        "sphinx_budget_limit_usd": float(limit["Amount"]),
    }
    if period == "MONTHLY":
        metrics["sphinx_monthly_cost_usd"] = metrics["sphinx_budget_cost_usd"]
        metrics["sphinx_monthly_limit_usd"] = metrics["sphinx_budget_limit_usd"]
    return metrics


def snapshot(budget):
    metrics = {"sphinx_expected": int(os.environ.get(LIFECYCLE) == "true"), **budget}
    memory = {
        row.split(":")[0]: int(row.split()[1]) * 1024
        for row in Path("/proc/meminfo").read_text().splitlines()
        if row.startswith(("MemTotal:", "MemAvailable:"))
    }
    metrics["sphinx_host_available_bytes"] = memory["MemAvailable"]
    metrics["sphinx_host_memory_ratio"] = (
        1 - memory["MemAvailable"] / memory["MemTotal"]
    )
    metrics["sphinx_root_free_bytes"] = shutil.disk_usage("/").free
    try:
        cluster_metrics(metrics)
        metrics["sphinx_kube_readable"] = 1
    except READ_ERRORS:
        metrics["sphinx_kube_readable"] = 0
    if metrics["sphinx_expected"] or metrics.get("sphinx_cluster_present"):
        site_metrics(metrics)
    metrics["sphinx_probe_ready"] = 1
    metrics["sphinx_last_scan_seconds"] = int(time.time())
    return "".join(
        f"{name} {value}\n" for name, value in sorted(metrics.items())
    ).encode()


def collect():
    global METRICS
    next_budget = 0
    budget = {}
    while True:
        if time.monotonic() >= next_budget:
            try:
                budget = {**budget_metrics(), "sphinx_budget_readable": 1}
                next_budget = time.monotonic() + 3600
            except READ_ERRORS:
                budget = {"sphinx_budget_readable": 0}
                next_budget = time.monotonic() + 300
        try:
            METRICS = snapshot(budget)
        except READ_ERRORS:
            METRICS = b"sphinx_probe_ready 0\n"
        time.sleep(60)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path != "/metrics":
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
        self.end_headers()
        self.wfile.write(METRICS)


if __name__ == "__main__":
    if not re.fullmatch("[0-9]{12}", os.environ["AWS_ACCOUNT_ID"]) or os.environ[
        LIFECYCLE
    ] not in ("true", "false"):
        raise SystemExit("Check account and environment lifecycle settings")
    threading.Thread(target=collect, daemon=True).start()
    HTTPServer(("127.0.0.1", 9478 if ENVIRONMENT == "prod" else 9477), Handler).serve_forever()
