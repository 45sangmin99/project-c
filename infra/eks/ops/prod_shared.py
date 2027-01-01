"""Resolve the existing Seoul RDS without taking ownership or retrieving credentials."""

import re

from control import REGION, require

SHARED_ID = "sphinx-judge-dev"
DATA_CIDRS = {"10.88.0.0/20", "10.88.16.0/20"}
WORKERS = {"ap-northeast-2a": "10.92.32.0/20", "ap-northeast-2c": "10.92.48.0/20"}


def instance(state):
    require(not state.trial, "trials cannot access the shared database")
    db = state.session.client("rds").describe_db_instances(DBInstanceIdentifier=SHARED_ID)["DBInstances"][0]
    require(db["DBInstanceIdentifier"] == SHARED_ID and
            db["DBInstanceArn"] == f"arn:aws:rds:{REGION}:{state.account}:db:{SHARED_ID}" and
            db["Engine"] == "postgres" and db["DBName"] == "sphinx" and
            db["StorageEncrypted"] and not db["PubliclyAccessible"] and
            db["DeletionProtection"] and db["BackupRetentionPeriod"] >= 7 and
            db["Endpoint"]["Port"] == 5432 and re.fullmatch(
                r"sphinx-judge-dev\.[a-z0-9]+\.ap-northeast-2\.rds\.amazonaws\.com", db["Endpoint"]["Address"]),
            "unexpected shared RDS instance or missing data protection")
    return db


def shared_database(state, base=None):
    """Only immutable identity and network metadata may enter production state."""
    db = instance(state)
    require(db["DBInstanceStatus"] == "available", "shared database is unavailable, check with its owner")
    group = db["DBSubnetGroup"]
    vpc = group["VpcId"]
    security = db["VpcSecurityGroups"]
    ids = [item["SubnetIdentifier"] for item in group["Subnets"] if item["SubnetStatus"] == "Active"]
    require(len(security) == 1 and security[0]["Status"] == "active" and
            len(ids) == len(group["Subnets"]) == 2, "unexpected RDS security group or subnet membership")
    ec2 = state.session.client("ec2")
    networks = ec2.describe_subnets(SubnetIds=ids)["Subnets"]
    require({s["SubnetId"] for s in networks} == set(ids) and
            {s["AvailabilityZone"] for s in networks} == set(WORKERS) and
            {s["CidrBlock"] for s in networks} == DATA_CIDRS and
            all(s["VpcId"] == vpc and not s["MapPublicIpOnLaunch"] for s in networks),
            "unrecognized shared RDS subnets")
    tables = ec2.describe_route_tables(Filters=[{"Name": "vpc-id", "Values": [vpc]}])["RouteTables"]
    subnets = {}
    for subnet in networks:
        matches = [t for t in tables if any(a.get("SubnetId") == subnet["SubnetId"]
                                           for a in t["Associations"])]
        require(len(matches) == 1 and len(matches[0]["Associations"]) == 1 and
                not any(r.get("DestinationCidrBlock") == "0.0.0.0/0" for r in matches[0]["Routes"]),
                "expected a dedicated private routing table per RDS subnet")
        subnets[subnet["CidrBlock"]] = matches[0]["RouteTableId"]
    result = dict(identifier=SHARED_ID, resource_id=db["DbiResourceId"], host=db["Endpoint"]["Address"],
                  vpc_id=vpc, security_group=security[0]["VpcSecurityGroupId"], subnets=subnets)
    if base is not None:
        require(result == base["shared_db"] and base["rds"] == SHARED_ID and base["db_host"] == result["host"]
                and base["network"]["vpc_id"] != vpc and base["network"]["db_security_group"] == result["security_group"]
                and base["worker_cidrs"] == WORKERS and not base.get("master_arn"),
                "shared RDS identity or reviewed network changed")
    return result


def forwarding_host(state, shared):
    """Use the existing SSM path. Never open an inbound port for database setup."""
    require(not state.trial and shared["identifier"] == SHARED_ID, "wrong setup target")
    ec2 = state.session.client("ec2")
    group = ec2.describe_security_groups(GroupIds=[shared["security_group"]])["SecurityGroups"][0]
    allowed = {pair["GroupId"] for rule in group["IpPermissions"]
               if rule.get("IpProtocol") == "tcp" and rule.get("FromPort") == rule.get("ToPort") == 5432
               for pair in rule.get("UserIdGroupPairs", []) if pair.get("UserId") == state.account}
    require(allowed, "missing SSM host access to PostgreSQL")
    response = ec2.describe_instances(Filters=[
        {"Name": "tag:Name", "Values": ["PlayGround"]},
        {"Name": "instance-state-name", "Values": ["running"]},
        {"Name": "instance.group-id", "Values": sorted(allowed)}])
    instances = [i["InstanceId"] for reservation in response["Reservations"] for i in reservation["Instances"]]
    require(len(instances) == 1, "expected exactly one authorized PlayGround host")
    return instances[0]


def database_paths_clear(state, network, shared):
    """Before a fresh start and after stop, the runtime must own no paths to the DB."""
    require(not state.trial, "a trial does not manage shared routes")
    ec2 = state.session.client("ec2")
    data_tables = set(shared["subnets"].values())
    worker_tables = {z["worker_routes"] for z in network["zones"].values()}
    ids = data_tables | worker_tables
    tables = ec2.describe_route_tables(RouteTableIds=sorted(ids))["RouteTables"]
    require(len(ids) == 4 and {t["RouteTableId"] for t in tables} == ids, "missing database route tables")
    for table in tables:
        data = table["RouteTableId"] in data_tables
        expected = shared["vpc_id"] if data else network["vpc_id"]
        require(table["VpcId"] == expected, "foreign route table")
        targets = WORKERS.values() if data else DATA_CIDRS
        if any(route.get("DestinationCidrBlock") in targets for route in table["Routes"]):
            return False
    filters = [{"Name": "requester-vpc-info.vpc-id", "Values": [network["vpc_id"]]},
               {"Name": "accepter-vpc-info.vpc-id", "Values": [shared["vpc_id"]]}]
    peers = ec2.describe_vpc_peering_connections(Filters=filters)["VpcPeeringConnections"]
    return all(peer["Status"]["Code"] in {"deleted", "failed", "expired", "rejected"} for peer in peers)
