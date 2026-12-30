"""Dev-only Terraform orchestration. Never initialize the foundation backend."""

import json
import os
import tempfile
from pathlib import Path

import release
from control import (
    CLUSTER,
    ROOT,
    RUNTIME,
    aws,
    cluster,
    command,
    connect,
    kube,
    require,
    resource,
)
from safety import current_work, reopen, saved, stop_admission

TF_TYPES = {
    "aws_eip",
    "aws_nat_gateway",
    "aws_route",
    "aws_security_group",
    "aws_vpc_security_group_ingress_rule",
    "aws_vpc_security_group_egress_rule",
    "aws_elasticache_subnet_group",
    "aws_elasticache_replication_group",
    "aws_eks_cluster",
    "aws_eks_access_entry",
    "aws_eks_access_policy_association",
    "aws_eks_pod_identity_association",
    "aws_eks_addon",
    "aws_launch_template",
    "aws_eks_node_group",
    "aws_lb",
    "aws_lb_listener",
    "aws_lb_listener_rule",
    "aws_lb_target_group",
}


def tf(*args):
    return command("terraform", *args, cwd=ROOT / "runtime", timeout=3600)


def init():
    require(
        os.environ.get("TF_WORKSPACE", "default") == "default"
        and not any(name.startswith(("TF_CLI_ARGS", "TF_VAR_")) for name in os.environ),
        "unexpected terraform overrides",
    )
    state = os.environ["RUNTIME_STATE_BUCKET"]
    require(
        aws("s3api", "get-bucket-versioning", "--bucket", state).get("Status")
        == "Enabled",
        "versioned dev state required",
    )
    tf(
        "init",
        "-reconfigure",
        "-input=false",
        "-lockfile=readonly",
        "-backend-config=bucket=" + state,
    )
    require(tf("workspace", "show") == "default", "unexpected Terraform workspace")
    result = json.loads(tf("output", "-json"))
    return {name: output["value"] for name, output in result.items()}


def empty_state():
    values = json.loads(tf("show", "-json")).get("values", {})
    root = values.get("root_module", {})
    return not root.get("resources") and not root.get("child_modules")


def validate_plan(plan, destroy, runtime):
    require(
        RUNTIME.fullmatch(runtime)
        and not plan.get("errored")
        and plan.get("complete") is True,
        "incomplete dev plan",
    )
    env = plan["variables"]
    require(
        env["environment"]["value"] == "dev" and env["runtime_id"]["value"] == runtime,
        "wrong Terraform environment",
    )
    modifications = []
    for item in plan.get("resource_changes", []):
        actions = item["change"]["actions"]
        require(
            item["type"] in TF_TYPES and not item.get("module_address"),
            "unexpected resource in plan",
        )
        if actions == ["no-op"]:
            require(not destroy, "unresolved state during destroy")
            continue
        require(
            actions == (["delete"] if destroy else ["create"]),
            "no replacement or in-place edits allowed",
        )
        if destroy:
            before = item["change"]["before"]
            tags = before.get("tags_all")
            if tags is not None:
                require(
                    tags.get("Environment") == "dev"
                    and tags.get("SphinxRuntime") == runtime
                    and tags.get("ManagedBy") == "sphinx-runtime",
                    "foreign resource in plan",
                )
            require(
                not before.get("cluster_name") or before["cluster_name"] == CLUSTER,
                "foreign cluster",
            )
        modifications.append(item["address"])
    require(modifications, "no Terraform changes")
    return modifications


def plan(folder, runtime, config, dns, destroy=False):
    values = {
        **config,
        "runtime_id": runtime,
        "environment": "dev",
        "account_id": os.environ["AWS_ACCOUNT_ID"],
        "system_policy_ready": dns,
    }
    path = Path(folder)
    (path / "inputs.json").write_text(json.dumps(values), encoding="utf-8")
    binary = str(path / "runtime.tfplan")
    tf(
        "plan",
        "-input=false",
        "-lock-timeout=1m",
        "-var-file=" + str(path / "inputs.json"),
        "-out=" + binary,
        *(["-destroy"] if destroy else []),
    )
    report = json.loads(tf("show", "-json", binary))
    changes = validate_plan(report, destroy, runtime)
    print(
        json.dumps({"runtime": runtime, "delete": destroy, "plan": changes}), flush=True
    )
    return binary


def apply_plan(binary):
    tf("apply", "-input=false", "-lock-timeout=1m", binary)


