"""Server-side state isolation for prod. Never initialize or destroy dev state."""

import contextlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time

from control import Hold, REGION, ROOT, require
from prod_shared import SHARED_ID, DATA_CIDRS, WORKERS
from runtime import TF_TYPES

CLUSTER = "sphinx-prod"
LIVE = "sphinx-prod"
TEST = re.compile(r"sphinx-prod-trial-[a-f0-9]{10}")
ACCOUNT = re.compile(r"[0-9]{12}")
RUNTIME = TF_TYPES | {"aws_instance", "aws_ssm_document", "aws_route53_record", "aws_vpc_peering_connection"}
BASE = {
    "aws_vpc", "aws_subnet", "aws_route_table", "aws_route_table_association",
    "aws_vpc_endpoint", "aws_route", "aws_internet_gateway", "aws_security_group",
    "aws_db_instance", "aws_db_subnet_group", "aws_s3_bucket",
    "aws_s3_bucket_versioning", "aws_s3_bucket_public_access_block",
    "aws_s3_bucket_policy", "aws_ecr_repository", "aws_iam_role", "aws_iam_role_policy",
    "aws_iam_role_policy_attachment", "aws_iam_instance_profile",
}
KEYS = {"runtime": "sphinx/runtime/prod/terraform.tfstate",
        "production": "sphinx/production/base/terraform.tfstate"}


def validate_database_routes(items, values):
    """Routes carry no ownership tags. Bind them to the exact pair and the managed peer."""
    shared = values["shared_db"]
    network = values["network"]
    require(shared["worker_cidrs"] == WORKERS and set(shared["subnets"]) == DATA_CIDRS
            and shared["security_group"] == network["db_security_group"]
            and shared["vpc_id"] != network["vpc_id"], "unreviewed shared database network")
    peers = [item for item in items if item["type"] == "aws_vpc_peering_connection"]
    require(len(peers) <= 1, "unexpected peer")
    peer_id = None
    if peers:
        peer = peers[0]
        attrs = peer["change"].get("after") or peer["change"]["before"]
        require(peer["address"] == "aws_vpc_peering_connection.database[0]" and
                attrs["vpc_id"] == network["vpc_id"] and attrs["peer_vpc_id"] == shared["vpc_id"],
                "unexpected peer endpoints")
        peer_id = attrs.get("id")
    routes = {}
    for zone, cidr in WORKERS.items():
        table = network["zones"][zone]["worker_routes"]
        require(table not in shared["subnets"].values(), "overlapping routing tables")
        for data, data_table in shared["subnets"].items():
            key = f'["{zone}:{data}"]'
            routes["aws_route.worker_to_db" + key] = (table, data)
            routes["aws_route.db_to_worker" + key] = (data_table, cidr)
    for item in items:
        if item["type"] != "aws_route":
            continue
        address = item["address"]
        change = item["change"]
        attrs = change.get("after") or change["before"]
        target = (attrs["route_table_id"], attrs["destination_cidr_block"])
        if address.startswith("aws_route.internet["):
            require(target in {(z["worker_routes"], "0.0.0.0/0") for z in network["zones"].values()}
                    and not attrs.get("vpc_peering_connection_id"), "unexpected default route")
            continue
        require(peers and routes.get(address) == target and
                (peer_id or change["actions"] == ["create"]) and
                attrs.get("vpc_peering_connection_id") == peer_id, "unowned shared database route")


