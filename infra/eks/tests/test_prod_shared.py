"""Guard the boundary between an external RDS and a stoppable runtime."""

from copy import deepcopy
from pathlib import Path
import sys
import unittest
from unittest.mock import MagicMock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ops"))

from control import Hold
import prod
import prod_database
from prod_config import shared_network
from prod_shared import SHARED_ID, WORKERS, database_paths_clear, forwarding_host, shared_database
from prod_state import LIVE, validate_plan

ACCOUNT = "000000000000"
RUN = "sphinx-prod-live-abcde12345"
SHARED = {
    "identifier": SHARED_ID, "resource_id": "db-ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "host": "sphinx-judge-dev.fixture.ap-northeast-2.rds.amazonaws.com",
    "vpc_id": "vpc-db", "security_group": "sg-data",
    "subnets": {"10.88.0.0/20": "rtb-a", "10.88.16.0/20": "rtb-c"},
}
NETWORK = {"vpc_id": "vpc-prod", "db_security_group": "sg-data",
           "zones": {zone: {"worker_routes": "rtb-worker-" + zone[-1]} for zone in WORKERS}}
BASE = {"name": LIVE, "shared_db": SHARED, "db_host": SHARED["host"], "rds": SHARED_ID,
        "network": NETWORK, "worker_cidrs": WORKERS, "master_arn": None}


class SharedDatabase(unittest.TestCase):
    def setUp(self):
        self.state = MagicMock(account=ACCOUNT, trial=False)
        self.state.name = LIVE
        self.client = client = self.state.session.client.return_value
        self.db = {
            "DBInstanceIdentifier": SHARED_ID, "DBInstanceStatus": "available",
            "DBInstanceArn": f"arn:aws:rds:ap-northeast-2:{ACCOUNT}:db:{SHARED_ID}",
            "DBName": "sphinx", "Engine": "postgres", "DbiResourceId": SHARED["resource_id"],
            "BackupRetentionPeriod": 7, "DeletionProtection": True, "StorageEncrypted": True,
            "PubliclyAccessible": False, "Endpoint": {"Address": SHARED["host"], "Port": 5432},
            "MasterUserSecret": {"SecretArn": "must-not-enter-production-state"},
            "DBSubnetGroup": {"VpcId": "vpc-db", "Subnets": [
                {"SubnetIdentifier": zone, "SubnetStatus": "Active"} for zone in WORKERS]},
            "VpcSecurityGroups": [{"VpcSecurityGroupId": "sg-data", "Status": "active"}],
        }
        client.describe_db_instances.return_value = {"DBInstances": [self.db]}
        client.describe_subnets.return_value = {"Subnets": [
            {"SubnetId": zone, "AvailabilityZone": zone, "CidrBlock": cidr, "VpcId": "vpc-db",
             "MapPublicIpOnLaunch": False} for zone, cidr in zip(WORKERS, SHARED["subnets"])]}
        self.tables = [{"RouteTableId": table, "VpcId": "vpc-db", "Associations": [{"SubnetId": zone}],
                        "Routes": [{"DestinationCidrBlock": "10.0.0.0/20"}]}
                       for zone, table in zip(WORKERS, SHARED["subnets"].values())]
        client.describe_route_tables.return_value = {"RouteTables": self.tables}
        client.describe_vpc_peering_connections.return_value = {"VpcPeeringConnections": []}

    def test_identity_and_secrets_are_kept_separate(self):
        self.assertEqual(shared_database(self.state, BASE), SHARED)
        self.assertEqual(set(shared_network(BASE)), {"vpc_id", "security_group", "subnets", "worker_cidrs"})
        self.client.get_secret_value.assert_not_called()
        self.client.start_db_instance.assert_not_called()
        self.client.stop_db_instance.assert_not_called()

    def test_wrong_or_replaced_instance_and_weakened_protection_block_launch(self):
        self.state.outputs.return_value = {"base": BASE}
        for key, value in [("DBName", "sphinx_prod"), ("DbiResourceId", "replaced"),
                           ("PubliclyAccessible", True), ("DeletionProtection", False), ("StorageEncrypted", False),
                           ("BackupRetentionPeriod", 0), ("DBInstanceStatus", "stopped"),
                           ("DBInstanceArn", "foreign"), ("Endpoint", {"Port": 5432, "Address": "other.example"})]:
            with self.subTest(key=key), patch.dict(self.db, {key: value}), self.assertRaises(Hold):
                prod.start(self.state, {})
        self.client.start_db_instance.assert_not_called()
        self.state.apply.assert_not_called()
        self.client.describe_secret.assert_not_called()

    def test_unreviewed_network_and_trial_refused(self):
        self.tables[0]["Routes"].append({"DestinationCidrBlock": "0.0.0.0/0"})
        with self.assertRaises(Hold):
            shared_database(self.state)
        with self.assertRaises(Hold):
            shared_database(MagicMock(trial=True))

    def test_launch_denies_cross_database_grants_or_missing_proof(self):
        with patch.object(prod_database, "operator") as query:
            for result in ("f", "", "t\nf"):
                query.return_value = result
                with self.subTest(result=result), self.assertRaises(Hold):
                    prod_database.verify_access({"trial": False})
            query.return_value = "t"
            prod_database.verify_access({"trial": False})
            self.assertIn("has_database_privilege", query.call_args.args[1])
            query.return_value = "sphinx_prod"
            prod_database.verify_access({"trial": True})
            self.assertNotIn("'sphinx'", query.call_args.args[1])

    def test_setup_never_provisions_compute_or_reads_passwords(self):
        self.client.describe_security_groups.return_value = {"SecurityGroups": [{"IpPermissions": [
            {"IpProtocol": "tcp", "FromPort": 5432, "ToPort": 5432,
             "UserIdGroupPairs": [{"UserId": ACCOUNT, "GroupId": "sg-edge"}]}]}]}
        reservations = [{"Instances": [{"InstanceId": "i-test"}]}]
        self.client.describe_instances.return_value = {"Reservations": reservations}
        self.client.describe_instance_information.return_value = {"InstanceInformationList": [{"PingStatus": "Online"}]}
        with patch.object(prod, "delivery", return_value=None), patch.object(prod, "check_db_tunnel"), \
                patch.object(prod.subprocess, "run", return_value=MagicMock(returncode=0)) as run:
            prod.db_session(self.state)
            command = run.call_args.args[0]
            self.assertIn("i-test", command)
            self.assertIn(SHARED["host"], command[-1])
            self.assertIn("AWS-StartPortForwardingSessionToRemoteHost", command)
        reservations[0]["Instances"].append({"InstanceId": "i-unexpected"})
        with self.assertRaises(Hold):
            forwarding_host(self.state, SHARED)
        with patch.object(prod, "delivery", return_value={"runtime": RUN}), self.assertRaises(Hold):
            prod.db_session(self.state)
        self.state.apply.assert_not_called()
        self.client.get_secret_value.assert_not_called()

    def test_existing_paths_are_detected_without_removal(self):
        self.tables.extend({"RouteTableId": zone["worker_routes"], "VpcId": "vpc-prod", "Routes": []}
                           for zone in NETWORK["zones"].values())
        self.assertTrue(database_paths_clear(self.state, NETWORK, SHARED))
        self.tables[0]["Routes"].append({"DestinationCidrBlock": "10.92.32.0/20"})
        self.assertFalse(database_paths_clear(self.state, NETWORK, SHARED))
        self.tables[0]["Routes"].pop()
        self.client.describe_vpc_peering_connections.return_value["VpcPeeringConnections"].append(
            {"Status": {"Code": "active"}})
        self.assertFalse(database_paths_clear(self.state, NETWORK, SHARED))
        self.client.delete_route.assert_not_called()
        self.client.delete_vpc_peering_connection.assert_not_called()


