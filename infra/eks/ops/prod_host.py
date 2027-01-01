"""Executes on the private, per-runtime SSM management instance only."""

import json
import os
from pathlib import Path
import re
import time

import release
from control import Hold, ROOT, aws, command, kube, require, resource

NS = "prod"
ATTEMPTS = "sphinx-attempts-prod"
ROLES = release.ORDER


def log(*parts):
    print("SPHINX", *parts, flush=True)


def wait(check, seconds, reason, delay=5):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if check():
            return
        time.sleep(delay)
    raise Hold(reason)


def apply(obj):
    release.apply(json.dumps(obj))


def authorize(ctx):
    base = ctx["base"]
    cfg = ctx["release"]
    run = cfg["runtimeId"]
    is_trial = bool(re.fullmatch(r"sphinx-prod-trial-[0-9a-f]{10}", run))
    require(ctx["trial"] == is_trial and
            (run == base["name"] if is_trial else
             base["name"] == "sphinx-prod" and re.fullmatch(r"sphinx-prod-live-[0-9a-f]{10}", run)),
            "runtime mismatch")
    require(cfg["environment"] == NS and cfg["cluster"] == "sphinx-prod" and
            (cfg["origin"] == "https://sphinx-prod.test") == is_trial, "target mismatch")
    require(kube("config", "current-context") == "sphinx-prod", "wrong kubectl context")
    eks = aws("eks", "describe-cluster", "--name", "sphinx-prod")["cluster"]
    require(eks["arn"].split(":")[4] == ctx["account"] and
            eks["tags"]["SphinxRuntime"] == run and eks["tags"]["Environment"] == NS and
            eks["resourcesVpcConfig"]["vpcId"] == cfg["vpc"] == base["network"]["vpc_id"]
            and not eks["resourcesVpcConfig"]["endpointPublicAccess"] and
            eks["endpoint"] == cfg["endpoint"], "refusing a different cluster")
    if ctx["values"]:
        values = ctx["values"]
        require(values["runtimeId"] == run and values["origin"] == cfg["origin"] and
                values["cluster"] == "sphinx-prod" and values["bucket"] == base["bucket"],
                "wrong chart settings")
        prefix = ctx["account"] + ".dkr.ecr.ap-northeast-2.amazonaws.com/sphinx/"
        prefix += "dev-eks@" if is_trial else "prod-eks@"
        for image in list(values["images"].values()) + release.images(values):
            require(image.startswith(prefix) and re.fullmatch("sha256:[0-9a-f]{64}", image[len(prefix):]),
                    "unapproved registry")
    os.environ.update(PGHOST=base["db_host"], PGDATABASE="sphinx_prod", PGUSER="sphinx_prod_ops",
                      PGSSLMODE="verify-full", PGSSLROOTCERT="/etc/ssl/rds.pem",
                      PGCONNECT_TIMEOUT="12", EKS_CONTROLLERS=json.dumps(ctx["controllers"]))


def inspect(ctx):
    for item in resource("nodes")["items"]:
        log("node", item["metadata"]["labels"].get("sphinx.run/pool", "?"),
            item["metadata"]["labels"].get("topology.kubernetes.io/zone", "?"),
            [c["status"] for c in item["status"]["conditions"] if c["type"] == "Ready"])
    for ns in ("kube-system", NS, "sphinx-probe"):
        pods = resource("pods", namespace=ns)["items"]
        for p in pods:
            log(ns, p["metadata"]["name"], p["status"]["phase"], *[
                c["name"] + "=" + (c["state"].get("waiting", {}).get("reason") or
                                   c["state"].get("terminated", {}).get("reason") or
                                   ("ready" if c["ready"] else "unready"))
                for c in p["status"].get("containerStatuses", [])])
    for kind in ("nodepools", "ec2nodeclasses", "nodeclaims"):
        try:
            for obj in resource(kind)["items"]:
                log(kind, [c["type"] + "=" + c["reason"] for c in obj["status"].get("conditions", [])])
        except Hold:
            pass
    for ns in ("kube-system", NS, "sphinx-probe", "default"):
        events = resource("events", namespace=ns)["items"]
        seen = set()
        for e in reversed(sorted(events, key=lambda ev: ev["metadata"]["creationTimestamp"])):
            reason = e["reason"]
            if e["type"] != "Warning" or reason in seen:
                continue
            seen.add(reason)
            # Never print application logs, event messages or secret data.
            log(ns, e["involvedObject"]["kind"], reason, e.get("count", 1))