def validate_plan(report, area, account, name, run, destroy):
    require(area in KEYS and (name == LIVE or TEST.fullmatch(name)), "unknown state")
    require(not destroy or area == "runtime" or TEST.fullmatch(name), "production data is permanent")
    require(not report.get("errored") and report.get("complete") is True, "incomplete production plan")
    require(not report.get("deferred_changes"), "deferred changes")
    values = {k: v["value"] for k, v in report["variables"].items()}
    require(ACCOUNT.fullmatch(account) and values["account_id"] == account, "foreign account")
    runtime = area == "runtime"
    require((values.get("shared_db") is not None) == (name == LIVE), "wrong database mode")
    if runtime:
        require(values["environment"] == "prod" and values["runtime_id"] == run
                and (run == name if name != LIVE else re.fullmatch("sphinx-prod-live-[a-f0-9]{10}", run))
                and values["private_trial"] == (name != LIVE), "runtime mismatch")
        if name == LIVE:
            validate_database_routes(report.get("resource_changes", []), values)
    else:
        require(values["trial_id"] == (name[-10:] if name != LIVE else ""), "wrong base")
        if name == LIVE:
            require(values["shared_db"]["identifier"] == SHARED_ID, "unexpected RDS instance")
    changes = []
    for item in report.get("resource_changes", []):
        kind = item["type"]
        change = item["change"]
        if name == LIVE and not runtime:
            require(kind not in {"aws_db_instance", "aws_db_subnet_group", "aws_security_group"},
                    "production cannot manage shared database resources")
        if name != LIVE:
            require(kind != "aws_vpc_peering_connection" and
                    not item["address"].startswith(("aws_route.worker_to_db", "aws_route.db_to_worker")),
                    "private trial cannot peer with the shared database")
        require(kind in (RUNTIME if runtime else BASE) and not item.get("module_address")
                and item.get("mode", "managed") == "managed", "unexpected resource: " + item["address"])
        actions = change["actions"]
        if actions == ["no-op"] and not destroy:
            continue
        require(actions == (["delete"] if destroy else ["create"]),
                "forbidden plan change: " + item["address"] + " " + ",".join(actions))
        if destroy:
            old = change["before"]
            tags = old.get("tags_all")
            if tags is not None:
                require(tags.get("Environment") == "prod" and
                        (tags.get("ManagedBy") == "sphinx-runtime" and tags.get("SphinxRuntime") == run
                         if runtime else tags.get("ManagedBy") == "sphinx-prod-base" and tags.get("SphinxBase") == name),
                        "foreign owner: " + item["address"])
            if old.get("cluster_name"):
                require(old["cluster_name"] == CLUSTER, "foreign cluster")
            if kind == "aws_eks_cluster":
                require(old["name"] == CLUSTER, "not prod")
            if kind == "aws_lb":
                require(old["name"] == CLUSTER + "-alb", "not prod ALB")
            if kind == "aws_db_instance":
                require(TEST.fullmatch(name) and old["identifier"] == name, "live database")
            if kind.startswith("aws_iam_"):
                key = "role" if "policy" in kind else "name"
                require(old[key].startswith("SphinxProdTrial" + name[-10:]), "foreign IAM object")
            if kind.startswith("aws_s3_"):
                require(old["bucket"] == f"{name}-attempts-{account}-apne2", "foreign storage")
            require(kind != "aws_ecr_repository", "cannot remove service images")
        changes.append(item["address"])
    return changes


def fresh_environment(session, folder):
    # Terraform v1.13's embedded SDK predates aws login. Keep the CLI's
    # refresh mechanism active during long EKS operations. The subprocess
    # writes only the short-lived AWS credential_process response to a pipe.
    require(not any(k.startswith(("TF_CLI_ARGS", "TF_VAR_", "TF_WORKSPACE", "TF_DATA_DIR",
                                  "AWS_ENDPOINT_URL")) for k in os.environ), "unexpected cloud overrides")
    profile = session.profile_name
    require(profile and re.fullmatch(r"[a-zA-Z0-9_.-]{1,80}", profile), "use a named AWS CLI profile")
    require(session.get_credentials().get_frozen_credentials().token, "temporary credentials required")
    cli = shutil.which("aws")
    require(cli, "AWS CLI v2 is required")
    config = folder / "aws-config"
    helper = folder / "aws-credential-process.py"
    source_config = os.environ.get("AWS_CONFIG_FILE")
    helper.write_text(
        "import os,subprocess,sys\n"
        "env={k:v for k,v in os.environ.items() if k not in ('AWS_CONFIG_FILE','AWS_PROFILE')}\n"
        + (f"env['AWS_CONFIG_FILE']={source_config!r}\n" if source_config else "")
        + f"sys.exit(subprocess.call([{cli!r},'configure','export-credentials','--format','process',"
        f"'--profile',{profile!r}],env=env))\n", encoding="utf-8")
    import shlex
    argv = [sys.executable, str(helper)]
    proc = subprocess.list2cmdline(argv) if os.name == "nt" else shlex.join(argv)
    config.write_text('[profile sphinx-process]\nregion = ' + REGION +
                      f'\ncredential_process = {proc}\n',
                      encoding="utf-8")
    env = {k: v for k, v in os.environ.items() if not k.startswith("AWS_")}
    env.update(AWS_REGION=REGION, AWS_DEFAULT_REGION=REGION, AWS_CONFIG_FILE=str(config),
               AWS_PROFILE="sphinx-process", AWS_SDK_LOAD_CONFIG="1", AWS_PAGER="",
               AWS_EC2_METADATA_DISABLED="true", TF_IN_AUTOMATION="1", CHECKPOINT_DISABLE="1")
    return env


def wait_for(probe, message, timeout=600, interval=10):
    end = time.monotonic() + timeout
    while True:
        result = probe()
        if result:
            return result
        require(time.monotonic() < end, message)
        time.sleep(interval)


