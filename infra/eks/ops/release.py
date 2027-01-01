"""Rolling releases on the shared dev cluster. No schema changes."""

import base64
import json
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlparse

from control import (
    CLUSTER,
    REGION,
    ROOT,
    Hold,
    alert,
    aws,
    command,
    dev_database,
    kube,
    require,
    resource,
)

ORDER = ("api", "worker", "relay", "web")
NS = "dev"
ATTEMPTS = "sphinx-attempts-dev"


def settings():
    values = json.loads(os.environ["EKS_VALUES"])
    require(
        values.get("environment") == "dev"
        and values["pool"]["compatibilityVerified"] is True,
        "gVisor and provider compatibility approval missing",
    )
    require(
        values["pool"]["capacityTypes"] == ["on-demand"],
        "protected on-demand attempt nodes required",
    )
    require(
        all(values["replicas"][name] == 1 for name in ORDER),
        "dev must start with one replica per service",
    )
    return values


def validate_images(items):
    account = os.environ["AWS_ACCOUNT_ID"]
    base = account + ".dkr.ecr." + REGION + ".amazonaws.com/"
    repositories = set(json.loads(os.environ["EKS_REPOSITORIES"]))
    for image in set(items):
        require(image.startswith(base), "private ECR image required")
        repo, sep, digest = image[len(base) :].partition("@")
        require(
            repo in repositories
            and sep
            and re.fullmatch(r"sha256:[0-9a-f]{64}", digest),
            "unapproved image",
        )
        info = aws(
            "ecr",
            "describe-images",
            "--repository-name",
            repo,
            "--image-ids",
            "imageDigest=" + digest,
        )
        require(
            len(info["imageDetails"]) == 1
            and info["imageDetails"][0]["imageDigest"] == digest,
            "image missing",
        )


def images(values):
    pilot = values.get("pilot") or {}
    return [
        entry["image"]
        for group in (values["attempt"], pilot)
        for entry in (group.get(key) for key in ("gateway", "runner", "sidecar"))
        if entry
    ]


def configure_system():
    # No untrusted workloads can schedule in kube-system. Strict CNI otherwise
    # blocks DNS, metrics and the provisioning controllers on first launch.
    manifest = {
        "apiVersion": "networking.k8s.io/v1",
        "kind": "NetworkPolicy",
        "metadata": {"namespace": "kube-system", "name": "sphinx-infrastructure"},
        "spec": {
            "podSelector": {},
            "policyTypes": ["Ingress", "Egress"],
            "ingress": [{}],
            "egress": [{}],
        },
    }
    apply(json.dumps(manifest))


def install_controllers(values):
    cluster_name = values.get("cluster", CLUSTER)
    ha = 2 if cluster_name == "sphinx-prod" else 1
    versions = json.loads(os.environ["EKS_CONTROLLERS"])
    charts = [
        ("karpenter-crd", "oci://public.ecr.aws/karpenter/karpenter-crd", None, {}),
        (
            "karpenter",
            "oci://public.ecr.aws/karpenter/karpenter",
            None,
            {
                "settings": {
                    "clusterName": cluster_name,
                    "clusterEndpoint": values["endpoint"],
                },
                "serviceAccount": {"name": "karpenter"},
                "replicas": ha,
            },
        ),
        (
            "cluster-autoscaler",
            "cluster-autoscaler",
            "https://kubernetes.github.io/autoscaler",
            {
                "autoDiscovery": {"clusterName": cluster_name},
                "awsRegion": REGION,
                "rbac": {"serviceAccount": {"name": "cluster-autoscaler"}},
                "image": {"tag": versions["autoscalerImage"]},
            },
        ),
        (
            "aws-load-balancer-controller",
            "aws-load-balancer-controller",
            "https://aws.github.io/eks-charts",
            {
                "clusterName": cluster_name,
                "region": REGION,
                "vpcId": values["vpc"],
                "serviceAccount": {"name": "aws-load-balancer-controller"},
                "replicaCount": ha,
            },
        ),
        (
            "metrics-server",
            "metrics-server",
            "https://kubernetes-sigs.github.io/metrics-server",
            {},
        ),
    ]
    for name, chart, repo, options in charts:
        version = versions[name]
        if cluster_name == "sphinx-prod":
            print("SPHINX installing", name, version, flush=True)
        require(
            re.fullmatch(r"\d+\.\d+\.\d+", version), "controller version must be pinned"
        )
        if name != "karpenter-crd":
            options["nodeSelector"] = {"sphinx.run/pool": "services"}
        command(
            "helm",
            "upgrade",
            "--install",
            name,
            chart,
            *(["--repo", repo] if repo else []),
            "--version",
            version,
            "--namespace",
            "kube-system",
            "--atomic",
            "--wait",
            "--timeout",
            "8m",
            "-f",
            "-",
            stdin=json.dumps(options),
            timeout=1000,
        )


def secret(name, namespace=NS):
    raw = aws(
        "secretsmanager", "get-secret-value", "--secret-id", "/sphinx/" + namespace + "/eks/" + name
    )
    value = json.loads(raw["SecretString"])
    require(
        isinstance(value, dict)
        and value
        and all(isinstance(s, str) for s in value.values()),
        "invalid secret format",
    )
    return value