def service_namespace(ctx):
    run = ctx["release"]["runtimeId"]
    current = resource("namespace", NS)
    if current:
        require(current["metadata"]["labels"].get("sphinx.run/runtime") == run, "foreign namespace")
    apply({"apiVersion": "v1", "kind": "Namespace", "metadata": {
        "name": NS, "labels": {"sphinx.run/runtime": run, "pod-security.kubernetes.io/enforce": "baseline",
                              "elbv2.k8s.aws/pod-readiness-gate-inject": "enabled"}}})


def system(ctx):
    release.configure_system()
    log("system policy installed")


def workers(values):
    # Render *only* the infrastructure for the compatibility test. Never
    # disable the main chart's release guard or schedule a service early.
    import shutil
    from tempfile import TemporaryDirectory
    require(re.fullmatch("release-[0-9]{8}\\.[0-9]+", values["pool"]["gvisorRelease"])
            and re.fullmatch("[0-9a-f]{128}", values["pool"]["gvisorSha512"])
            and re.fullmatch("ami-[0-9a-f]{17}", values["pool"]["ami"])
            and values["pool"]["capacityTypes"] == ["on-demand"], "invalid worker pool")
    with TemporaryDirectory() as folder:
        root = Path(folder)
        (root / "templates").mkdir()
        for name in ("Chart.yaml", "values.yaml", "templates/workers.yaml"):
            shutil.copyfile(ROOT / "chart" / name, root / name)
        return command("helm", "template", "sphinx", folder, "-n", NS, "-f", "-", stdin=json.dumps(values))


def probe_fingerprint(values):
    import hashlib
    return hashlib.sha256((workers(values) + json.dumps(values["attempt"], sort_keys=True)).encode()).hexdigest()