def foundation(config):
    net = config["network"]
    vpc = net["vpc_id"]
    zones = net["zones"]
    expected = {
        z[tier]: az for az, z in zones.items() for tier in ("data", "public", "worker")
    }
    subnets = aws("ec2", "describe-subnets", "--subnet-ids", *expected)["Subnets"]
    require(
        len(subnets) == 6
        and all(
            not s["MapPublicIpOnLaunch"]
            and s["VpcId"] == vpc
            and expected[s["SubnetId"]] == s["AvailabilityZone"]
            for s in subnets
        ),
        "wrong foundation subnets",
    )
    endpoint = aws(
        "ec2", "describe-vpc-endpoints", "--vpc-endpoint-ids", net["s3_endpoint"]
    )["VpcEndpoints"][0]
    require(
        endpoint["State"] == "available"
        and endpoint["VpcId"] == vpc
        and endpoint["ServiceName"] == "com.amazonaws.ap-northeast-2.s3"
        and endpoint["VpcEndpointType"] == "Gateway",
        "S3 endpoint unavailable",
    )
    routes = [zone["worker_routes"] for zone in zones.values()]
    require(set(routes).issubset(endpoint["RouteTableIds"]), "missing worker S3 route")
    actual = aws(
        "ec2", "describe-route-tables", "--filters", "Name=vpc-id,Values=" + vpc
    )["RouteTables"]
    by_subnet = {
        a.get("SubnetId"): r
        for r in actual
        for a in r["Associations"]
        if a.get("SubnetId")
    }
    for z in zones.values():
        require(
            by_subnet[z["worker"]]["RouteTableId"] == z["worker_routes"]
            and any(
                route.get("DestinationCidrBlock") == "0.0.0.0/0"
                and route.get("GatewayId", "").startswith("igw-")
                and route["State"] == "active"
                for route in by_subnet[z["public"]]["Routes"]
            ),
            "invalid worker or public network",
        )
    db = aws(
        "rds", "describe-db-instances", "--db-instance-identifier", os.environ["RDS_ID"]
    )["DBInstances"][0]
    require(
        db["DBSubnetGroup"]["VpcId"] == vpc
        and db["Endpoint"]["Address"] == os.environ["PGHOST"]
        and db["DeletionProtection"]
        and not db["PubliclyAccessible"]
        and db["DBInstanceStatus"] == "available"
        and net["db_security_group"]
        in {g["VpcSecurityGroupId"] for g in db["VpcSecurityGroups"]},
        "RDS verification failed",
    )
    bucket = release.settings()["bucket"]
    require(
        aws("s3api", "get-bucket-versioning", "--bucket", bucket).get("Status")
        == "Enabled",
        "protected workspace bucket required",
    )
    repos = json.loads(os.environ["EKS_REPOSITORIES"])
    require(
        repos
        and len(
            aws("ecr", "describe-repositories", "--repository-names", *repos)[
                "repositories"
            ]
        )
        == len(repos),
        "ECR verification failed",
    )
    return db["DbiResourceId"], bucket, sorted(repos), sorted(expected)


def check_shared(data, state):
    require(
        data and state.get("release") and state.get("inventory"),
        "cluster and dev state must both exist",
    )
    current = state["release"]
    require(
        data["name"] == current["cluster"] == CLUSTER
        and data["tags"]["SphinxRuntime"] == current["runtimeId"]
        and current["environment"] == "dev"
        and data["endpoint"] == current["endpoint"]
        and state["inventory"]["cluster"] == CLUSTER,
        "unexpected ownership or endpoint",
    )
    connect(data)
    return current


def start(run):
    data = cluster()
    state = init()
    if data:
        return check_shared(data, state)
    require(
        not state and empty_state(),
        "partial Terraform state; inspect before provisioning",
    )
    config = json.loads(os.environ["EKS_RUNTIME_INPUTS"])
    values = release.settings()
    foundation(config)
    release.validate_images(list(values["images"].values()) + release.images(values))
    runtime = "sphinx-dev-" + run
    # Only the first approved creation touches the runtime. No per-user clusters.
    with tempfile.TemporaryDirectory() as folder:
        apply_plan(plan(folder, runtime, config, False))
        current = check_shared(cluster(), init())
        release.configure_system()
        apply_plan(plan(folder, runtime, config, True))
    release.bootstrap(current)
    return current