class State:
    def __init__(self, session, account, name):
        require(ACCOUNT.fullmatch(account) and (name == LIVE or TEST.fullmatch(name)), "invalid target")
        require(session.client("sts").get_caller_identity()["Account"] == account, "wrong AWS account")
        self.session, self.account, self.name = session, account, name
        self.trial = name != LIVE
        self.s3 = session.client("s3")
        self.bucket = f"{name}-state-{account}-apne2"

    def has_bucket(self):
        return any(b["Name"] == self.bucket for page in self.s3.get_paginator("list_buckets").paginate()
                   for b in page["Buckets"])

    def prepare(self):
        if not self.has_bucket():
            print("Creating private state bucket", flush=True)
            self.s3.create_bucket(Bucket=self.bucket, CreateBucketConfiguration={"LocationConstraint": REGION})
            self.s3.put_bucket_tagging(Bucket=self.bucket, Tagging={"TagSet": [
                {"Key": "SphinxBase", "Value": self.name}, {"Key": "Environment", "Value": "prod"}]})
            self.s3.put_public_access_block(Bucket=self.bucket, PublicAccessBlockConfiguration={
                "BlockPublicAcls": True, "IgnorePublicAcls": True, "BlockPublicPolicy": True, "RestrictPublicBuckets": True})
            self.s3.put_bucket_versioning(Bucket=self.bucket, VersioningConfiguration={"Status": "Enabled"})
        self.check()

    def check(self):
        options = dict(Bucket=self.bucket, ExpectedBucketOwner=self.account)
        require(self.s3.get_bucket_location(**options)["LocationConstraint"] == REGION, "wrong state region")
        require(self.s3.get_bucket_versioning(**options).get("Status") == "Enabled", "versioning required")
        tags = {i["Key"]: i["Value"] for i in self.s3.get_bucket_tagging(**options)["TagSet"]}
        require(tags.get("Environment") == "prod" and tags.get("SphinxBase") == self.name, "foreign state bucket")
        require(all(self.s3.get_public_access_block(**options)["PublicAccessBlockConfiguration"].values()),
                "public state forbidden")

    @contextlib.contextmanager
    def lease(self):
        key = "operations/locked"
        tag = self.s3.put_object(Bucket=self.bucket, Key=key, Body=os.urandom(32), IfNoneMatch="*")["ETag"]
        try:
            yield
        finally:
            self.s3.delete_object(Bucket=self.bucket, Key=key, IfMatch=tag)

    def read(self, key):
        try:
            return json.loads(self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read())
        except self.s3.exceptions.NoSuchKey:
            return None

    def put(self, key, value):
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=json.dumps(value).encode())

    def outputs(self, area):
        state = self.read(KEYS[area]) or {}
        return {k: v["value"] for k, v in state.get("outputs", {}).items()}

    def items(self, area):
        state = self.read(KEYS[area]) or {}
        return [(r["type"], i["attributes"]) for r in state.get("resources", [])
                for i in r["instances"] if r["mode"] == "managed"]

    def apply(self, area, config, destroy=False, preview=False):
        require(area in KEYS and (not destroy or area == "runtime" or self.trial), "protected base")
        run = config.get("runtime_id")
        with tempfile.TemporaryDirectory(prefix="sphinx-prod-") as tmp:
            path = Path(tmp)
            for src in (ROOT / area).glob("*.tf"):
                shutil.copyfile(src, path / src.name)
            shutil.copyfile(ROOT / area / ".terraform.lock.hcl", path / ".terraform.lock.hcl")

            environment = fresh_environment(self.session, path)

            def tf(*args, timeout=3600):
                data = subprocess.run(["terraform", *args], cwd=tmp, env=environment,
                                      text=True, encoding="utf-8", errors="replace",
                                      capture_output=True, timeout=timeout)
                if data.returncode:
                    # Never emit plan output, raw inputs or state.
                    lines = [line for line in data.stderr.splitlines() if
                             re.match(r"^(Error:|  with |  on |[A-Za-z]+Exception:|[A-Za-z]+Error:)", line)]
                    raise Hold("Terraform " + args[0] + " failed. " + " ".join(lines)[:1500])
                return data.stdout

            tf("init", "-no-color", "-lockfile=readonly", "-input=false",
               "-backend-config=bucket=" + self.bucket, "-backend-config=key=" + KEYS[area],
               "-backend-config=allowed_account_ids=[\"" + self.account + "\"]")
            (path / "in.json").write_text(json.dumps(config), encoding="utf-8")
            tf("plan", "-no-color", "-input=false", "-lock-timeout=60s", "-var-file=in.json",
               "-out=plan", *(["-destroy"] if destroy else []))
            report = json.loads(tf("show", "-json", "plan"))
            changes = validate_plan(report, area, self.account, self.name, run, destroy)
            print(area, "delete" if destroy else "create", len(changes), "resources", flush=True)
            if changes and not preview:
                tf("apply", "-no-color", "-input=false", "-lock-timeout=1m", "plan", timeout=6000)
            return changes