def probe(ctx):
    values = ctx["values"]
    run = values["runtimeId"]
    service_namespace(ctx)
    log("installing pinned controllers")
    release.install_controllers(values)
    log("controllers ready")
    release.apply(workers(values))
    ns = "sphinx-probe"
    prior = resource("namespace", ns)
    require(not prior or prior["metadata"]["labels"].get("sphinx.run/runtime") == run, "foreign probe namespace")
    apply({"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": ns, "labels": {
        "sphinx.run/runtime": run, "pod-security.kubernetes.io/enforce": "restricted"}}})
    # Use the real workspace egress rules. The probe only attempts a TCP
    # connection to this deployment's own RDS port, without credentials.
    from tempfile import TemporaryDirectory
    import shutil
    with TemporaryDirectory() as folder:
        root = Path(folder)
        (root / "templates").mkdir()
        for name in ("Chart.yaml", "values.yaml", "templates/_helpers.tpl", "templates/policy.yaml"):
            shutil.copyfile(ROOT / "chart" / name, root / name)
        policy = command("helm", "template", "sphinx", folder, "-n", NS, "-f", "-",
                         stdin=json.dumps(values))
    first = next(doc for doc in re.split(r"(?m)^---\s*$", policy) if "name: isolate-attempts," in doc)
    require(ATTEMPTS in first, "workspace network policy missing")
    release.apply(first.replace("namespace: " + ATTEMPTS, "namespace: " + ns))
    program = """
const net=require('node:net'), dns=require('node:dns'), fs=require('node:fs')
if(fs.existsSync('/var/run/secrets/kubernetes.io/serviceaccount/token') ||
   Object.keys(process.env).some(k=>k.startsWith('AWS_')))process.exit(40)
const expected=new net.BlockList()
for (const cidr of process.argv.slice(2)){
 const [ip,bits]=cidr.split('/')
 expected.addSubnet(ip,Number(bits),'ipv4')
}
dns.lookup(process.argv[1], {family:4}, (err,address)=>{
 if(err || !expected.check(address,'ipv4'))process.exit(41)
 const s=net.createConnection({host:address,port:5432,timeout:3500})
 function blocked(){s.destroy();console.log('sphinx-isolated');setInterval(()=>{}, 30000)}
 s.once('connect',()=>process.exit(42))
 s.once('timeout',blocked)
 s.once('error',e=>['ENETUNREACH','EACCES','ETIMEDOUT','EHOSTUNREACH'].includes(e.code)?blocked():process.exit(43))
})
"""
    labels = {"app": "sphinx-probe"}
    apply({"apiVersion": "apps/v1", "kind": "Deployment", "metadata": {"name": "sandbox", "namespace": ns},
           "spec": {"replicas": 1, "selector": {"matchLabels": labels}, "template": {
               "metadata": {"labels": labels}, "spec": {
                   "automountServiceAccountToken": False, "runtimeClassName": "gvisor",
                   "terminationGracePeriodSeconds": 1,
                   "securityContext": {"runAsNonRoot": True, "runAsUser": 1000,
                                       "seccompProfile": {"type": "RuntimeDefault"}},
                   "containers": [{"name": "probe", "image": values["images"]["api"],
                       "command": ["node", "-e", program, ctx["base"]["db_host"], *ctx["base"]["db_cidrs"]],
                       "securityContext": {"allowPrivilegeEscalation": False, "readOnlyRootFilesystem": True,
                                           "capabilities": {"drop": ["ALL"]}},
                       "resources": {"requests": {"cpu": "100m", "memory": "128Mi"},
                                     "limits": {"cpu": "500m", "memory": "512Mi"}}}]}}}})
    log("waiting for isolated gVisor node")

    def result():
        pods = resource("pods", namespace=ns, labels="app=sphinx-probe")["items"]
        if len(pods) != 1:
            return False
        pod = pods[0]
        for status in pod["status"].get("containerStatuses", []):
            exit_code = status.get("lastState", {}).get("terminated", {}).get("exitCode")
            require(exit_code not in (40, 41, 42, 43), "sandbox check failed: " + str(exit_code))
        if pod["status"]["phase"] != "Running":
            return False
        node = resource("node", pod["spec"]["nodeName"])
        require(node["metadata"]["labels"].get("sphinx.run/pool") == "attempts" and
                pod["spec"]["runtimeClassName"] == "gvisor" and resource("runtimeclass", "gvisor")["handler"] == "runsc",
                "wrong runtime")
        return kube("-n", ns, "logs", pod["metadata"]["name"], "--tail=1") == "sphinx-isolated"

    try:
        wait(result, 600, "gVisor did not become ready", 8)
        log("runsc on attempt node, DNS works, no token or AWS credentials, private DB blocked")
        apply({"apiVersion": "v1", "kind": "ConfigMap", "metadata": {"name": "compatibility-probe", "namespace": NS},
               "data": {"runtime": run, "fingerprint": probe_fingerprint(values)}})
    finally:
        kube("delete", "namespace", ns, "--wait=false", "--ignore-not-found=true")


def ready_count(name):
    obj = resource("deployment", name, NS)
    if not obj:
        return 0
    status = obj.get("status", {})
    if (status.get("observedGeneration", 0) != obj["metadata"]["generation"]
            or status.get("updatedReplicas") != obj["spec"]["replicas"]
            or status.get("availableReplicas", 0) < obj["spec"]["replicas"]):
        return 0
    return status["availableReplicas"]


def rollout(name):
    def active():
        if ready_count(name) >= 2:
            return True
        for pod in resource("pods", namespace=NS, labels="app.kubernetes.io/name=" + name)["items"]:
            for container in pod["status"].get("containerStatuses", []):
                require(container.get("restartCount", 0) < 3, name + " failed to start")
        return False
    wait(active, 340, name + " failed to become ready")
    log(name, "available", ready_count(name))


def deploy(ctx):
    import prod_database as db
    values = ctx["values"]
    test = resource("configmap", "compatibility-probe", NS)
    require(test and test["data"]["runtime"] == values["runtimeId"] and
            test["data"]["fingerprint"] == probe_fingerprint(values), "run the pinned sandbox probe first")
    # Public deployments need explicit application/provider approval in
    # addition to a successful runtime test.
    require(ctx["trial"] or values["pool"]["compatibilityVerified"] is True,
            "live provider compatibility still unapproved")
    values["pool"]["compatibilityVerified"] = True
    values["redis"] = ctx["release"]["redis"]
    base, deployments = release.render(values, NS)
    service_namespace(ctx)
    log("installing service accounts and network rules")
    release.apply(base)
    if not ctx["trial"]:
        release.apply((ROOT / "access.yaml").read_text(encoding="utf-8"))
    prepared = None
    if ctx["trial"]:
        log("preparing isolated trial database")
        passwords = db.trial_init(ctx)
        log("installing schema in disposable database")
        db.migrate(ctx, passwords)
        prepared = db.trial_env(passwords)
    db.verify_access(ctx)
    log("database ready")
    release.install_secrets(values, namespace=NS, prepared=prepared)
    for name in ("web", "api", "relay"):
        binding = resource("targetgroupbinding", name, NS)
        require(binding and binding["spec"]["targetGroupARN"] == values["targetGroups"][name],
                "registration mismatch")
    for name in ROLES:
        log("rolling out", name)
        release.apply(deployments[name])
        rollout(name)