def apply(manifest):
    kube(
        "apply",
        "--server-side",
        "--field-manager=sphinx-release",
        "-f",
        "-",
        stdin=manifest,
    )


def write_secret(name, values, kind="Opaque", namespace=NS):
    # The manifest stays on stdin. Server-side apply avoids last-applied copies.
    data = {k: base64.b64encode(v.encode()).decode() for k, v in values.items()}
    apply(
        json.dumps(
            {
                "apiVersion": "v1",
                "kind": "Secret",
                "type": kind,
                "metadata": {"namespace": namespace, "name": name},
                "data": data,
            }
        )
    )


def validate_collector(tls, namespace=NS):
    certificate = tls["tls.crt"]
    command("openssl", "x509", "-noout", "-checkend", "86400", stdin=certificate)
    dns = command(
        "openssl", "x509", "-noout", "-ext", "subjectAltName", stdin=certificate
    )
    require(
        f"collector.{namespace}.svc" in re.findall(r"DNS:([^,\s]+)", dns),
        "collector certificate SAN missing",
    )
    # Keep private keys off disk and out of command-line arguments and error messages.
    expected = command("openssl", "x509", "-noout", "-pubkey", stdin=certificate)
    actual = command(
        "openssl", "pkey", "-pubout", "-passin", "pass:", stdin=tls["tls.key"]
    )
    require(expected and expected == actual, "collector key mismatch")
    with TemporaryDirectory() as directory:
        ca = Path(directory) / "ca.pem"
        ca.write_text(tls["ca.crt"], encoding="ascii")
        command(
            "openssl",
            "verify",
            "-purpose",
            "sslserver",
            "-verify_hostname",
            f"collector.{namespace}.svc",
            "-trusted",
            str(ca),
            stdin=certificate,
        )


def install_secrets(values, namespace=NS, prepared=None):
    prod = namespace == "prod"
    require(namespace in ("dev", "prod") and (not prod or values.get("environment") == "prod"), "wrong scope")
    keys = set()
    environments = {}
    for role in ORDER:
        env = (prepared[role] if prepared else secret(role + "-env", namespace)) if prod else secret(role + "-env")
        if prod:
            require(not any(k.startswith(("DEV_", "TEST_", "SPHINX_SQLITE", "LOCAL_", "DEBUG", "AUTH_URL")) or k in {"API_DOCS", "PROCTORING"} for k in env), "development override in prod")
            if role == "web" and not prepared:
                require(env.get("AUTH_ENABLED") == "true" and env.get("AUTH_JWT_PRIVATE_KEY") and any(
                    env.get(f"AUTH_{provider}_ID") and env.get(f"AUTH_{provider}_SECRET")
                    for provider in ("GITHUB", "GOOGLE")), "production OAuth is not configured")
        database = urlparse(env["DATABASE_URL"])
        query = parse_qs(database.query)
        require(
            database.path == "/" + ("sphinx_prod" if prod else dev_database())
            and database.scheme in ("postgres", "postgresql")
            and set(query) == {"sslmode", "sslrootcert"}
            and database.username == f"sphinx_{namespace}_" + role
            and database.hostname == os.environ["PGHOST"]
            and query.get("sslmode") == ["verify-full"]
            and query.get("sslrootcert") == ["/etc/ssl/rds.pem"],
            "wrong database or TLS settings",
        )
        require(
            not any(
                key.startswith(("AWS_", "KUBERNETES_", "NODE_", "PG", "LD_"))
                or (key.startswith("WORKSPACE") and key != "WORKSPACE_SIGNING_KEY")
                or key
                in {"PORT", "PROBLEM_CATALOG_ENABLED", "API_ORIGIN", "WEB_ORIGIN"}
                or key in {"EXTRA_MONITOR_UNTIL", "WORKSPACE_PROBLEMS", "DEMO_MODE"}
                for key in env
            ),
            "forbidden environment key",
        )
        if role != "web":
            env["WORKSPACE_REDIS_URL"] = values["redis"]
            keys.add(env["WORKSPACE_SIGNING_KEY"])
        if role in ("relay", "worker"):
            require(
                not any("RAON" in key or "AI_GATEWAY" in key for key in env),
                "AI key must not be on worker or relay",
            )
        if role == "api" and values["attempt"]["provider"] in ("raon", "choice"):
            require(
                env.get("RAON_API_KEY", "").strip(),
                "missing server-side AI configuration",
            )
        if role == "api" and (
            values["attempt"].get("pi") or (values.get("pilot") or {}).get("pi")
        ):
            # Until the AI gateway exists, the API calls Raon with its own key.
            gateway = env.get("AI_GATEWAY_URL", "")
            require(
                gateway.startswith("https://") and env.get("AI_GATEWAY_KEY", "").strip()
                if gateway
                else values.get("raonOptOutConfirmed")
                and env.get("RAON_API_KEY", "").strip(),
                "missing AI gateway configuration",
            )
        environments[role] = env
    require(len(keys) == 1 and next(iter(keys)).strip(), "signing material mismatch")
    tls = (prepared["collector"] if prepared else secret("collector", namespace)) if prod else secret("collector")
    if prod:
        validate_collector(tls, namespace)
    else:
        validate_collector(tls)
    for role, env in environments.items():
        write_secret(role + "-env", env, namespace=namespace)
    write_secret("collector-trust", {"ca.crt": tls["ca.crt"]}, namespace=namespace)
    write_secret(
        "collector-tls",
        {s: tls[s] for s in ["tls.crt", "tls.key"]},
        "kubernetes.io/tls", namespace=namespace,
    )


