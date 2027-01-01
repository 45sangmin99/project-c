"""Submit a hash-pinned, non-secret bundle to the exact private bootstrap host."""

import hashlib
import io
import json
import re
import tarfile
import time

from control import ROOT, REGION, Hold, require
from prod_config import CONTROLLERS
from prod_state import CLUSTER, wait_for


def delivery_policy(account):
    # Same constraints for the two releases. Do not create another copy of
    # the CEL policy that can drift out of sync with the dev review gates.
    source = (ROOT / "dev-delivery/release-access.yaml").read_text(encoding="utf-8")
    return (source.replace("ACCOUNT_ID", account).replace("sphinx:dev-release", "sphinx:prod-release")
            .replace("sphinx-dev-", "sphinx-prod-").replace("sphinx/dev-eks", "sphinx/prod-eks")
            .replace("namespace: dev", "namespace: prod").replace("== 'dev'", "== 'prod'")
            .replace("pinned dev", "pinned prod"))


def bundle(context):
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode="w:gz") as archive:
        def write(name, data):
            content = data.encode("utf-8")
            header = tarfile.TarInfo(name)
            header.mode = 0o600
            header.size = len(content)
            archive.addfile(header, io.BytesIO(content))
        files = [ROOT / "ops" / name for name in
                 ("control.py", "release.py", "prod_host.py", "prod_database.py", "safety.py", "prod_host.sh")]
        files += [ROOT / "sql" / name for name in ("grants.sql", "prod-operations.sql", "published.sql", "verify-prod.sql")]
        files += [ROOT / "chart" / name for name in ("Chart.yaml", "values.yaml")]
        files += [f for f in (ROOT / "chart/templates").iterdir() if f.suffix in (".tpl", ".yaml")]
        for path in files:
            require(not path.is_symlink(), "refusing symlink")
            write(path.relative_to(ROOT).as_posix(), path.read_text(encoding="utf-8"))
        write("context.json", json.dumps(context))
        write("access.yaml", delivery_policy(context["account"]))
    return stream.getvalue()


def remote(state, action, values=None, revision=None, *, prelaunch=False):
    require(action in {"system", "storage", "trial-db", "deploy", "check", "drain", "reopen", "unbind", "probe", "failure", "inspect"},
            "unknown action")
    outputs = state.outputs("runtime")
    base = state.outputs("production")["base"]
    release = outputs["release"]
    instance = outputs["operator_instance"]
    require(re.fullmatch("i-[0-9a-f]{17}", instance) and release["cluster"] == CLUSTER
            and release["environment"] == "prod" and base["name"] == state.name
            and base["network"]["vpc_id"] == release["vpc"], "foreign management host")
    vm = state.session.client("ec2").describe_instances(InstanceIds=[instance])["Reservations"][0]["Instances"][0]
    tags = {tag["Key"]: tag["Value"] for tag in vm["Tags"]}
    require(vm["VpcId"] == release["vpc"] and tags.get("Environment") == "prod"
            and tags.get("SphinxRuntime") == release["runtimeId"]
            and vm["PrivateIpAddress"] + "/32" == base["operator_cidr"] and not vm.get("PublicIpAddress"),
            "management host does not belong to this deployment")
    context = {
        "action": action, "account": state.account, "base": base, "release": release, "controllers": CONTROLLERS,
        "trial": state.trial, "ca": (state.read("operations/cert.json") or {}).get("ca"),
        "values": values, "revision": revision, "prelaunch": prelaunch,
    }
    data = bundle(context)
    digest = hashlib.sha256(data).hexdigest()
    key = "bootstrap/" + digest + ".tgz"
    state.s3.put_object(Bucket=state.bucket, Key=key, Body=data)
    ssm = state.session.client("ssm")
    wait_for(lambda: any(item["PingStatus"] == "Online" for item in
                         ssm.describe_instance_information(Filters=[{"Key": "InstanceIds", "Values": [instance]}])
                         ["InstanceInformationList"]), "SSM unavailable", 480)
    script = f"""set -eu
umask 077
export AWS_DEFAULT_REGION={REGION} AWS_REGION={REGION} AWS_PAGER='' PYTHONDONTWRITEBYTECODE=1
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
aws s3 cp s3://{state.bucket}/{key} bundle.tgz --only-show-errors
echo '{digest}  bundle.tgz' | sha256sum -c -
tar -xzf bundle.tgz
bash ops/prod_host.sh
"""
    command = ssm.send_command(InstanceIds=[instance], DocumentName="AWS-RunShellScript",
                               TimeoutSeconds=300, Comment="Sphinx production " + action,
                               Parameters={"commands": [script], "executionTimeout": ["3200"]})["Command"]["CommandId"]
    print("Private host:", action, command, flush=True)
    end = time.monotonic() + 3600
    while time.monotonic() < end:
        try:
            result = ssm.get_command_invocation(CommandId=command, InstanceId=instance)
        except ssm.exceptions.InvocationDoesNotExist:
            time.sleep(3)
            continue
        if result["Status"] in ("Pending", "InProgress", "Delayed", "Cancelling"):
            time.sleep(8)
            continue
        for line in result["StandardOutputContent"].splitlines():
            if line.startswith("SPHINX "):
                print(line[:350], flush=True)
        require(result["Status"] == "Success" and "SPHINX complete" in result["StandardOutputContent"],
                "private host failed at " + action + " (see SSM command status)")
        return
    raise Hold("SSM command timeout; check private host before retry")
