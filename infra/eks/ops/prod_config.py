"""Pinned deployment inputs. Keep credentials and account-specific values out of git."""

import datetime
import re
import json
import subprocess
from control import ROOT, require, REGION, Hold
from prod_state import CLUSTER

VERSIONS = {
    "kubernetes": "1.36", "node_release": "1.36.8-20261225",
    "cni": "v1.23.4-eksbuild.3", "proxy": "v1.36.0-eksbuild.77",
    "dns": "v1.14.7-eksbuild.42", "identity": "v1.4.1-eksbuild.3", "redis": "7.1",
}
CONTROLLERS = {
    "karpenter": "1.16.0", "karpenter-crd": "1.16.0",
    "cluster-autoscaler": "9.59.0", "autoscalerImage": "v1.36.0",
    "aws-load-balancer-controller": "3.8.0", "metrics-server": "3.14.0",
}
SHA = re.compile("[0-9a-f]{40}")
DIGEST = re.compile("sha256:[0-9a-f]{64}")
SERVICES = ("api", "web")
ATTEMPTS = ("gateway", "runner", "sidecar")
TEST_HOST = "sphinx-prod.test"


def latest_main():
    # Use the operator's Git credential manager for private repositories.
    result = subprocess.run(["git", "ls-remote", "--exit-code", "https://github.com/45sangmin99/project-c.git",
                             "refs/heads/main"], check=False, capture_output=True, text=True, timeout=40)
    fields = result.stdout.split()
    require(result.returncode == 0 and len(fields) == 2 and fields[1] == "refs/heads/main"
            and SHA.fullmatch(fields[0]), "cannot verify the latest main commit")
    return fields[0]


def release_images(state, revision, attempt_images):
    require(SHA.fullmatch(revision), "use a full commit SHA")
    repo = "sphinx/dev-eks" if state.trial else "sphinx/prod-eks"
    client = state.session.client("ecr")
    images = {}
    if state.trial:
        # The private rehearsal reuses the read-only results of a verified dev
        # build. Only production ECR digests are permitted on a public launch.
        for page in client.get_paginator("describe_images").paginate(repositoryName=repo):
            for image in page["imageDetails"]:
                for tag in image.get("imageTags", []):
                    for role in SERVICES + ATTEMPTS:
                        if tag.startswith(f"{role}-dev-{revision}-"):
                            images[role] = image["imageDigest"]
    else:
        require(set(attempt_images) == set(ATTEMPTS) and all(DIGEST.fullmatch(v)
                for v in attempt_images.values()), "pin three production attempt digests")
        images.update(attempt_images)
        for role in SERVICES:
            found = client.describe_images(repositoryName=repo, imageIds=[{"imageTag": f"{role}-prod-{revision}"}])
            images[role] = found["imageDetails"][0]["imageDigest"]
        for digest in set(attempt_images.values()):
            client.describe_images(repositoryName=repo, imageIds=[{"imageDigest": digest}])
    require(set(images) == set(SERVICES + ATTEMPTS) and all(DIGEST.fullmatch(v) for v in images.values()),
            "wait for the verified web, API and workspace images")
    prefix = f"{state.account}.dkr.ecr.{REGION}.amazonaws.com/{repo}@"
    return {role: prefix + digest for role, digest in images.items()}


def trial_certificate(state):
    # No private key is put into a Terraform variable, file, log or state.
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    require(state.trial, "private certificate only for isolated rehearsals")
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, TEST_HOST)])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(subject).issuer_name(subject)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - datetime.timedelta(minutes=5))
            .not_valid_after(now + datetime.timedelta(days=2))
            .add_extension(x509.SubjectAlternativeName([x509.DNSName(TEST_HOST)]), False)
            .sign(key, hashes.SHA256()))
    pem = cert.public_bytes(serialization.Encoding.PEM)
    arn = state.session.client("acm").import_certificate(
        Certificate=pem, PrivateKey=key.private_bytes(serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8, serialization.NoEncryption()),
        Tags=[{"Key": "SphinxBase", "Value": state.name}, {"Key": "Environment", "Value": "prod"}]
    )["CertificateArn"]
    state.put("operations/cert.json", {"arn": arn, "ca": pem.decode()})
    return arn