def https(ctx, path, post=False):
    from urllib.parse import urlsplit
    origin = ctx["release"]["origin"]
    host = urlsplit(origin).hostname
    alb = ctx["release"]["alb"]
    require(host and re.fullmatch("[a-zA-Z0-9.-]+", host) and
            re.fullmatch("[a-zA-Z0-9.-]+[.]ap-northeast-2[.]elb[.]amazonaws[.]com", alb),
            "invalid load balancer name")
    args = ["curl", "--noproxy", "*", "--connect-timeout", "5", "--max-time", "12", "-sS",
            "--connect-to", host + ":443:" + alb + ":443", "-w", "\nSPHINX_HTTP=%{http_code}"]
    if ctx["trial"]:
        args.extend(["--cacert", "trial-ca.pem"])
    if post:
        args.extend(["--request", "POST", "--header", "Origin: " + origin, "--data", ""])
    body, _, code = command(*args, origin + path, timeout=15).rpartition("SPHINX_HTTP=")
    return int(code), body.strip()


def placements():
    nodes = {n["metadata"]["name"]: n["metadata"]["labels"] for n in resource("node")["items"]}
    for name in ROLES:
        zones = set()
        for p in resource("pods", namespace=NS, labels="app.kubernetes.io/name=" + name)["items"]:
            if p["metadata"].get("deletionTimestamp") or not any(
                c["type"] == "Ready" and c["status"] == "True" for c in p["status"].get("conditions", [])):
                continue
            labels = nodes[p["spec"]["nodeName"]]
            require(labels["sphinx.run/pool"] == "services", "service on attempt node")
            zones.add(labels["topology.kubernetes.io/zone"])
        require(zones == {"ap-northeast-2a", "ap-northeast-2c"} and ready_count(name) >= 2, name + " zone imbalance")
        log(name, "ready in 2a and 2c")


def metrics():
    items = {obj["metadata"]["name"]: obj for obj in resource("hpa", namespace=NS)["items"]}
    return set(items) == set(ROLES) and all(
        hpa["spec"]["minReplicas"] == 2 and any(m.get("resource", {}).get("current", {}).get("averageUtilization")
        is not None for m in hpa.get("status", {}).get("currentMetrics", [])) for hpa in items.values())


def api_ok(ctx):
    try:
        code, body = https(ctx, "/api/health/ready")
        return code == 200 and json.loads(body) == {"service": "api", "status": "ok"}
    except (Hold, ValueError):
        return False


def verify(ctx):
    import prod_database as db
    db.verify_access(ctx)
    if ctx["trial"]:
        Path("trial-ca.pem").write_text(ctx["ca"], encoding="ascii")
    placements()
    wait(lambda: api_ok(ctx), 90, "API HTTPS readiness failed")
    require(https(ctx, "/health.txt") == (200, "ok"), "web HTTPS failed")
    code, revision = https(ctx, "/version.txt")
    require(code == 200 and re.fullmatch("[a-f0-9]{40}", revision)
            and (not ctx["revision"] or ctx["revision"] == revision), "web revision mismatch")
    log("HTTPS OK revision", revision)
    require(https(ctx, "/")[0] == 200, "landing page failed")
    code, body = https(ctx, "/api/auth/status")
    auth = json.loads(body)
    require(code == 200 and auth.get("isEnabled") is True and auth["user"] is None and
            auth["isAdmin"] is False and not auth.get("isGuest"), "wrong authentication mode")
    if ctx["trial"]:
        for name in ("dev?as=admin", "test", "guest"):
            require(https(ctx, "/api/auth/login/" + name, post=True)[0] == 404,
                    name + " login is not blocked")
    log("anonymous session checked", "dev/test/guest blocked" if ctx["trial"] else "")
    wait(metrics, 140, "no CPU metrics")
    log("HPA metrics ready on all four services")
    if ctx["action"] == "failure":
        require(ctx["trial"], "fault injection only in a private trial")
        failover(ctx)


