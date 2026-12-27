"""Deploy a verified Next.js image on the project-c dev host (Python 3.9+)."""
import json
import re
import signal
import subprocess
import sys
import time
from urllib.request import Request, urlopen

from image import collect_images, fetch_image

LIVE = "web-test"
BACKUP = "project-c-dev-previous"
PROBE = "project-c-dev-check"
REPO = "45sangmin99/project-c"
LABEL = "project-c.dev.web"
SQLITE_VOLUME = "project-c-dev-sqlite"
SQLITE_DIR = "/var/lib/sphinx"
SQLITE_HEALTH = "/api/storage/health"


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


def wait_ready(port, sha, sqlite=False):
    deadline = time.monotonic() + 16
    while True:
        try:
            if (read_url(port, "/version.txt") == sha.encode()
                    and read_url(port, "/health.txt") == b"ok" and read_url(port, "/")
                    and (not sqlite or read_url(port, SQLITE_HEALTH) == b"ok")):
                return
        except (OSError, ValueError):
            pass
        if time.monotonic() >= deadline:
            raise RuntimeError(f"HTTP checks failed on port {port}")
        time.sleep(0.5)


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


def run_web(name, image, sha, probe=False, sqlite=False):
    binding = "127.0.0.1::3000" if probe else "80:3000"
    storage = []
    if sqlite:
        storage = ["--env", f"SPHINX_SQLITE_PATH={SQLITE_DIR}/sphinx.sqlite"]
        if probe:
            storage += ["--tmpfs", f"{SQLITE_DIR}:rw,noexec,nosuid,nodev,size=16m,uid=1000,gid=1000,mode=0700"]
        else:
            storage += ["--mount", f"type=volume,source={SQLITE_VOLUME},target={SQLITE_DIR}"]
    docker("run", "--detach", "--name", name, "--publish", binding,
           "--restart", "no" if probe else "unless-stopped",
           "--label", f"{LABEL}={sha}", "--user", "1000:1000" if sqlite else "node",
           "--security-opt", "no-new-privileges", "--cap-drop", "ALL",
           "--pids-limit", "128", "--memory", "320m",
           "--log-opt", "max-size=5m", "--log-opt", "max-file=2",
           "--env", "NODE_OPTIONS=--max-old-space-size=192", *storage, image)


def restore():
    if LIVE in containers():
        docker("rm", "-f", LIVE)
    docker("rename", BACKUP, LIVE)
    docker("start", LIVE)


def deploy(sha):
    if not re.fullmatch("[a-f0-9]{40}", sha):
        raise ValueError("Expected a full lowercase commit SHA")
    if BACKUP in containers() and LIVE not in containers():
        restore()
    if LIVE not in containers():
        raise RuntimeError("Expected the existing web-test container")
    if PROBE in containers():
        docker("rm", "-f", PROBE)
    require_dev_head(sha)
    image = fetch_image(sha)
    sqlite = uses_sqlite(image)
    try:
        run_web(PROBE, image, sha, probe=True, sqlite=sqlite)
        port = docker("port", PROBE, "3000/tcp").split(":")[-1]
        wait_ready(int(port), sha, sqlite=sqlite)
    finally:
        if PROBE in containers():
            docker("rm", "-f", PROBE)

    require_dev_head(sha)
    if sqlite:
        ensure_sqlite_volume()
    if BACKUP in containers():
        docker("rm", BACKUP)
    docker("rename", LIVE, BACKUP)
    try:
        docker("stop", "--time", "5", BACKUP)
        run_web(LIVE, image, sha, sqlite=sqlite)
        wait_ready(80, sha, sqlite=sqlite)
    except BaseException:
        restore()
        raise
    print(f"Serving {sha}", flush=True)
    try:
        collect_images()
    except (OSError, subprocess.SubprocessError):
        print("Could not clean old dev images", file=sys.stderr)


def interrupted(*_):
    raise InterruptedError("Deployment interrupted")


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, interrupted)
    deploy(sys.argv[1])
