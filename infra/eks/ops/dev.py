"""Trusted default-branch workflow entry point. Never called by PR validation."""

import json
import os

from checks import run_test, session_preflight
from control import CLUSTER, RUN_ID, cluster, require, with_config
from release import scale_relay, settings, update
from runs import finish, reserve
from runtime import check_shared, init, start, stop


def main():
    mode = os.environ["EKS_ACTION"]
    run = os.environ["SPHINX_RUN"]
    require(
        RUN_ID.fullmatch(run)
        and os.environ.get("GITHUB_ACTIONS") == "true"
        and os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch"
        and os.environ["GITHUB_REPOSITORY"] == "45sangmin99/project-c"
        and run == os.environ["GITHUB_RUN_ID"] + "-" + os.environ["GITHUB_RUN_ATTEMPT"]
        and os.environ["GITHUB_REF"] == "refs/heads/" + os.environ["DEFAULT_BRANCH"],
        "manual, approved default branch run required",
    )
    if mode == "status":
        data = cluster()
        print(
            json.dumps(
                {
                    "name": CLUSTER,
                    "status": data["status"] if data else "ABSENT",
                    "runtime": data["tags"]["SphinxRuntime"] if data else None,
                }
            )
        )
        return
    if mode == "stop":
        stop()
        return
    if mode == "start":
        print(start(run)["alb"])
        return
    if mode in ("test", "load"):
        origin = (
            "https://" + json.loads(os.environ["EKS_RUNTIME_INPUTS"])["ingress"]["host"]
        )
        session_preflight(origin, mode == "load")
        require(
            settings()["bucket"] == os.environ["WORKSPACE_PRIVATE_BUCKET"],
            "wrong test storage",
        )
        current = start(run)
        require(origin == current["origin"], "unexpected dev origin")
        isolated = os.environ["ISOLATED"] == "true"
        try:
            reserve(run, current["runtimeId"], isolated)
            run_test(current, run, isolated)
        finally:
            finish(run, local=True)
        return
    check_shared(cluster(), init())
    if mode in ("release-services", "release-attempts"):
        update(mode)
    elif mode == "relay":
        scale_relay(int(os.environ["RELAY_COUNT"]))
    else:
        raise ValueError("Unsupported action")


if __name__ == "__main__":
    with_config(main)