class SharedPlan(unittest.TestCase):
    def plan(self):
        values = dict(account_id=ACCOUNT, private_trial=False, environment="prod", runtime_id=RUN,
                      shared_db=shared_network(BASE), network=NETWORK)

        def remove(address, **before):
            return {"address": address, "type": address.split(".")[0],
                    "change": {"actions": ["delete"], "before": before, "after": None}}

        items = [remove("aws_vpc_peering_connection.database[0]", id="pcx-1", vpc_id="vpc-prod", peer_vpc_id="vpc-db",
                        tags_all={"Environment": "prod", "ManagedBy": "sphinx-runtime", "SphinxRuntime": RUN}),
                 remove('aws_route.db_to_worker["ap-northeast-2a:10.88.0.0/20"]', route_table_id="rtb-a",
                        destination_cidr_block="10.92.32.0/20", vpc_peering_connection_id="pcx-1")]
        return {"complete": True, "variables": {k: {"value": v} for k, v in values.items()}, "resource_changes": items}

    def test_create_and_delete_owned_routes_only(self):
        plan = self.plan()
        self.assertEqual(len(validate_plan(plan, "runtime", ACCOUNT, LIVE, RUN, True)), 2)
        create = deepcopy(plan)
        for item in create["resource_changes"]:
            attrs = item["change"]["before"]
            attrs.pop("id", None)
            attrs.pop("vpc_peering_connection_id", None)
            item["change"] = {"actions": ["create"], "after": attrs}
        self.assertEqual(len(validate_plan(create, "runtime", ACCOUNT, LIVE, RUN, False)), 2)
        for key, wrong in [("route_table_id", "rtb-dev"), ("destination_cidr_block", "0.0.0.0/0"),
                           ("vpc_peering_connection_id", "pcx-foreign")]:
            with self.subTest(key=key), self.assertRaises(Hold):
                other = deepcopy(plan)
                other["resource_changes"][1]["change"]["before"][key] = wrong
                validate_plan(other, "runtime", ACCOUNT, LIVE, RUN, True)

    def test_live_plan_cannot_create_or_import_any_rds(self):
        for kind in ("aws_db_instance", "aws_db_subnet_group", "aws_security_group"):
            for action in ("create", "no-op"):
                plan = self.plan()
                plan["variables"].update(trial_id={"value": ""}, shared_db={"value": SHARED})
                plan["resource_changes"] = [{"type": kind, "address": kind + ".db", "change": {"actions": [action]}}]
                with self.subTest(kind=kind, action=action), self.assertRaises(Hold):
                    validate_plan(plan, "production", ACCOUNT, LIVE, None, False)