def failover(ctx):
    from concurrent.futures import ThreadPoolExecutor
    require(ctx["trial"], "private trial required")
    for role in ("api", "web", "relay"):
        spec = resource("deployment", role, NS)["spec"]["template"]["spec"]
        require(spec["containers"][0].get("lifecycle", {}).get("preStop", {}).get("sleep", {}).get("seconds", 0) >= 15,
                "ALB drain grace missing")
    start = time.monotonic()
    with ThreadPoolExecutor(max_workers=100) as pool:
        results = list(pool.map(lambda n: api_ok(ctx), range(100)))
    log("100 concurrent API readiness requests", sum(results), "OK, elapsed", round(time.monotonic()-start, 2))
    require(all(results), "readiness requests failed")
    # Check reconciliation through the HPA and scheduler before fault injection.
    def minimum(count):
        kube("-n", NS, "patch", "hpa", "api", "--type=merge", "-p",
             json.dumps({"spec": {"minReplicas": count}}))
    try:
        minimum(3)
        wait(lambda: ready_count("api") >= 3, 170, "HPA scale-up failed")
        log("HPA minimum changed to 3 and third API pod became ready")
    finally:
        minimum(2)
    eligible = [p["metadata"]["name"] for p in resource("pods", namespace=NS, labels="app.kubernetes.io/name=api")["items"]
                if not p["metadata"].get("deletionTimestamp") and
                any(c["type"] == "Ready" and c["status"] == "True" for c in p["status"].get("conditions", []))]
    require(len(eligible) >= 2, "no healthy API redundancy")
    name = eligible[0]
    require(name.startswith("api-") and ready_count("api") >= 2, "no redundancy")
    kube("-n", NS, "delete", "pod", name, "--wait=false")
    end = time.monotonic() + 160
    checks = []
    while time.monotonic() < end:
        checks.append(api_ok(ctx))
        if len(checks) >= 30 and ready_count("api") >= 2 and not resource("pod", name, NS):
            break
        time.sleep(1)
    log("during API pod replacement", sum(checks), "of", len(checks), "readiness requests succeeded")
    require(len(checks) >= 30 and all(checks) and not resource("pod", name, NS), "interrupted API")
    placements()


def shutdown(ctx):
    import prod_database as db
    action = ctx["action"]
    run = ctx["release"]["runtimeId"]
    for namespace in (NS, ATTEMPTS):
        entry = resource("namespace", namespace)
        if entry:
            require(entry["metadata"]["labels"].get("sphinx.run/runtime") == run, "foreign namespace")
    if action == "reopen":
        db.admission(ctx, reopen=True)
        return
    for obj in resource("namespace")["items"]:
        require(obj["metadata"]["name"] in {"kube-public", "default", "kube-system", "kube-node-lease",
                                           NS, ATTEMPTS}, "unexpected namespace on production cluster")
    require(not resource("pv")["items"] and not resource("pods", namespace="default")["items"],
            "unexpected volume or workload")
    prelaunch = ctx.get("prelaunch") is True
    if resource("namespace", NS):
        require(not resource("pods", namespace=ATTEMPTS)["items"], "workspace still running")
        if not prelaunch or resource("deployments", namespace=NS)["items"] or resource("pods", namespace=NS)["items"]:
            checked = db.admission(ctx)
            log("admission closed, verified durable attempts", checked)
    else:
        require(prelaunch and not resource("namespace", ATTEMPTS), "missing service namespace")
    if action == "drain":
        return
    require(action == "unbind", "unexpected shutdown action")
    for kind, names, ns in (("targetgroupbindings.elbv2.k8s.aws", ("web", "api", "relay"), NS),
                            ("nodepools.karpenter.sh", ("attempts",), None),
                            ("ec2nodeclasses.karpenter.k8s.aws", ("attempts",), None)):
        if not resource("crd", kind):
            continue
        for name in names:
            if resource(kind, name, ns):
                args = ["-n", ns] if ns else []
                kube(*args, "delete", kind, name, "--wait=false")
                wait(lambda: not resource(kind, name, ns), 420, "controller finalizers pending")
    if resource("crd", "nodeclaims.karpenter.sh"):
        require(not resource("nodeclaims")["items"], "node claims remain")
    # Draining two zonal node groups concurrently with a PDB can otherwise
    # hold the last node until EKS times out. Disable the autoscalers only
    # after the durable-save gate and target deregistration both succeeded.
    if resource("namespace", NS):
        deployments = {obj["metadata"]["name"] for obj in resource("deployment", namespace=NS)["items"]}
        require(deployments <= set(ROLES), "unexpected production deployment")
        for role in sorted(deployments):
            kube("-n", NS, "delete", "hpa", role, "--ignore-not-found=true")
            kube("-n", NS, "scale", "deployment/" + role, "--replicas=0")
        wait(lambda: not resource("pods", namespace=NS, labels="sphinx.run/type=service")["items"],
             240, "service drain incomplete")
    log("target bindings and attempt nodes released")


