"""Deploy verified web and API images on the project-c dev host (Python 3.9+)."""
import json
import os
import re
import signal
import subprocess
import sys
import time
from urllib.request import Request, urlopen

from image import collect_images, fetch_images

LIVE = "web-test"
BACKUP = "project-c-dev-previous"
PROBE = "project-c-dev-check"
REPO = "45sangmin99/project-c"
LABEL = "project-c.dev.web"
SQLITE_VOLUME = "project-c-dev-sqlite"
SQLITE_DIR = "/var/lib/sphinx"
SQLITE_HEALTH = "/api/storage/health"
# The API runs only on a host where an operator has created this file. See deploy/api.env.example.
API_ENV = "/etc/project-c/api.env"
# Social login is on only where an operator has created this file. See deploy/web.env.example.
WEB_ENV = "/etc/project-c/web.env"
LOGIN_KEYS = "/api/auth/jwks"
API_LIVE = "project-c-dev-api"
API_BACKUP = "project-c-dev-api-previous"
API_PROBE = "project-c-dev-api-check"
API_LABEL = "project-c.dev.api"
API_HEALTH = "/api/health"
API_READY = "/api/health/ready"
API_OK = b'{"service":"api","status":"ok"}'
NETWORK = "project-c-dev"
MODELS_VOLUME = "project-c-dev-models"


def docker(*args, timeout=15):
    result = subprocess.run(["docker", *args], text=True, check=True,
                            stdout=subprocess.PIPE, timeout=timeout)
    return result.stdout.strip()


def require_dev_head(sha):
    url = f"https://api.github.com/repos/{REPO}/git/ref/heads/dev?t={time.time_ns()}"
    with urlopen(Request(url, headers={"User-Agent": "project-c-deploy"}), timeout=8) as response:
        ref = json.loads(response.read(65536))
    if (ref["ref"] != "refs/heads/dev" or ref["object"]["type"] != "commit"
            or ref["object"]["sha"] != sha):
        raise ValueError("Refusing a stale or unrelated dev revision")


def read_url(port, path):
    url = f"http://127.0.0.1:{port}{path}"
    with urlopen(url, timeout=2) as response:
        if response.status != 200:
            raise ValueError("Unexpected HTTP status")
        if path == SQLITE_HEALTH:
            # No redirects, trailing bytes or whitespace on the storage check.
            if response.geturl() != url:
                raise ValueError("Unexpected storage health redirect")
            return response.read(3)
        return response.read(256).strip()


def wait_until(check, failure):
    deadline = time.monotonic() + 16
    while True:
        try:
            if check():
                return
        except (OSError, ValueError):
            pass
        if time.monotonic() >= deadline:
            raise RuntimeError(failure)
        time.sleep(0.5)


def wait_ready(port, sha, sqlite=False, api=False, login=False):
    def check():
        return (read_url(port, "/version.txt") == sha.encode()
                and read_url(port, "/health.txt") == b"ok" and read_url(port, "/")
                and (not sqlite or read_url(port, SQLITE_HEALTH) == b"ok")
                # The public key is served only when every login setting is valid.
                and (not login or read_url(port, LOGIN_KEYS).startswith(b'{"keys":[{'))
                # The web server must reach the API through its own /api rewrite.
                and (not api or read_url(port, API_HEALTH) == API_OK))
    wait_until(check, f"HTTP checks failed on port {port}")


def wait_api_ready(name):
    port = published_port(name, 4000)
    wait_until(lambda: read_url(port, API_READY) == API_OK, "The API cannot reach its database")


def published_port(name, port):
    return int(docker("port", name, f"{port}/tcp").splitlines()[0].split(":")[-1])


def containers():
    return set(docker("ps", "-a", "--format", "{{.Names}}").splitlines())


def uses_sqlite(image):
    label = '{{if .Config.Labels}}{{json (index .Config.Labels "sphinx.sqlite")}}{{end}}'
    return docker("image", "inspect", "--format", label, image) == '"1"'


def ensure_sqlite_volume():
    # Docker creates missing named volumes. Check for a conflicting existing
    # volume before stopping the site, without printing any driver options.
    docker("volume", "create", "--driver", "local", "--label",
           "project-c.dev.sqlite=1", SQLITE_VOLUME)
    metadata = ('{{.Driver}}:{{.Scope}}:{{if .Options}}configured{{else}}default{{end}}:'
                '{{if .Labels}}{{json (index .Labels "project-c.dev.sqlite")}}{{end}}')
    if docker("volume", "inspect", "--format", metadata, SQLITE_VOLUME) != 'local:local:default:"1"':
        raise ValueError("Refusing an unexpected SQLite volume")


