"""Roll out only the two tested dev images. No secrets or kubeconfig in the repo."""

import json
import os
import re
import subprocess
import time

ORDER = ("api", "worker", "relay", "web")
DIGEST = re.compile(r"sha256:[a-f0-9]{64}")
IMAGE = "/spec/template/spec/containers/0/image"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def kube(*args):
    # Avoid printing any environment values from the Deployment response.
    result = subprocess.run(
        ["kubectl", "--context", "sphinx-dev", "-n", "dev", "--request-timeout=12s", *args, "-o", "json"],
        capture_output=True,
        timeout=35,
    )
    require(result.returncode == 0, "dev Kubernetes request failed: " + " ".join(args[:2]))
    return json.loads(result.stdout)


def image_of(deployment, service):
    spec = deployment["spec"]["template"]["spec"]
    containers = spec["containers"]
    require(
        deployment["metadata"]["namespace"] == "dev"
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
        desired > 0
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


def wait(service, uid, expected, generation):
    deadline = time.monotonic() + 285
    while time.monotonic() < deadline:
        current = get(service)
        meta = current["metadata"]
        require(
            meta["uid"] == uid and meta["generation"] == generation and image_of(current, service) == expected,
            "concurrent rollout of " + service,
        )
        if ready(current):
            print(service + " ready at " + expected.split("@")[-1], flush=True)
            return
        time.sleep(4)
    raise RuntimeError(service + " timed out")


def rollout(repo, digests, check_head):
    require(set(digests) == {"api", "web"} and all(DIGEST.fullmatch(d) for d in digests.values()),
            "need tested service digests")
    old = {role: get(role) for role in ORDER}
    for role, deployment in old.items():
        image = image_of(deployment, role)
        require(ready(deployment) and image.startswith(repo + "@") and DIGEST.fullmatch(image[len(repo) + 1:]),
                role + " is not a stable dev release")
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
            wait(role, meta["uid"], image, meta["generation"] + 1)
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
                    and current["metadata"]["generation"] == meta["generation"] + 1
                    and image_of(current, role) == attempted,
                    "skip concurrent update",
                )
                change(role, current, previous)
                wait(role, meta["uid"], previous, meta["generation"] + 2)
            except Exception:
                failed.append(role)
        if failed:
            raise RuntimeError("operator must check: " + ", ".join(failed)) from None
        raise


def check_head():
    head = subprocess.check_output(
        ["gh", "api", "repos/45sangmin99/project-c/git/ref/heads/dev", "--jq", ".object.sha"],
        text=True, timeout=30,
    ).strip()
    require(head == os.environ["GITHUB_SHA"], "newer dev push found, refusing stale delivery")


if __name__ == "__main__":
    require(
        os.environ.get("GITHUB_REPOSITORY") == "45sangmin99/project-c"
        and os.environ.get("GITHUB_REF") == "refs/heads/dev"
        and os.environ.get("GITHUB_EVENT_NAME") == "push",
        "dev pushes only",
    )
    account = os.environ["ACCOUNT"]
    require(re.fullmatch("[0-9]{12}", account), "invalid dev account")
    rollout(
        account + ".dkr.ecr.ap-northeast-2.amazonaws.com/sphinx/dev-eks",
        {"api": os.environ["API_DIGEST"], "web": os.environ["WEB_DIGEST"]},
        check_head,
    )
