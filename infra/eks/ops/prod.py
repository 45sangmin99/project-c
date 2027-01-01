"""Cold start, stop and isolated production rehearsal for Sphinx Seoul."""

import argparse
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import sys
import subprocess

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from control import Hold, REGION, require
from prod_cleanup import inventory, remove_runtime, remove_state_bucket, remove_trial
from prod_config import chart_values, inputs, latest_main, release_images, SHA
from prod_remote import remote
from prod_state import CLUSTER, LIVE, State, wait_for

CONFIG = "operations/runtime.json"
STATUS = "operations/status.json"
DELIVERY = "/sphinx/prod/delivery"


def remember(state, phase, run=None, revision=None):
    state.put(STATUS, dict(phase=phase, runtime=run, revision=revision))
    print(phase, run or "", revision or "", flush=True)


def database(state):
    base = state.outputs("production")["base"]
    db = state.session.client("rds").describe_db_instances(DBInstanceIdentifier=state.name)["DBInstances"][0]
    tags = {t["Key"]: t["Value"] for t in db.get("TagList", [])}
    require(db["DBInstanceIdentifier"] == base["rds"] == state.name and
            db["DBSubnetGroup"]["VpcId"] == base["network"]["vpc_id"] and
            tags.get("SphinxBase") == state.name and not db["PubliclyAccessible"] and
            db["StorageEncrypted"] and (state.trial or
            (db["DeletionProtection"] and db["MultiAZ"] and db["BackupRetentionPeriod"] >= 14)),
            "unrecognized database or missing protection")
    return db


def power_db(state, on):
    require(not state.trial, "trial databases are disposed of with the trial")
    rds = state.session.client("rds")
    desired = "available" if on else "stopped"
    current = database(state)["DBInstanceStatus"]
    if current not in ("available", "stopped"):
        wait_for(lambda: database(state)["DBInstanceStatus"] in ("available", "stopped"),
                 "database did not settle", 1800, 20)
        current = database(state)["DBInstanceStatus"]
    if current != desired:
        action = rds.start_db_instance if on else rds.stop_db_instance
        action(DBInstanceIdentifier=state.name)
        wait_for(lambda: database(state)["DBInstanceStatus"] == desired,
                 "database operation not complete, check AWS", 2400, 20)
    db = database(state)
    print("RDS:", desired, "automatic restart:", db.get("AutomaticRestartTime", "n/a"), flush=True)


def delivery(state):
    require(not state.trial, "private trials must not read or change live delivery")
    ssm = state.session.client("ssm")
    try:
        current = json.loads(ssm.get_parameter(Name=DELIVERY)["Parameter"]["Value"])
    except ssm.exceptions.ParameterNotFound:
        return None
    outputs = state.outputs("runtime")
    require(current == descriptor(outputs), "delivery belongs to another runtime")
    return current


def descriptor(outputs):
    release = outputs["release"]
    require(re.fullmatch("sphinx-prod-live-[0-9a-f]{10}", release["runtimeId"])
            and release["cluster"] == CLUSTER and release["environment"] == "prod",
            "invalid production descriptor")
    return {"runtime": release["runtimeId"], "origin": release["origin"], "instance": outputs["operator_instance"]}


def quota(state):
    # Never borrow an elastic IP from another environment.
    used = len(state.session.client("ec2").describe_addresses()["Addresses"])
    limit = state.session.client("service-quotas").get_service_quota(
        ServiceCode="ec2", QuotaCode="L-0263D0A3")["Quota"]["Value"]
    needed = 1 if state.trial else 2
    require(used + needed <= limit, f"Seoul EIPs in use {used}/{int(limit)}, need {needed} free for NAT")


def check_secret_metadata(state):
    """Fail before starting compute, without reading credential contents."""
    require(not state.trial, "private trials cannot use live secrets")
    sm = state.session.client("secretsmanager")
    for suffix in ("api-env", "web-env", "worker-env", "relay-env", "ops", "collector"):
        name = "/sphinx/prod/eks/" + suffix
        try:
            info = sm.describe_secret(SecretId=name)
        except sm.exceptions.ResourceNotFoundException:
            raise Hold("missing production secret " + name) from None
        require(info["Name"] == name and not info.get("DeletedDate") and
                any("AWSCURRENT" in stages for stages in info.get("VersionIdsToStages", {}).values()),
                "production secret not ready " + name)


