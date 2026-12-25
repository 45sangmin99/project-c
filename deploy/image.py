"""Receive the single GitHub Actions build without registry credentials."""
import base64
import hashlib
import os
import re
import shutil
import subprocess
import tempfile
import time
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, build_opener
from zipfile import ZipFile

REPO = "project-c-dev-web"
LIMIT = 300 * 1024 * 1024
TRUSTED_ARTIFACT_HOSTS = (".blob.core.windows.net", ".actions.githubusercontent.com",
                          ".githubusercontent.com")


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("Unexpected artifact redirect")


def validate_url(url):
    parts = urlsplit(url)
    if (parts.scheme != "https" or not parts.hostname
            or not parts.hostname.endswith(TRUSTED_ARTIFACT_HOSTS)
            or parts.username or parts.password or parts.port not in (None, 443)):
        raise ValueError("Invalid GitHub artifact host")
    return url


def download(out, encrypted, digest):
    if not re.fullmatch("[a-f0-9]{64}", digest):
        raise ValueError("Invalid build digest")
    url = subprocess.run(
        ["openssl", "cms", "-decrypt", "-binary", "-inform", "DER",
         "-inkey", "/etc/project-c/recipient.key", "-recip", "/etc/project-c/recipient.crt"],
        input=base64.b64decode(encrypted, validate=True), stdout=subprocess.PIPE,
        timeout=4, check=True,
    ).stdout.decode("ascii")
    digest_actual = hashlib.sha256()
    deadline = time.monotonic() + 65
    # The temporary download URL must not appear in logs or process arguments.
    try:
        with build_opener(NoRedirects).open(validate_url(url), timeout=12) as source:
            while chunk := source.read(1024 * 1024):
                if out.tell() + len(chunk) > LIMIT or time.monotonic() > deadline:
                    raise ValueError("Artifact exceeded size or time limit")
                digest_actual.update(chunk)
                out.write(chunk)
    except Exception:
        raise RuntimeError("GitHub artifact download failed. Retry the deployment.") from None
    if digest_actual.hexdigest() != digest:
        raise ValueError("Artifact digest mismatch")
    out.seek(0)


def load_archive(archive, sha):
    tag = f"{REPO}:{sha}"
    with ZipFile(archive) as bundle:
        if bundle.namelist() != ["web.tar"] or bundle.getinfo("web.tar").file_size > 850 * 1024 * 1024:
            raise ValueError("Unexpected web artifact")
        # The archive is an Actions ZIP containing one docker save output.
        with bundle.open("web.tar") as src, tempfile.TemporaryFile() as tar:
            shutil.copyfileobj(src, tar, 1024 * 1024)
            tar.seek(0)
            subprocess.run(["docker", "load", "--quiet"], stdin=tar, check=True, timeout=40)
    label = subprocess.check_output(
        ["docker", "image", "inspect", "--format",
         '{{index .Config.Labels "org.opencontainers.image.revision"}}', tag],
        text=True, timeout=5,
    ).strip()
    if label != sha:
        raise ValueError("Unexpected image revision")
    return tag


def fetch_image(sha):
    with tempfile.TemporaryFile() as archive:
        download(archive, os.environ["ARTIFACT"], os.environ["DIGEST"])
        return load_archive(archive, sha)


def collect_images():
    """Delete only obsolete dev tags, never an image referenced by any container."""
    def lines(*args):
        return subprocess.check_output(["docker", *args], text=True, timeout=6).splitlines()

    used = set(lines("ps", "-a", "--format", "{{.Image}}"))
    for tag in lines("image", "ls", "--format", "{{.Tag}}", REPO):
        image = f"{REPO}:{tag}"
        if re.fullmatch("[a-f0-9]{40}", tag) and image not in used:
            subprocess.run(["docker", "image", "rm", image], check=False, timeout=8)
