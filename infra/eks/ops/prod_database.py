"""Disposable database setup and read-only production shutdown checks.

Only a private trial can read its own RDS-managed bootstrap password.
Live credentials are provisioned separately in Secrets Manager.
"""

import base64
import json
import os
from pathlib import Path
import re
import secrets

import release
import safety
from control import ROOT, Hold, aws, command, kube, require, resource

DB = "sphinx_prod"
ROLES = (*release.ORDER, "migrate", "ops", "publish")


def psql(user, password, source, database=DB):
    env = dict(os.environ, PGUSER=user, PGPASSWORD=password, PGDATABASE=database)
    return command("psql", "-XqAt", "--no-password", "-v", "ON_ERROR_STOP=1",
                   stdin="SET statement_timeout='45s'; SET lock_timeout='5s';\n" + source + "\n",
                   environment=env, timeout=65)


def db_url(role, password):
    require(role in ROLES and re.fullmatch("[a-z0-9]{56}", password), "bad trial database role")
    return ("postgresql://sphinx_prod_" + role + ":" + password + "@" + os.environ["PGHOST"] +
            ":5432/sphinx_prod?sslmode=verify-full&sslrootcert=/etc/ssl/rds.pem")


def trial_keys(ctx):
    run = ctx["release"]["runtimeId"]
    require(ctx["trial"] and re.fullmatch(r"sphinx-prod-trial-[a-f0-9]{10}", run)
            and ctx["base"]["rds"] == run and ctx["base"]["db_host"].startswith(run + "."),
            "not the private disposable database")
    # Only synthetic credentials on this encrypted, delete-on-terminate
    # management disk. Supports retries after an interrupted migration.
    keys = Path("/var/lib") / (run + ".json")
    if not keys.exists():
        with keys.open("x", encoding="ascii") as out:
            os.fchmod(out.fileno(), 0o600)
            json.dump({role: secrets.token_hex(28) for role in ROLES}, out)
    passwords = json.loads(keys.read_text(encoding="ascii"))
    require(set(passwords) == set(ROLES) and all(re.fullmatch("[a-f0-9]{56}", p)
            for p in passwords.values()), "invalid rehearsal credentials")
    return passwords


def trial_init(ctx):
    passwords = trial_keys(ctx)
    master = json.loads(aws("secretsmanager", "get-secret-value", "--secret-id",
                            ctx["base"]["master_arn"])["SecretString"])
    require(master["username"] == "sphinx_owner", "wrong database owner")

    def admin(sql):
        return psql("sphinx_owner", master["password"], sql, "postgres")

    has_database = admin("SELECT count(*) FROM pg_database WHERE datname='sphinx_prod';")
    if has_database == "0":
        statements = ["BEGIN;"]
        for role in ROLES:
            name = DB + "_" + role
            statements.append(f"SELECT 'CREATE ROLE {name} LOGIN NOINHERIT' WHERE NOT EXISTS "
                              f"(SELECT FROM pg_roles WHERE rolname='{name}')\n\\gexec")
            # psql's password command sends a verifier to PostgreSQL. Neither
            # credentials nor SQL with passwords appear in argv or SSM logs.
            statements.append(f"\\password {name}\n{passwords[role]}\n{passwords[role]}")
        statements += ["GRANT sphinx_prod_migrate TO CURRENT_USER;", "COMMIT;",
                       "CREATE DATABASE sphinx_prod OWNER sphinx_prod_migrate;"]
        admin("\n".join(statements))
    require(admin("SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='sphinx_prod';")
            == "sphinx_prod_migrate", "unexpected DB owner")
    psql("sphinx_prod_migrate", passwords["migrate"],
         "REVOKE ALL ON DATABASE sphinx_prod FROM PUBLIC;\nGRANT CONNECT ON DATABASE sphinx_prod TO " +
         ",".join("sphinx_prod_" + r for r in ROLES) + ";")
    return passwords


def private_key():
    return command("openssl", "genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:prime256v1")


def trial_auth():
    # Exercise production auth checks with ephemeral signing material. No
    # real OAuth user, provider session or request to an identity provider.
    data = command("openssl", "pkey", "-text", "-noout", stdin=private_key())
    def part(text):
        return bytes.fromhex(text.replace(":", ""))
    d = part(data.split("priv:")[1].split("pub:")[0])
    xy = part(data.split("pub:")[1].split("ASN1 OID")[0])
    require(len(d) == 32 and len(xy) == 65 and xy[0] == 4, "trial key unavailable")
    def encode(value):
        return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")
    jwk = {"kty": "EC", "crv": "P-256", "d": encode(d), "x": encode(xy[1:33]), "y": encode(xy[33:])}
    return {"AUTH_ENABLED": "true", "AUTH_JWT_PRIVATE_KEY": json.dumps(jwk),
            "AUTH_GITHUB_ID": "private-test-only", "AUTH_GITHUB_SECRET": secrets.token_hex(24)}


def trial_env(passwords):
    signing = private_key()
    result = {r: {"DATABASE_URL": db_url(r, passwords[r]),
                  **(trial_auth() if r == "web" else {"WORKSPACE_SIGNING_KEY": signing})} for r in release.ORDER}
    command("openssl", "req", "-x509", "-nodes", "-newkey", "ec", "-pkeyopt",
            "ec_paramgen_curve:prime256v1", "-subj", "/CN=collector.prod.svc", "-addext",
            "subjectAltName=DNS:collector.prod.svc", "-days", "3", "-keyout", "tls.key", "-out", "tls.crt")
    cert = Path("tls.crt").read_text(encoding="ascii")
    result["collector"] = {"tls.crt": cert, "ca.crt": cert, "tls.key": Path("tls.key").read_text(encoding="ascii")}
    return result