def run_web(name, image, sha, probe=False, sqlite=False, api=False, login=False):
    binding = "127.0.0.1::3000" if probe else "80:3000"
    storage = []
    if sqlite:
        storage = ["--env", f"SPHINX_SQLITE_PATH={SQLITE_DIR}/sphinx.sqlite"]
        if probe:
            storage += ["--tmpfs", f"{SQLITE_DIR}:rw,noexec,nosuid,nodev,size=16m,uid=1000,gid=1000,mode=0700"]
        else:
            storage += ["--mount", f"type=volume,source={SQLITE_VOLUME},target={SQLITE_DIR}"]
    # Pages offer proctoring only when there is an API to record it.
    backend = ["--network", NETWORK, "--env", "PROCTORING=on",
               "--env", "API_ORIGIN=http://api:4000"] if api else []
    accounts = ["--env-file", WEB_ENV] if login else []
    docker("run", "--detach", "--name", name, "--publish", binding,
           "--restart", "no" if probe else "unless-stopped",
           "--label", f"{LABEL}={sha}", "--user", "1000:1000" if sqlite else "node",
           "--security-opt", "no-new-privileges", "--cap-drop", "ALL",
           "--pids-limit", "128", "--memory", "320m",
           "--log-opt", "max-size=5m", "--log-opt", "max-file=2",
           "--env", "NODE_OPTIONS=--max-old-space-size=192", *storage, *backend, *accounts, image)


def run_api(name, image, sha, probe=False):
    # Only the live container answers to the name that the web image was built with.
    alias = [] if probe else ["--network-alias", "api"]
    docker("run", "--detach", "--name", name, "--network", NETWORK, *alias,
           "--publish", "127.0.0.1::4000",
           "--restart", "no" if probe else "unless-stopped",
           "--label", f"{API_LABEL}={sha}", "--user", "1000:1000", "--read-only",
           "--security-opt", "no-new-privileges", "--cap-drop", "ALL",
           "--pids-limit", "128", "--memory", "256m",
           "--log-opt", "max-size=5m", "--log-opt", "max-file=2",
           "--mount", f"type=volume,source={MODELS_VOLUME},target=/var/lib/project-c/models",
           "--env-file", API_ENV, "--env", "NODE_OPTIONS=--max-old-space-size=160",
           # The API checks logins with the public key that the live web container serves.
           "--env", f"WEB_ORIGIN=http://{LIVE}:3000", image)


def ensure_network():
    if NETWORK not in docker("network", "ls", "--format", "{{.Name}}").splitlines():
        docker("network", "create", NETWORK)


def remove(name):
    if name in containers():
        docker("rm", "-f", name)


def restore(live, backup):
    remove(live)
    if backup in containers():
        docker("rename", backup, live)
        docker("start", live)


def replace(live, backup, start):
    """Swap one container. Bring the previous one back unless the new one passes its checks."""
    if backup in containers():
        docker("rm", backup)
    try:
        if live in containers():
            docker("rename", live, backup)
            docker("stop", "--time", "5", backup)
        start()
    except BaseException:
        restore(live, backup)
        raise


def probe(name, run, check):
    try:
        run()
        check()
    finally:
        remove(name)


def deploy_api(image, sha):
    ensure_network()

    def start():
        run_api(API_LIVE, image, sha)
        wait_api_ready(API_LIVE)

    probe(API_PROBE, lambda: run_api(API_PROBE, image, sha, probe=True),
          lambda: wait_api_ready(API_PROBE))
    require_dev_head(sha)
    replace(API_LIVE, API_BACKUP, start)


def deploy_web(image, sha, api):
    login = os.path.exists(WEB_ENV)
    # Accounts live in PostgreSQL once login is configured, together with the exams.
    sqlite = not login and uses_sqlite(image)
    options = {"sqlite": sqlite, "api": api, "login": login}
    probe(PROBE, lambda: run_web(PROBE, image, sha, probe=True, **options),
          lambda: wait_ready(published_port(PROBE, 3000), sha, **options))
    require_dev_head(sha)
    if sqlite:
        ensure_sqlite_volume()

    def start():
        run_web(LIVE, image, sha, **options)
        wait_ready(80, sha, **options)

    replace(LIVE, BACKUP, start)


def deploy(sha):
    if not re.fullmatch("[a-f0-9]{40}", sha):
        raise ValueError("Expected a full lowercase commit SHA")
    # A previous run may have been killed between two steps.
    for live, backup in ((API_LIVE, API_BACKUP), (LIVE, BACKUP)):
        if backup in containers() and live not in containers():
            restore(live, backup)
    if LIVE not in containers():
        raise RuntimeError("Expected the existing web-test container")
    remove(PROBE)
    remove(API_PROBE)
    require_dev_head(sha)
    web, api = fetch_images(sha)
    has_api = api is not None and os.path.exists(API_ENV)
    # The API goes first. If it fails, the website that is already running stays untouched.
    if has_api:
        deploy_api(api, sha)
    try:
        deploy_web(web, sha, has_api)
    except BaseException:
        if has_api:
            restore(API_LIVE, API_BACKUP)
        raise
    print(f"Serving {sha}", flush=True)
    try:
        collect_images(sha)
    except (OSError, subprocess.SubprocessError):
        print("Could not clean old dev images", file=sys.stderr)


def interrupted(*_):
    raise InterruptedError("Deployment interrupted")


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, interrupted)
    deploy(sys.argv[1])