def vacant(state):
    require(not state.items("runtime") and CLUSTER not in state.session.client("eks").list_clusters()["clusters"],
            "sphinx-prod is already in use")
    require(not any(lb["LoadBalancerName"] == CLUSTER + "-alb" for lb in
                    state.session.client("elbv2").describe_load_balancers()["LoadBalancers"]), "existing prod ALB")
    require(not any(g["ReplicationGroupId"] == CLUSTER + "-routes" for g in
                    state.session.client("elasticache").describe_replication_groups()["ReplicationGroups"]),
            "existing prod cache")
    quota(state)


def prepare(state):
    require(not state.items("runtime"), "runtime exists")
    state.apply("production", {"trial_id": state.name[-10:] if state.trial else "", "account_id": state.account})
    base = state.outputs("production")["base"]
    require(base["state"] == state.bucket and base["name"] == state.name, "unexpected production foundation")
    database(state)
    if not state.trial:
        print("Set GitHub variable PROJECT_C_PROD_ROLE_ARN to", base["delivery_role"])
        print("Database TLS host:", base["db_host"])
        power_db(state, False)
    remember(state, "prepared")


def active(state, config):
    cluster, alb = inventory(state, config)
    require(cluster and cluster["status"] == "ACTIVE" and cluster["deletionProtection"] and
            alb and alb["State"]["Code"] == "active" and
            alb["Scheme"] == ("internal" if state.trial else "internet-facing"),
            "runtime is not healthy")


def check_db_tunnel():
    require(shutil.which("session-manager-plugin"), "install the AWS Session Manager plugin before setup-db")
    try:
        with socket.socket() as local:
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                local.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            local.bind(("127.0.0.1", 15432))
    except OSError as err:
        raise Hold("local port 15432 is unavailable for the database tunnel") from err


def db_session(state, base, outputs):
    # The first DBA session uses the operator's own AWS identity. No DB
    # administrator credential is ever granted to EC2, Kubernetes or CI.
    require(not state.trial and delivery(state) is None and base["name"] == LIVE
            and base["db_host"].startswith("sphinx-prod.")
            and base["db_host"].endswith(".ap-northeast-2.rds.amazonaws.com"),
            "database setup unavailable")
    instance = outputs["operator_instance"]
    wait_for(lambda: any(i["PingStatus"] == "Online" for i in state.session.client("ssm")
                         .describe_instance_information(Filters=[{"Key": "InstanceIds", "Values": [instance]}])
                         ["InstanceInformationList"]), "SSM unavailable", 420)
    print("Database TLS host:", base["db_host"], flush=True)
    print("Local PostgreSQL forwarding on 127.0.0.1:15432. End this session when done.", flush=True)
    params = {"host": [base["db_host"]], "portNumber": ["5432"], "localPortNumber": ["15432"]}
    result = subprocess.run(["aws", "ssm", "start-session", "--profile", state.session.profile_name,
                             "--region", REGION, "--target", instance,
                             "--document-name", "AWS-StartPortForwardingSessionToRemoteHost",
                             "--parameters", json.dumps(params)], check=False)
    require(result.returncode == 0, "database session ended, check status before continuing")