def assert_unused():
    require(
        not resource("namespaces", labels="sphinx.run/check")["items"],
        "test namespace still active",
    )
    for kind in ("pods", "jobs", "secrets"):
        require(
            not resource(kind, namespace=release.ATTEMPTS)["items"],
            "attempt resource remains: " + kind,
        )
    require(not resource("persistentvolumes")["items"], "unknown persistent volume")
    allowed = {
        "dev",
        "kube-node-lease",
        "kube-public",
        "kube-system",
        "default",
        release.ATTEMPTS,
    }
    require(
        {i["metadata"]["name"] for i in resource("namespaces")["items"]} <= allowed,
        "unknown namespace",
    )
    for name in ("dev", "default"):
        for item in resource("pods", namespace=name)["items"]:
            labels = item["metadata"].get("labels", {})
            require(
                name == "dev"
                and labels.get("sphinx.run/type") == "service"
                and labels.get("app.kubernetes.io/name") in release.ORDER,
                "untracked workload",
            )
    require(
        not resource("nodeclaims.karpenter.sh")["items"],
        "wait for empty attempt nodes to leave",
    )


def remaining(runtime, inv):
    ids = set(inv["groups"] + inv["nat"] + inv["addresses"] + [inv["template"]])
    require(RUNTIME.fullmatch(runtime), "invalid inventory")
    found = []
    if cluster():
        found.append(CLUSTER)
    for method, collection, key, field in [
        ("describe-addresses", "Addresses", "allocation-id", "AllocationId"),
        ("describe-security-groups", "SecurityGroups", "group-id", "GroupId"),
        (
            "describe-launch-templates",
            "LaunchTemplates",
            "launch-template-id",
            "LaunchTemplateId",
        ),
        ("describe-nat-gateways", "NatGateways", "nat-gateway-id", "NatGatewayId"),
    ]:
        values = inv[
            {
                "group-id": "groups",
                "allocation-id": "addresses",
                "nat-gateway-id": "nat",
                "launch-template-id": "template",
            }[key]
        ]
        flag = "--filter" if key == "nat-gateway-id" else "--filters"
        args = (
            "Name="
            + key
            + ",Values="
            + (",".join(values) if isinstance(values, list) else values)
        )
        for item in aws("ec2", method, flag, args)[collection]:
            if item[field] in ids and item.get("State") != "deleted":
                found.append(item[field])
    groups = aws(
        "ec2",
        "describe-security-group-rules",
        "--filters",
        "Name=group-id,Values="
        + json.loads(os.environ["EKS_RUNTIME_INPUTS"])["network"]["db_security_group"],
    )
    if inv["database_rule"] in {
        g["SecurityGroupRuleId"] for g in groups["SecurityGroupRules"]
    }:
        found.append(inv["database_rule"])
    for item in aws(
        "ec2", "describe-route-tables", "--route-table-ids", *inv["routes"]
    )["RouteTables"]:
        if any(r.get("NatGatewayId") in inv["nat"] for r in item["Routes"]):
            found.append(item["RouteTableId"])
    if any(
        lb["LoadBalancerArn"] == inv["alb"]
        for lb in aws("elbv2", "describe-load-balancers")["LoadBalancers"]
    ):
        found.append(inv["alb"])
    if any(
        g["ReplicationGroupId"] == inv["cache"]
        for g in aws("elasticache", "describe-replication-groups")["ReplicationGroups"]
    ):
        found.append(inv["cache"])
    for reservation in aws(
        "ec2",
        "describe-instances",
        "--filters",
        "Name=tag:SphinxRuntime,Values=" + runtime,
    )["Reservations"]:
        found.extend(
            i["InstanceId"]
            for i in reservation["Instances"]
            if i["State"]["Name"] != "terminated"
        )
    return found


def stop():
    data = cluster()
    state = init()
    if not data and not state:
        require(empty_state(), "unresolved state")
        print("shared cluster already absent")
        return
    current = check_shared(data, state)
    runtime = current["runtimeId"]
    config = json.loads(os.environ["EKS_RUNTIME_INPUTS"])
    before = foundation(config)
    inv = state["inventory"]
    stop_admission(runtime)
    mutating = False
    try:
        with tempfile.TemporaryDirectory() as folder:
            assert_unused()
            count = saved(runtime, before[1])
            binary = plan(folder, runtime, config, True, True)
            assert_unused()
            require(len(current_work(runtime)) == count, "attempt list changed")
            # Deliberately keep admission closed if mutation partially fails.
            mutating = True
            for role in ("web", "relay", "api"):
                kube(
                    "delete",
                    "targetgroupbinding",
                    role,
                    "-n",
                    "dev",
                    "--ignore-not-found=true",
                    "--timeout=120s",
                    timeout=150,
                )
            apply_plan(binary)
    finally:
        if not mutating:
            reopen(runtime)
        else:
            leftovers = remaining(runtime, inv)
            print(
                json.dumps(
                    {
                        "runtime": runtime,
                        "remaining": leftovers,
                        "preserved": foundation(config) == before,
                    }
                )
            )
            require(
                not leftovers and empty_state() and foundation(config) == before,
                "remaining resources or unconfirmed foundation",
            )