def render(values, namespace=NS):
    bundle = command(
        "helm",
        "template",
        "sphinx",
        str(ROOT / "chart"),
        "-n",
        namespace,
        "-f",
        "-",
        stdin=json.dumps(values),
    )
    deployments = {}
    base = []
    for entry in re.split(r"(?m)^---\s*$", bundle):
        if not entry.strip():
            continue
        if re.search(r"(?m)^kind: Deployment$", entry):
            name = re.search(r"(?m)^  name: (api|web|worker|relay)$", entry)
            require(name and name[1] not in deployments, "deployment name missing")
            deployments[name[1]] = entry
        else:
            base.append(entry)
    require(set(deployments) == set(ORDER), "incomplete service set")
    return "\n---\n".join(base), deployments


def ready(role):
    kube(
        "-n",
        NS,
        "rollout",
        "status",
        "deployment/" + role,
        "--timeout=390s",
        timeout=440,
    )


def deployment(role):
    return resource("deployment", role, NS)


def sequential(actions):
    # A bad rollout must also undo already completed deployments in reverse order.
    # Revisions reference the prior template, not external settings or a DB snapshot.
    previous = []
    try:
        for role, change in actions:
            before = deployment(role)
            if before:
                ready(role)
                rev = before["metadata"]["annotations"][
                    "deployment.kubernetes.io/revision"
                ]
                previous.append((role, rev, before["spec"]["template"]))
            change()
            ready(role)
            print(f"{role} ready", flush=True)
    except Exception:
        failed = []
        for role, revision, template in reversed(previous):
            try:
                if deployment(role)["spec"]["template"] != template:
                    kube(
                        "-n",
                        NS,
                        "rollout",
                        "undo",
                        "deployment/" + role,
                        "--to-revision=" + revision,
                    )
                    ready(role)
            except Exception:  # noqa: BLE001 - An undo failure must not prevent the remaining rollbacks.
                failed.append(role)
        if failed:
            alert("자동 복구 확인 필요 · " + ",".join(failed), CLUSTER)
        raise


def bootstrap(outputs):
    values = settings()
    values["pool"].update(outputs["pool"])
    values.update({k: v for k, v in outputs.items() if k != "pool"})
    validate_images(list(values["images"].values()) + images(values))
    base, deployments = render(values)
    install_controllers(values)
    apply(
        json.dumps(
            {
                "apiVersion": "v1",
                "kind": "Namespace",
                "metadata": {
                    "name": NS,
                    "labels": {
                        "sphinx.run/runtime": values["runtimeId"],
                        "elbv2.k8s.aws/pod-readiness-gate-inject": "enabled",
                    },
                },
            }
        )
    )
    install_secrets(values)
    apply(base)
    # Bindings need to exist before admission of the first load-balanced Pod.
    for role in ("api", "relay", "web"):
        require(resource("targetgroupbinding", role, NS), "target registration missing")
    sequential([(role, lambda r=role: apply(deployments[r])) for role in ORDER])


def update(mode):
    values = settings()
    if mode == "release-services":
        validate_images(list(values["images"].values()))

        def change(role):
            image = values["images"][role]
            kube("-n", NS, "set", "image", "deployment/" + role, role + "=" + image)

        roles = ORDER
    elif mode == "release-attempts":
        validate_images(images(values))
        spec = json.dumps(
            {**values["attempt"], "namespace": ATTEMPTS}, separators=(",", ":")
        )
        pilot = values.get("pilot")
        # A trailing dash removes the variable, so clearing the pilot turns it off.
        trial = (
            "WORKSPACE_PILOT=" + json.dumps(pilot, separators=(",", ":"))
            if pilot
            else "WORKSPACE_PILOT-"
        )

        def change(role):
            kube(
                "-n",
                NS,
                "set",
                "env",
                "deployment/" + role,
                "WORKSPACE_POD_SPEC=" + spec,
                trial,
            )

        # Worker reads the immutable spec stored with each generation. It must
        # understand the new shape before API starts admitting new assignments.
        roles = ("worker", "api")
    else:
        raise Hold("unsupported release")
    sequential([(role, lambda r=role: change(r)) for role in roles])


def scale_relay(count):
    require(count in (1, 2), "dev relay recovery check accepts one or two replicas")
    kube("-n", NS, "scale", "deployment/relay", "--replicas=" + str(count))
    ready("relay")