def start(state, settings, revision=None, setup_db=False):
    require("base" in state.outputs("production"), "prepare the production base first")
    base = state.outputs("production")["base"]
    config = state.read(CONFIG)
    progress = state.read(STATUS) or {}
    if not state.trial:
        if delivery(state):
            require(not setup_db, "refusing setup on running production")
            active(state, config)
            remote(state, "check")
            print("Production is already running.")
            return
        require(setup_db or (settings.get("compatibilityVerified") is True and settings.get("raonOptOutConfirmed") is True),
                "provider compatibility and data-use settings must be approved")
        if setup_db:
            check_db_tunnel()
        else:
            check_secret_metadata(state)
        revision = latest_main()
    if setup_db:
        require(not state.trial and progress.get("phase") in ("prepared", "starting", "off", "database"),
                "setup is only available before a public launch")
    images = {} if setup_db else release_images(state, revision, settings.get("attempt_images", {}))
    require(setup_db or re.fullmatch(r"ami-[0-9a-f]{17}", settings.get("attempt_ami", "")), "pin the attempt AMI")
    if config and progress.get("phase") != "off":
        require(progress.get("phase") in ("starting", "database", "bootstrapping", "deploying", "checking"),
                "finish shutdown before starting")
        run = config["runtime_id"]
        require(run == progress.get("runtime") and config["network"] == base["network"] and
                config["account_id"] == state.account and config["private_trial"] == state.trial
                and (state.trial or (config["ingress"] == settings["ingress"] and
                     config.get("dns_zone_id") == settings.get("dns_zone_id") and
                     config.get("monitor") == settings.get("monitor"))), "start settings changed")
    else:
        vacant(state)
        run = state.name if state.trial else "sphinx-prod-live-" + secrets.token_hex(5)
        config = inputs(state, base, run, settings)
        remember(state, "starting", run, revision)
        state.put(CONFIG, config)
    if not state.trial:
        power_db(state, True)
    state.apply("runtime", config)
    active(state, config)
    if not config.get("system_policy_ready"):
        remote(state, "system")
        config["system_policy_ready"] = True
        state.put(CONFIG, config)
        state.apply("runtime", config)
    outputs = state.outputs("runtime")
    if setup_db:
        remember(state, "database", run, revision)
        db_session(state, base, outputs)
        return
    values = chart_values(state, base, outputs, images, settings)
    remember(state, "bootstrapping", run, revision)
    remote(state, "probe", values, revision)
    remember(state, "deploying", run, revision)
    remote(state, "deploy", values, revision)
    remember(state, "checking", run, revision)
    remote(state, "check", revision=revision)
    if not state.trial:
        require(revision == latest_main(), "a newer main revision exists, retry start")
        if config.get("dns_zone_id") and not config.get("publish_dns"):
            config["publish_dns"] = True
            state.put(CONFIG, config)
            state.apply("runtime", config)
        if not config.get("dns_zone_id"):
            print("Use your DNS provider to point", outputs["release"]["origin"], "to", outputs["release"]["alb"])
        state.session.client("ssm").put_parameter(Name=DELIVERY, Value=json.dumps(descriptor(outputs)),
                                                   Type="String", Overwrite=False)
    remember(state, "ready", run, revision)


def stop(state, keep_db=False):
    cfg = state.read(CONFIG)
    current = state.read(STATUS) or {}
    record = None if state.trial else delivery(state)
    if cfg:
        run = cfg["runtime_id"]
        require(current.get("runtime") in (run, None) and cfg["network"] == state.outputs("production")["base"]["network"],
                "wrong runtime for shutdown")
        if state.items("runtime"):
            # Before mutation, a failed admission or integrity check must
            # leave the running service usable. Afterwards, retry shutdown.
            if current.get("phase") != "removing" and "release" in state.outputs("runtime"):
                inventory(state, cfg)
                try:
                    prelaunch = not record and current.get("phase") in (
                        "starting", "database", "bootstrapping", "deploying", "draining-prelaunch")
                    remote(state, "drain", prelaunch=prelaunch)
                except Exception:
                    if current.get("phase") == "ready":
                        remote(state, "reopen")
                    raise
                if record:
                    state.session.client("ssm").delete_parameter(Name=DELIVERY)
                remember(state, "draining-prelaunch" if prelaunch else "draining", run)
                remote(state, "unbind", prelaunch=prelaunch)
            else:
                require(not record and current.get("phase") in ("starting", "removing"),
                        "cannot prove a safe partial shutdown")
            remember(state, "removing", run)
        remove_runtime(state, cfg)
    require(not record or not delivery(state), "release path is still open")
    require(not state.items("runtime"), "production runtime is not empty")
    if not state.trial and not keep_db:
        power_db(state, False)
    remember(state, "off")
    state.s3.delete_object(Bucket=state.bucket, Key=CONFIG)