def shared_network(base):
    return {**{key: base["shared_db"][key] for key in ("vpc_id", "security_group", "subnets")},
            "worker_cidrs": base["worker_cidrs"]}


def inputs(state, base, run, settings):
    require(base["name"] == state.name and base["state"] == state.bucket, "base mismatch")
    if state.trial:
        existing = state.read("operations/cert.json")
        cert = existing["arn"] if existing else trial_certificate(state)
        ingress = {"host": TEST_HOST, "certificate_arn": cert, "trusted_cidrs": [base["operator_cidr"]]}
    else:
        ingress = settings["ingress"]
        require(ingress["host"] not in (TEST_HOST, "sphinxjudge.duckdns.org")
                and not ingress["host"].endswith((".test", ".invalid", ".localhost"))
                and ingress["certificate_arn"].startswith(f"arn:aws:acm:{REGION}:{state.account}:certificate/"),
                "provide a dedicated live domain and certificate")
        details = state.session.client("acm").describe_certificate(CertificateArn=ingress["certificate_arn"])["Certificate"]
        require(details["Status"] == "ISSUED" and ingress["host"] in details["SubjectAlternativeNames"],
                "domain is not covered by the live certificate")
    ami = state.session.client("ssm").get_parameter(
        Name="/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64")["Parameter"]["Value"]
    return dict(account_id=state.account, environment="prod", runtime_id=run,
                network=base["network"], roles=base["roles"], ingress=ingress,
                shared_db=None if state.trial else shared_network(base),
                operator_cidr=base["operator_cidr"], versions=VERSIONS,
                private_trial=state.trial, dns_zone_id=None if state.trial else settings.get("dns_zone_id"),
                management={"ami": ami, "profile": base["operator_profile"], "delivery_role": base["delivery_role"]},
                capacity={"service_types": ["t3.xlarge"], "service_max": 2 if state.trial else 6,
                          "service_disk_gib": 30, "redis_node": "cache.t4g.micro" if state.trial else "cache.t4g.small"},
                monitor=None if state.trial else settings.get("monitor"))


def chart_values(state, base, outputs, images, settings):
    import yaml
    release = outputs["release"]
    require(release["environment"] == "prod" and release["cluster"] == CLUSTER
            and release["vpc"] == base["network"]["vpc_id"], "wrong cluster")
    values = yaml.safe_load((ROOT / "chart/values-prod.yaml").read_text(encoding="utf-8"))
    values.update({k: v for k, v in release.items() if k != "redis"})
    values["bucket"] = base["bucket"]
    values["images"] = {role: images["web" if role == "web" else "api"] for role in values["replicas"]}
    values["attempt"] = {"provider": "antigravity" if state.trial else "raon"}
    for role in ATTEMPTS:
        values["attempt"][role] = {
            "image": images[role],
            "requests": {"cpu": "500m" if role == "runner" else "150m",
                         "memory": "1Gi" if role == "runner" else "256Mi"},
            "limits": {"cpu": "2" if role == "runner" else "500m",
                       "memory": "3Gi" if role == "runner" else "512Mi"},
        }
    values["raonOptOutConfirmed"] = not state.trial and settings.get("raonOptOutConfirmed") is True
    values["proctoring"] = not state.trial and settings.get("proctoring") is True
    values["pool"].update({
        "instanceProfile": base["attempts_profile"],
        "ami": settings["attempt_ami"],
        "instanceTypes": ["t3.large"] if state.trial else ["m6i.xlarge", "m6a.xlarge"],
        "capacityTypes": ["on-demand"],
        "limits": {"cpu": "2" if state.trial else "96", "memory": "8Gi" if state.trial else "384Gi"},
        "gvisorRelease": "release-20261230.0",
        "gvisorSha512": ("6cf891ee9207a05b1ee5807924c2d61b78f55f5379fb21f73480da0a39d07bb0"
                         "b32ae2236e2e918fdaf8d97411452934fe79bd4a0875c57fe8b75494d2f6e1d0"),
        "compatibilityVerified": settings.get("compatibilityVerified") is True,
    })
    return values
