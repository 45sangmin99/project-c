"""Verify the static site in CI and publish a verified dev commit on the test EC2."""
import io
import json
import os
from pathlib import Path
import re
import shutil
import sys
from urllib.request import Request, urlopen
from zipfile import ZipFile

REPO = "45sangmin99/project-c"
WORKFLOW = ".github/workflows/dev-site.yml"
ROOT = Path("/opt/web-test")
MAX_BYTES = 32 * 1024 * 1024
EXTRA = ("assets/PretendardVariable.woff2", "assets/LICENSE-Pretendard.txt",
         "assets/LICENSE-Lucide.txt", "assets/LICENSE-Editor.txt")
LINK = re.compile(r'(<(?:script|link)\b[^>]*?\b(?:src|href)=")([^"]+)"')


def build(read, sha):
    """Only copy referenced scripts, styles, the bundled font and its notices."""
    if not re.fullmatch("[0-9a-f]{40}", sha):
        raise ValueError("Invalid revision")
    html = read("index.html").decode("utf-8")
    files = {}

    def rewrite(match):
        name = match[2]
        if name.startswith("data:"):
            return match[0]
        if not re.fullmatch(r"(?:assets/)?[A-Za-z0-9_-]+\.(?:css|js)", name):
            raise ValueError("Unexpected asset path: " + name)
        if name not in files:
            files[name] = read(name)
        return match[1] + "/releases/" + sha + "/" + name + '"'

    html = LINK.sub(rewrite, html)
    if "app.js" not in files or "style.css" not in files or "</html>" not in html:
        raise ValueError("Incomplete site")
    for name in EXTRA:
        files[name] = read(name)
    if not all(files.values()) or sum(map(len, files.values())) > MAX_BYTES:
        raise ValueError("Empty or oversized asset set")
    return html.encode("utf-8"), files


def download(url, limit):
    with urlopen(Request(url, headers={"User-Agent": "project-c-dev"}), timeout=25) as res:
        data = res.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Download exceeds size limit")
    return data


def latest_success():
    url = f"https://api.github.com/repos/{REPO}/actions/runs?branch=dev&event=push&per_page=20"
    runs = json.loads(download(url, 2 * 1024 * 1024))["workflow_runs"]
    # A failed or pending newer push must not roll the site back.
    matches = [r for r in runs if r["path"] == WORKFLOW and r["head_branch"] == "dev"
               and r["event"] == "push" and (r.get("head_repository") or {}).get("full_name") == REPO]
    if not matches:
        return None
    run = max(matches, key=lambda r: r["id"])
    if run["conclusion"] == "success" and run["status"] == "completed":
        return run["head_sha"]
    return None


def publish(root, sha, index, files):
    releases = root / "releases"
    releases.mkdir(exist_ok=True)
    dest = releases / sha
    # Keep the previous index live until all files for this revision are present.
    dest.mkdir(exist_ok=True)
    for name, content in files.items():
        path = dest / name
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(content)
    for name, content in [("index.html", index), ("version.txt", (sha + "\n").encode())]:
        tmp = root / ("." + name + ".tmp")
        tmp.write_bytes(content)
        tmp.replace(root / name)
    dest.touch()
    previous = [p for p in releases.iterdir() if re.fullmatch("[0-9a-f]{40}", p.name)
                and p != dest and p.is_dir() and not p.is_symlink()]
    for old in sorted(previous, key=lambda p: p.stat().st_mtime, reverse=True)[2:]:
        shutil.rmtree(old)
    print("Published", sha)


def sync():
    sha = latest_success()
    if not sha or not re.fullmatch("[0-9a-f]{40}", sha):
        return
    version = ROOT / "version.txt"
    if version.exists() and version.read_text().strip() == sha:
        return
    archive = download(f"https://codeload.github.com/{REPO}/zip/{sha}", MAX_BYTES)
    with ZipFile(io.BytesIO(archive)) as source:
        prefix = REPO.split("/")[1] + "-" + sha + "/"
        remaining = MAX_BYTES

        def read(name):
            nonlocal remaining
            info = source.getinfo(prefix + name)
            remaining -= info.file_size
            if remaining < 0 or (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise ValueError("Unsupported archive member")
            return source.read(info)

        index, files = build(read, sha)
    publish(ROOT, sha, index, files)


if __name__ == "__main__":
    os.umask(0o022)
    if sys.argv[1:] == ["--check"]:
        def local(name):
            path = Path(name)
            if path.is_symlink() or Path("assets").is_symlink():
                raise ValueError("Unexpected symlink")
            return path.read_bytes()
        _, assets = build(local, "0" * 40)
        print("Static site checked:", len(assets), "assets")
    elif sys.argv[1:] == ["--sync"]:
        sync()
    else:
        raise SystemExit("Use --check or --sync")
