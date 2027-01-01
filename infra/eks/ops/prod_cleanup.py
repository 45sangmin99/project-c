"""Ownership checks and cold shutdown. No foundation deletion in the live path."""
import time
from botocore.exceptions import ClientError

from control import require, Hold
from prod_shared import database_paths_clear
from prod_state import CLUSTER, TEST, KEYS, wait_for


def inventory(state, config):
    """Cross-check exact AWS identities before changing deletion protection."""
    eks, elb = state.session.client("eks"), state.session.client("elbv2")
    resources = state.items("runtime")
    runtime = config["runtime_id"]
    vpc = config["network"]["vpc_id"]
    require(config["account_id"] == state.account and config["environment"] == "prod"
            and config["private_trial"] == state.trial
            and (runtime == state.name if state.trial else runtime.startswith("sphinx-prod-live-")),
            "unrecognized runtime")
    pinned = {(k, r.get("arn")) for k, r in resources}

    def owned(tags):
        return (tags.get("Environment") == "prod" and tags.get("SphinxRuntime") == runtime
                and tags.get("ManagedBy") == "sphinx-runtime")

    cluster = None
    try:
        cluster = eks.describe_cluster(name=CLUSTER)["cluster"]
    except eks.exceptions.ResourceNotFoundException:
        pass
    if cluster:
        require(("aws_eks_cluster", cluster["arn"]) in pinned and owned(cluster["tags"])
                and cluster["resourcesVpcConfig"]["vpcId"] == vpc
                and not cluster["resourcesVpcConfig"]["endpointPublicAccess"], "unexpected EKS cluster")
    lb = None
    try:
        lb = elb.describe_load_balancers(Names=[CLUSTER + "-alb"])["LoadBalancers"][0]
    except elb.exceptions.LoadBalancerNotFoundException:
        pass
    if lb:
        arn = lb["LoadBalancerArn"]
        tags = elb.describe_tags(ResourceArns=[arn])["TagDescriptions"][0]["Tags"]
        require(("aws_lb", arn) in pinned and lb["VpcId"] == vpc
                and owned({t["Key"]: t["Value"] for t in tags}), "foreign ALB")
    return cluster, lb


def protect(state, config, enabled):
    cluster, lb = inventory(state, config)
    eks, elb = state.session.client("eks"), state.session.client("elbv2")
    if cluster and cluster["status"] != "DELETING" and cluster["deletionProtection"] != enabled:
        result = eks.update_cluster_config(name=CLUSTER, deletionProtection=enabled)
        def settled():
            status = eks.describe_update(name=CLUSTER, updateId=result["update"]["id"])["update"]["status"]
            require(status not in ("Failed", "Cancelled"), "cluster protection change failed")
            return status == "Successful"
        wait_for(settled, "EKS protection timeout", 900)
    if lb:
        elb.modify_load_balancer_attributes(LoadBalancerArn=lb["LoadBalancerArn"],
            Attributes=[{"Key": "deletion_protection.enabled", "Value": str(enabled).lower()}])


def retire_worker_templates(state, config):
    """Reconcile templates left by a validation NodeClaim, after EC2 is gone."""
    ec2 = state.session.client("ec2")
    run = config["runtime_id"]
    require(config["account_id"] == state.account and config["environment"] == "prod" and
            (run == state.name if state.trial else run.startswith("sphinx-prod-live-")) and
            state.outputs("production")["base"]["network"]["vpc_id"] == config["network"]["vpc_id"]
            and not state.items("runtime"), "foreign template owner")
    filters = [{"Name": "tag:SphinxRuntime", "Values": [run]}]
    for item in ec2.describe_launch_templates(Filters=filters)["LaunchTemplates"]:
        tags = {tag["Key"]: tag["Value"] for tag in item["Tags"]}
        require(item["LaunchTemplateName"].startswith("karpenter.k8s.aws/") and
                tags.get("SphinxRuntime") == run and tags.get("Environment") == "prod" and
                tags.get("karpenter.sh/nodepool") in ("", "attempts") and
                tags.get("karpenter.k8s.aws/ec2nodeclass") == "attempts" and
                tags.get("eks:eks-cluster-name") == "sphinx-prod" and
                tags.get("kubernetes.io/cluster/sphinx-prod") == "owned", "unknown launch template")
        ec2.delete_launch_template(LaunchTemplateId=item["LaunchTemplateId"])
    require(not ec2.describe_launch_templates(Filters=filters)["LaunchTemplates"],
            "worker template cleanup pending")