def describe(state):
    if not state.has_bucket():
        print("No managed base for", state.name)
        return
    state.check()
    print("Last operator step:", (state.read(STATUS) or {}).get("phase", "unknown"))
    print("Managed objects:", len(state.items("production")), "base,", len(state.items("runtime")), "runtime")
    if state.outputs("production").get("base"):
        db = database(state)
        print("DB:", db["DBInstanceStatus"], "automatic restart:", db.get("AutomaticRestartTime", "n/a"))
    config = state.read(CONFIG)
    if config:
        cluster, lb = inventory(state, config)
        print("EKS:", cluster and cluster["status"], "ALB:", lb and lb["State"]["Code"])
        if lb:
            print("ALB hostname:", lb["DNSName"])
    if not state.trial:
        print("Main delivery:", "enabled" if delivery(state) else "off")


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["status", "prepare", "setup-db", "start", "stop", "check", "rehearse", "cleanup"])
    parser.add_argument("--profile", default="project-c")
    parser.add_argument("--account", default=os.environ.get("AWS_ACCOUNT_ID"))
    parser.add_argument("--settings", type=Path, help="non-secret production configuration JSON")
    parser.add_argument("--keep-db-running", action="store_true", help="stop only the production compute tier")
    parser.add_argument("--trial-id", help="inspect or clean up the exact ten-digit rehearsal ID")
    parser.add_argument("--revision", help="full SHA of a verified dev build, only used for rehearsal")
    args = parser.parse_args()
    require(args.account and re.fullmatch("[0-9]{12}", args.account), "supply --account or AWS_ACCOUNT_ID")
    require(not args.keep_db_running or args.action == "stop", "--keep-db-running is only for stop")
    require(not args.trial_id or args.action in ("status", "cleanup"), "unknown rehearsal operation")
    require(args.action != "cleanup" or args.trial_id, "specify the exact trial ID")
    require(not args.revision or args.action == "rehearse", "a live release always uses main")
    session = boto3.Session(profile_name=args.profile, region_name=REGION)
    name = LIVE
    if args.action == "rehearse":
        require(args.revision and SHA.fullmatch(args.revision), "provide the rehearsal commit")
        name += "-trial-" + secrets.token_hex(5)
    elif args.trial_id:
        name += "-trial-" + args.trial_id
    state = State(session, args.account, name)
    if args.action == "status":
        describe(state)
        return
    if args.action == "rehearse":
        print("Private rehearsal. Recovery ID:", name[-10:], flush=True)
        release_images(state, args.revision, {})
        vacant(state)
        ami = session.client("ssm").get_parameter(
            Name="/aws/service/eks/optimized-ami/1.36/amazon-linux-2023/x86_64/standard/recommended/image_id"
        )["Parameter"]["Value"]
        state.prepare()
        try:
            with state.lease():
                prepare(state)
                start(state, {"attempt_ami": ami}, args.revision)
                remote(state, "storage")
                remote(state, "failure", revision=args.revision)
        finally:
            cleanup(state)
        return
    if args.action == "cleanup":
        cleanup(state)
        return
    if args.action == "prepare":
        if not state.has_bucket():
            vacant(state)
        state.prepare()
    state.check()
    with state.lease():
        if args.action == "prepare":
            prepare(state)
        elif args.action in ("start", "setup-db"):
            require(args.settings, "pass --settings with reviewed production settings")
            start(state, json.loads(args.settings.read_text(encoding="utf-8-sig")), setup_db=args.action == "setup-db")
        elif args.action == "stop":
            stop(state, args.keep_db_running)
        elif args.action == "check":
            require(delivery(state), "production is not running")
            active(state, state.read(CONFIG))
            remote(state, "check", revision=latest_main())


def cleanup(state):
    require(state.trial, "cannot delete a permanent foundation")
    state.check()
    with state.lease():
        if state.read(CONFIG) or state.items("runtime"):
            stop(state)
        remove_trial(state)
    remove_state_bucket(state)


if __name__ == "__main__":
    try:
        run()
    except ClientError as error:
        print("AWS:", error.operation_name, error.response["Error"]["Code"], file=sys.stderr)
        sys.exit(1)
    except (Hold, BotoCoreError, KeyError, ValueError, OSError) as error:
        print("Stopped:", str(error) if isinstance(error, Hold) else type(error).__name__, file=sys.stderr)
        sys.exit(1)