def storage_test(ctx):
    """Use real service identities. Only the worker removes the exact test version."""
    import uuid
    require(ctx["trial"], "private storage check only")
    run = ctx["release"]["runtimeId"]
    bucket = ctx["base"]["bucket"]
    require(bucket == run + "-attempts-" + ctx["account"] + "-apne2", "foreign trial bucket")
    key = "workspaces/rehearsal/" + str(uuid.uuid4()) + ".txt"
    js = """
import {S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand} from '@aws-sdk/client-s3'
import {createHash} from 'node:crypto'
const [mode,Bucket,Key,VersionId]=process.argv.slice(2)
if (Bucket!==process.env.WORKSPACE_PRIVATE_BUCKET || !Key.startsWith("workspaces/rehearsal/"))process.exit(1)
const client=new S3Client({region:"ap-northeast-2"})
const opts={Bucket,Key}
const Body='Sphinx rehearsal '+Key
const ChecksumSHA256=createHash('sha256').update(Body).digest('base64')
if(mode==='write'){
 const result=await client.send(new PutObjectCommand({...opts,Body,ChecksumSHA256,IfNoneMatch:'*'}))
 if(result.ChecksumSHA256!==ChecksumSHA256 || !result.VersionId)process.exit(2)
 console.log(result.VersionId)
}else if(mode==='read'){
 const result=await client.send(new GetObjectCommand({...opts,ChecksumMode:'ENABLED'}))
 if(result.VersionId!==VersionId||result.ChecksumSHA256!==ChecksumSHA256||await result.Body.transformToString()!==Body)process.exit(3)
 console.log('ok')
}else if(mode==='remove' && VersionId){
 await client.send(new DeleteObjectCommand({...opts,VersionId}))
 console.log('ok')
}else process.exit(4)
"""
    def invoke(role, mode, version=""):
        return kube("-n", NS, "exec", "-i", "deploy/" + role, "-c", role, "--",
                    "node", "--input-type=module", "-", mode, bucket, key, version, stdin=js)
    version = invoke("api", "write")
    require(re.fullmatch(r"[A-Za-z0-9._-]{12,160}", version), "missing object version")
    try:
        require(invoke("api", "read", version) == "ok", "S3 integrity check failed")
    finally:
        require(invoke("worker", "remove", version) == "ok", "S3 version cleanup failed")
    log("tested versioned S3 with API write/read, SHA-256 verification and worker deletion")


def main():
    ctx = json.loads((ROOT / "context.json").read_text(encoding="utf-8"))
    authorize(ctx)
    action = ctx["action"]
    log("starting", action, ctx["release"]["runtimeId"])
    if action == "system":
        system(ctx)
    elif action == "inspect":
        inspect(ctx)
    elif action == "storage":
        storage_test(ctx)
    elif action == "trial-db":
        import prod_database as db
        require(ctx["trial"], "private test database only")
        passwords = db.trial_init(ctx)
        for name, password in passwords.items():
            role = "sphinx_prod_" + name
            require(db.psql(role, password, "SELECT current_user;") == role, "role check failed")
        log("verified isolated database over TLS using seven separate roles")
    elif action == "probe":
        probe(ctx)
    elif action == "deploy":
        deploy(ctx)
    elif action in ("check", "failure"):
        verify(ctx)
    elif action in ("drain", "reopen", "unbind"):
        shutdown(ctx)
    else:
        raise Hold("unsupported action")
    log("complete")


if __name__ == "__main__":
    try:
        main()
    except Hold as error:
        log("failed", str(error)[:180])
        raise SystemExit(1) from None
