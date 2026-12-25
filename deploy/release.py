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
    with urlopen(f"http://127.0.0.1:{port}{path}", timeout=2) as response:
        if response.status != 200:
            raise ValueError("Unexpected HTTP status")
        return response.read(256).strip()


def wait_ready(port, sha):
    deadline = time.monotonic() + 16
    while True:
        try:
            if (read_url(port, "/version.txt") == sha.encode()
                    and read_url(port, "/health.txt") == b"ok" and read_url(port, "/")):
                return
        except (OSError, ValueError):
            pass
        if time.monotonic() >= deadline:
            raise RuntimeError(f"HTTP checks failed on port {port}")
        time.sleep(0.5)


def containers():
    return set(docker("ps", "-a", "--format", "{{.Names}}").splitlines())


def run_web(name, image, sha, probe=False):
    binding = "127.0.0.1::3000" if probe else "80:3000"
    docker("run", "--detach", "--name", name, "--publish", binding,
           "--restart", "no" if probe else "unless-stopped",
           "--label", f"{LABEL}={sha}", "--user", "node",
           "--security-opt", "no-new-privileges", "--cap-drop", "ALL",
           "--pids-limit", "128", "--memory", "320m",
           "--log-opt", "max-size=5m", "--log-opt", "max-file=2",
           "--env", "NODE_OPTIONS=--max-old-space-size=192", image)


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
    try:
        run_web(PROBE, image, sha, probe=True)
        port = docker("port", PROBE, "3000/tcp").split(":")[-1]
        wait_ready(int(port), sha)
    finally:
        if PROBE in containers():
            docker("rm", "-f", PROBE)

    require_dev_head(sha)
    if BACKUP in containers():
        docker("rm", BACKUP)
    docker("rename", LIVE, BACKUP)
    try:
        docker("stop", "--time", "5", BACKUP)
        run_web(LIVE, image, sha)
        wait_ready(80, sha)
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