def migrate(ctx, passwords):
    require(ctx["trial"], "automatic migration limited to disposable rehearsals")
    secret = "trial-migrate"
    job = {"apiVersion": "batch/v1", "kind": "Job", "metadata": {"namespace": "prod", "name": secret},
           "spec": {"backoffLimit": 0, "activeDeadlineSeconds": 240,
                    "template": {"metadata": {"labels": {"sphinx.run/type": "service"}}, "spec": {
                        "restartPolicy": "Never", "nodeSelector": {"sphinx.run/pool": "services"},
                        "automountServiceAccountToken": False,
                        "securityContext": {"runAsNonRoot": True, "runAsUser": 1000,
                                            "seccompProfile": {"type": "RuntimeDefault"}},
                        "containers": [{"name": "migrate", "image": ctx["values"]["images"]["api"],
                            "command": ["node", "packages/database/dist/migrate.js"],
                            "securityContext": {"allowPrivilegeEscalation": False, "capabilities": {"drop": ["ALL"]}},
                            "envFrom": [{"secretRef": {"name": secret}}]}]}}}}
    release.write_secret(secret, {"DATABASE_URL": db_url("migrate", passwords["migrate"]),
                                  "API_DB_ROLE": "sphinx_prod_api"}, namespace="prod")
    try:
        release.apply(json.dumps(job))
        import time
        end = time.monotonic() + 260
        while time.monotonic() < end:
            state = resource("job", secret, "prod")["status"]
            if state.get("succeeded") == 1:
                break
            if state.get("failed"):
                raise Hold("empty database migration failed")
            time.sleep(4)
        else:
            raise Hold("schema installation timed out")
    finally:
        kube("-n", "prod", "delete", "job", secret, "--ignore-not-found=true", "--wait=false")
        kube("-n", "prod", "delete", "secret", secret, "--ignore-not-found=true")
    for name in ("grants.sql", "prod-operations.sql", "published.sql", "verify-prod.sql"):
        psql("sphinx_prod_migrate", passwords["migrate"], (ROOT / "sql" / name).read_text(encoding="utf-8"))


def operator(ctx, sql):
    password = trial_keys(ctx)["ops"] if ctx["trial"] else release.secret("ops", "prod")["PGPASSWORD"]
    prefix = ("DO $$ BEGIN IF current_database()<>'sphinx_prod' OR current_user<>'sphinx_prod_ops' "
              "THEN RAISE EXCEPTION 'wrong database'; END IF; END $$;\n")
    return psql("sphinx_prod_ops", password, prefix + sql)


def verify_access(ctx):
    if ctx["trial"]:
        require(operator(ctx, "SELECT current_database();") == DB, "operator access missing")
        return
    # Recheck the shared boundaries before deploying, even if the initial migration passed.
    result = operator(ctx, """
SELECT ssl AND EXISTS (
  SELECT FROM pg_database WHERE datname=current_database() AND datconnlimit=32
    AND pg_get_userbyid(datdba)='sphinx_prod_migrate'
) AND (
  SELECT count(*)=7 AND bool_and(NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
    AND NOT has_database_privilege(oid,'sphinx','CONNECT')
    AND has_database_privilege(oid,current_database(),'CONNECT')
    AND (rolname IN ('sphinx_prod_migrate','sphinx_prod_publish') OR rolcanlogin))
  FROM pg_roles WHERE rolname IN ('sphinx_prod_web','sphinx_prod_api','sphinx_prod_worker','sphinx_prod_relay',
                                 'sphinx_prod_ops','sphinx_prod_migrate','sphinx_prod_publish')
) AND NOT EXISTS (
  SELECT FROM pg_roles r JOIN pg_database dev ON dev.datname='sphinx'
  WHERE r.rolname ~ '^sphinx_' AND r.rolname !~ '^sphinx_prod_' AND r.oid<>dev.datdba
    AND (has_database_privilege(r.oid,current_database(),'CONNECT') OR pg_has_role(r.oid,'sphinx_prod_migrate','MEMBER'))
) FROM pg_stat_ssl WHERE pid=pg_backend_pid();
""")
    require(result == "t", "review shared RDS isolation and production connections")


def admission(ctx, reopen=False):
    run = ctx["release"]["runtimeId"]
    require(re.fullmatch("sphinx-prod-(trial|live)-[0-9a-f]{10}", run), "invalid production runtime")
    start = "BEGIN;\n" + safety.LOCK + "\n"
    if reopen:
        operator(ctx, start + f"""UPDATE workspace_runtime_controls SET drain_owner=NULL, changed_at=now()
 WHERE runtime_id='{run}' AND drain_owner='stop:{run}'; COMMIT;""")
        return
    result = operator(ctx, start + f"""WITH held AS (
 INSERT INTO public.workspace_runtime_controls(runtime_id,drain_owner) VALUES ('{run}','stop:{run}')
 ON CONFLICT(runtime_id) DO UPDATE SET drain_owner=excluded.drain_owner,changed_at=now()
 WHERE workspace_runtime_controls.drain_owner IS NULL OR workspace_runtime_controls.drain_owner=excluded.drain_owner
 RETURNING runtime_id) SELECT count(*) FROM held; COMMIT;""")
    require(result == "1", "conflicting admission lock")
    data = operator(ctx, f"""SELECT coalesce(json_agg(c),'[]'::json) FROM sphinx_ops.checkpoints c
      WHERE runtime_id='{run}' OR cleaned_at IS NULL OR assigned OR review_pending;""")
    return safety.verify_objects(json.loads(data), ctx["base"]["bucket"], run)