def leftovers(state, run, vpc):
    ec2 = state.session.client("ec2")
    filters = [{"Name": "tag:SphinxRuntime", "Values": [run]}]
    vpcs = [{"Name": "vpc-id", "Values": [vpc]}]
    found = []
    for res in ec2.describe_instances(Filters=vpcs)["Reservations"]:
        for vm in res["Instances"]:
            if vm["State"]["Name"] != "terminated":
                found.append("instance")
    if ec2.describe_addresses(Filters=filters)["Addresses"]:
        found.append("elastic IP")
    if ec2.describe_volumes(Filters=filters)["Volumes"]:
        found.append("volume")
    if any(nat["State"] not in ("deleted", "failed") for nat in
           ec2.describe_nat_gateways(Filter=vpcs)["NatGateways"]):
        found.append("NAT")
    if any(lb["VpcId"] == vpc for lb in state.session.client("elbv2").describe_load_balancers()["LoadBalancers"]):
        found.append("ALB")
    if any(c["ReplicationGroupId"] == CLUSTER + "-routes" for c in
           state.session.client("elasticache").describe_replication_groups()["ReplicationGroups"]):
        found.append("Redis")
    if CLUSTER in state.session.client("eks").list_clusters()["clusters"]:
        found.append("EKS")
    return found


def remove_runtime(state, config):
    # Caller holds the distributed operation lease and has already sealed the
    # application. Check the full destroy plan before unlocking anything.
    if state.items("runtime"):
        state.apply("runtime", config, destroy=True, preview=True)
        try:
            protect(state, config, False)
            state.apply("runtime", config, destroy=True)
        except Exception:
            if state.items("runtime"):
                protect(state, config, True)
            raise
    require(not state.items("runtime"), "runtime state not empty")
    if not state.trial:
        wait_for(lambda: database_paths_clear(state, config["network"], config["shared_db"]),
                 "check database routes and VPC peering", 180, 10)
    wait_for(lambda: not leftovers(state, config["runtime_id"], config["network"]["vpc_id"]),
             "inspect remaining tagged resources", 600, 15)
    retire_worker_templates(state, config)
    print("EKS, ALB, NAT, EIPs, compute, launch templates, volumes and Redis absent", flush=True)


def remove_trial(state):
    require(state.trial and TEST.fullmatch(state.name) and not state.items("runtime"),
            "not a disposable test base")
    cert = state.read("operations/cert.json")
    if cert:
        acm = state.session.client("acm")
        try:
            tags = acm.list_tags_for_certificate(CertificateArn=cert["arn"])["Tags"]
            require({"Key": "SphinxBase", "Value": state.name} in tags, "certificate owner mismatch")
            acm.delete_certificate(CertificateArn=cert["arn"])
        except acm.exceptions.ResourceNotFoundException:
            pass
    if state.items("production"):
        state.apply("production", {"trial_id": state.name[-10:], "account_id": state.account}, destroy=True)
    require(not state.items("production"), "trial base remains")
    dbs = state.session.client("rds").describe_db_instances()["DBInstances"]
    require(not any(db["DBInstanceIdentifier"] == state.name for db in dbs), "trial RDS remains")
    vpcs = state.session.client("ec2").describe_vpcs(Filters=[{"Name":"tag:SphinxBase","Values":[state.name]}])["Vpcs"]
    require(not vpcs, "trial VPC remains")
    print("Trial database and private network absent", flush=True)


def remove_state_bucket(state):
    # Only allow purging this run's dedicated state bucket after releasing
    # its lease and verifying that all owned infrastructure is gone.
    require(state.trial and TEST.fullmatch(state.name), "permanent state")
    state.check()
    require(not state.items("runtime") and not state.items("production"), "non-empty state")
    require(not state.s3.list_objects_v2(Bucket=state.bucket, Prefix="operations/locked").get("KeyCount"),
            "operator active")
    versions = []
    for page in state.s3.get_paginator("list_object_versions").paginate(Bucket=state.bucket):
        for item in page.get("Versions", []) + page.get("DeleteMarkers", []):
            key = item["Key"]
            require(key in {*KEYS.values(), *(k + ".tflock" for k in KEYS.values())}
                    or key.startswith(("operations/", "bootstrap/")), "unexpected state bucket data")
            versions.append({"Key": key, "VersionId": item["VersionId"]})
    for idx in range(0, len(versions), 1000):
        result = state.s3.delete_objects(Bucket=state.bucket, ExpectedBucketOwner=state.account,
                                        Delete={"Objects": versions[idx:idx + 1000]})
        require(not result.get("Errors"), "trial object cleanup failed")
    state.s3.delete_bucket(Bucket=state.bucket, ExpectedBucketOwner=state.account)
    require(not state.has_bucket(), "state bucket remains")
    print("Trial state removed", flush=True)
