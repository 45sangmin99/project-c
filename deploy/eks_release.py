"""Roll out only the two tested service images. No secrets or kubeconfig in the repo."""

import copy
import json
import os
import re
import subprocess
import time

TARGET = "dev"
ORDER = ("api", "worker", "relay", "web")
DIGEST = re.compile(r"sha256:[a-f0-9]{64}")
IMAGE = "/spec/template/spec/containers/0/image"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def kube(*args):
    # Avoid printing any environment values from the Deployment response.
    result = subprocess.run(
        ["kubectl", "--context", "sphinx-" + TARGET, "-n", TARGET, "--request-timeout=12s", *args, "-o", "json"],
        capture_output=True,
        timeout=35,
    )
    require(result.returncode == 0, TARGET + " Kubernetes request failed: " + " ".join(args[:2]))
    return json.loads(result.stdout)


def image_of(deployment, service):
    spec = deployment["spec"]["template"]["spec"]
    containers = spec["containers"]
    require(
        deployment["metadata"]["namespace"] == TARGET
        and deployment["metadata"]["name"] == service
        and spec["serviceAccountName"] == service
        and len(containers) == 1 and containers[0]["name"] == service,
        "unexpected service identity",
    )
    return containers[0]["image"]


def ready(deployment):
    status = deployment.get("status", {})
    desired = deployment["spec"]["replicas"]
    return (
        desired >= (2 if TARGET == 'prod' else 1)
        and status.get("observedGeneration") == deployment["metadata"]["generation"]
        and all(status.get(k) == desired for k in (
            "replicas", "updatedReplicas", "readyReplicas", "availableReplicas"
        ))
        and status.get("unavailableReplicas", 0) == 0
        and status.get("terminatingReplicas", 0) == 0
    )


def get(service):
    return kube("get", "deployment/" + service)


def change(service, deployment, new_image):
    operations = [
        {"op": "test", "path": "/metadata/uid", "value": deployment["metadata"]["uid"]},
        {"op": "test", "path": "/metadata/generation", "value": deployment["metadata"]["generation"]},
        {"op": "test", "path": IMAGE, "value": image_of(deployment, service)},
        {"op": "replace", "path": IMAGE, "value": new_image},
    ]
    kube("patch", "deployment/" + service, "--type=json", "--patch", json.dumps(operations))


def matching_revision(current, prior, generation):
    if TARGET == "dev":
        return current["metadata"]["generation"] == generation
    # HPA may advance generation during a rollout. Allow replica changes
    # only. UID and digest are checked by the caller.
    if current["metadata"]["generation"] < generation:
        return False
    def stable(obj):
        spec = copy.deepcopy(obj["spec"])
        spec.pop("replicas", None)
        spec["template"]["spec"]["containers"][0].pop("image", None)
        return spec
    return stable(current) == stable(prior)


def wait(service, uid, expected, generation, prior):
    deadline = time.monotonic() + 285
    while time.monotonic() < deadline:
        current = get(service)
        meta = current["metadata"]
        require(
            meta["uid"] == uid and matching_revision(current, prior, generation) and image_of(current, service) == expected,
            "concurrent rollout of " + service,
        )
        if ready(current):
            print(service + " ready at " + expected.split("@")[-1], flush=True)
            return
        time.sleep(4)
    raise RuntimeError(service + " timed out")


def rollout(repo, digests, check_head, smoke=None):
    require(set(digests) == {"api", "web"} and all(DIGEST.fullmatch(d) for d in digests.values()),
            "need tested service digests")
    old = {role: get(role) for role in ORDER}
    for role, deployment in old.items():
        image = image_of(deployment, role)
        require(ready(deployment) and image.startswith(repo + "@") and DIGEST.fullmatch(image[len(repo) + 1:]),
                role + " is not a stable " + TARGET + " release")
    check_head()
    changes = []
    try:
        for role in ORDER:
            deployment = old[role]
            image = repo + "@" + digests["web" if role == "web" else "api"]
            if image == image_of(deployment, role):
                continue
            # Record before the write. A timeout may hide a successful API call.
            changes.append((role, image))
            meta = deployment["metadata"]
            change(role, deployment, image)
            wait(role, meta["uid"], image, meta["generation"] + 1, deployment)
        if smoke:
            smoke()
    except Exception:
        failed = []
        for role, attempted in reversed(changes):
            try:
                current = get(role)
                meta = old[role]["metadata"]
                previous = image_of(old[role], role)
                if image_of(current, role) == previous:
                    continue
                require(
                    current["metadata"]["uid"] == meta["uid"]
                    and matching_revision(current, old[role], meta["generation"] + 1)
                    and image_of(current, role) == attempted,
                    "skip concurrent update",
                )
                change(role, current, previous)
                wait(role, meta["uid"], previous, current["metadata"]["generation"] + 1, old[role])
            except Exception:
                failed.append(role)
        if failed:
            raise RuntimeError("operator must check: " + ", ".join(failed)) from None
        raise


def check_head():
    head = subprocess.check_output(
        ["gh", "api", "repos/45sangmin99/project-c/git/ref/heads/" + ("main" if TARGET == "prod" else "dev"), "--jq", ".object.sha"],
        text=True, timeout=30,
    ).strip()
    require(head == os.environ["GITHUB_SHA"], "newer push found, refusing stale delivery")


def smoke_production():
    origin = os.environ["PROD_ORIGIN"]
    require(re.fullmatch(r"https://[a-z0-9][a-z0-9.-]*[a-z0-9]", origin)
            and origin != "https://sphinxjudge.duckdns.org", "invalid origin")
    expected = {"/version.txt": os.environ["GITHUB_SHA"], "/health.txt": "ok",
                "/api/health/ready": '{"service":"api","status":"ok"}'}
    for path, body in expected.items():
        response = subprocess.run(["curl", "-fsS", "--max-time", "12", "--retry", "2",
                                   "-H", "Cache-Control: no-cache", origin + path],
                                  capture_output=True, text=True, timeout=40)
        require(response.returncode == 0 and response.stdout.strip() == body,
                "production HTTPS check failed: " + path)


def target(ref, event):
    if ref == "refs/heads/dev" and event == "push":
        return "dev"
    if ref == "refs/heads/main" and event in ("push", "workflow_dispatch"):
        return "prod"
    raise RuntimeError("not a release event")


if __name__ == "__main__":
    require(os.environ.get("GITHUB_REPOSITORY") == "45sangmin99/project-c", "wrong repository")
    TARGET = target(os.environ.get("GITHUB_REF"), os.environ.get("GITHUB_EVENT_NAME"))
    account = os.environ["ACCOUNT"]
    require(re.fullmatch("[0-9]{12}", account), "invalid release account")
    rollout(
        account + ".dkr.ecr.ap-northeast-2.amazonaws.com/sphinx/" + TARGET + "-eks",
        {"api": os.environ["API_DIGEST"], "web": os.environ["WEB_DIGEST"]},
        check_head, smoke_production if TARGET == "prod" else None,
    )
