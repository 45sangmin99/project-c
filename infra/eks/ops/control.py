"""Helpers for the out-of-cluster operator. No credentials are printed."""

import json
import os
import re
import subprocess
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGION = "ap-northeast-2"
CLUSTER = "sphinx-dev"
RUN_ID = re.compile(r"[0-9]{1,20}-[0-9]{1,4}")
RUNTIME = re.compile(r"sphinx-dev-[a-z0-9-]{1,40}")


class Hold(RuntimeError):
    """Fail closed with an operator-safe description."""


def require(condition, message):
    if not condition:
        raise Hold(message)


def command(*args, stdin=None, timeout=120, environment=None, cwd=None, show=False):
    try:
        result = subprocess.run(
            list(args),
            input=stdin,
            capture_output=True,
            timeout=timeout,
            cwd=cwd,
            env=environment,
            check=False,
            text=True,
            encoding="utf-8",
        )
    except (OSError, subprocess.SubprocessError) as error:
        raise Hold(args[0] + " unavailable or timed out") from error
    if show:
        print(result.stdout[-2000:], flush=True)
    # subprocess errors can contain signed URLs, secret values and responses.
    require(result.returncode == 0, f"{args[0]} {args[1].split('=')[0]} failed")
    return result.stdout.strip()


def aws(service, action, *args):
    data = command(
        "aws",
        service,
        action,
        *args,
        "--output",
        "json",
        "--region",
        REGION,
        "--no-cli-pager",
        timeout=150,
    )
    return json.loads(data) if data else {}


def kube(*args, stdin=None, timeout=120):
    return command(
        "kubectl", "--request-timeout=60s", *args, stdin=stdin, timeout=timeout
    )


def resource(kind, name=None, namespace=None, labels=None):
    args = ["get", kind, "-o", "json"]
    if namespace:
        args += ["-n", namespace]
    if name:
        args += [name, "--ignore-not-found=true"]
    if labels:
        args += ["-l", labels]
    data = kube(*args)
    return json.loads(data) if data else None


def dev_database():
    # Existing dev uses a different database name. Pin both the specific host
    # and the database before admitting this migration path.
    host = os.environ.get("SPHINX_EXISTING_DEV_HOST")
    if host:
        require(
            host == os.environ.get("PGHOST") and os.environ.get("PGDATABASE") == "sphinx",
            "existing dev database and host must match",
        )
        return "sphinx"
    return "sphinx_dev"


def operator():
    account = os.environ["AWS_ACCOUNT_ID"]
    require(re.fullmatch(r"[0-9]{12}", account), "account missing")
    require(
        aws("sts", "get-caller-identity")["Account"] == account, "wrong AWS account"
    )
    require(
        os.environ.get("PGDATABASE") == dev_database()
        and os.environ.get("PGUSER") == "sphinx_dev_ops"
        and os.environ.get("PGSSLMODE") == "verify-full"
        and os.environ.get("PGSSLROOTCERT")
        and os.environ.get("PGHOST"),
        "private dev SQL settings required",
    )
    return account


def cluster():
    names = aws("eks", "list-clusters")["clusters"]
    if CLUSTER not in names:
        return None
    data = aws("eks", "describe-cluster", "--name", CLUSTER)["cluster"]
    tags = data["tags"]
    require(
        tags.get("Environment") == "dev"
        and tags.get("ManagedBy") == "sphinx-runtime"
        and RUNTIME.fullmatch(tags.get("SphinxRuntime", "")),
        "unexpected shared cluster ownership",
    )
    return data


def connect(data):
    require(data["status"] == "ACTIVE", "cluster not active")
    command(
        "aws",
        "eks",
        "update-kubeconfig",
        "--region",
        REGION,
        "--name",
        CLUSTER,
        "--alias",
        CLUSTER,
        "--kubeconfig",
        os.environ["KUBECONFIG"],
    )
    actual = kube(
        "config", "view", "--minify", "-o", "jsonpath={.clusters[0].cluster.server}"
    )
    require(actual == data["endpoint"], "unexpected Kubernetes endpoint")


def sql(source, **params):
    # Use psql's quoted variables, a fresh session and an explicit, bounded lock wait.
    args = ["psql", "-XqAt", "--no-password", "-v", "ON_ERROR_STOP=1"]
    for name, value in params.items():
        require(re.fullmatch(r"[a-z_]+", name), "SQL argument name")
        args.extend(["-v", f"{name}={value}"])
    prefix = (
        "SET statement_timeout='40s'; SET lock_timeout='5s'; SET TIME ZONE 'UTC';\n"
        f"DO $$ BEGIN IF current_database()<>'{dev_database()}' OR current_user<>'sphinx_dev_ops' "
        "THEN RAISE EXCEPTION 'invalid scope'; END IF; END $$;\n"
    )
    result = command(
        *args,
        stdin=prefix + source + "\n",
        timeout=60,
        environment={**os.environ, "PGCONNECT_TIMEOUT": "8"},
    )
    return json.loads(result) if result else None


def alert(reason, reference):
    message = f"[Sphinx dev] {reference} · {reason}"
    print(message, flush=True)
    url = os.environ.get("DISCORD_WEBHOOK", "")
    if not re.fullmatch(
        r"https://(?:discord(?:app)?\.com)/api/webhooks/[0-9]+/[A-Za-z0-9_.-]+", url
    ):
        print("Discord webhook unavailable", flush=True)
        return
    try:
        req = urllib.request.Request(
            url,
            json.dumps(
                {
                    "content": message[:1900],
                    "allowed_mentions": {"parse": []},
                }
            ).encode(),
            {"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=8) as reply:
            require(200 <= reply.status < 300, "Discord failure")
    except (Hold, OSError, ValueError):
        print("Discord delivery failed", flush=True)


def with_config(main):
    with tempfile.TemporaryDirectory(prefix="sphinx-eks-") as directory:
        os.environ["KUBECONFIG"] = str(Path(directory) / "kubeconfig")
        try:
            operator()
            main()
        except Exception as error:  # noqa: BLE001 - Never expose raw subprocess payloads to CI.
            reason = str(error) if isinstance(error, Hold) else type(error).__name__
            alert("보류 · " + reason, os.getenv("SPHINX_RUN", "shared"))
            raise SystemExit(1) from None
