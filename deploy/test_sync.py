"""Offline checks for the EC2 publisher. No GitHub credentials are needed."""
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import sync


class SiteTest(unittest.TestCase):
    def test_deploy_only_approved_assets(self):
        data = io.BytesIO()
        sha = "a" * 40
        with ZipFile(data, "w") as z:
            for name in ["index.html", "app.js", "style.css", *sync.EXTRA]:
                content = ("<html><link href=\"style.css\"><script src=\"app.js\"></script></html>"
                           if name == "index.html" else "data")
                z.writestr(f"project-c-{sha}/{name}", content)
            z.writestr(f"project-c-{sha}/.env", "private")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with patch.object(sync, "ROOT", root), patch.object(sync, "latest_success", return_value=sha), \
                    patch.object(sync, "download", return_value=data.getvalue()) as fetch:
                sync.sync()
                sync.sync()
                self.assertEqual(fetch.call_count, 1)
            self.assertIn(f"/releases/{sha}/app.js", (root / "index.html").read_text())
            self.assertEqual((root / "version.txt").read_text().strip(), sha)
            self.assertFalse(list(root.rglob(".env")))

    def test_run_filter(self):
        run = dict(path=sync.WORKFLOW, head_branch="dev", event="push", id=1,
                   head_repository=dict(full_name=sync.REPO), head_sha="b" * 40,
                   status="completed", conclusion="success")
        for extra, expected in [({"conclusion": "failure"}, None),
                                ({"status": "in_progress"}, None),
                                ({"head_branch": "main"}, run["head_sha"]),
                                ({"event": "pull_request"}, run["head_sha"]),
                                ({"head_repository": None}, run["head_sha"])]:
            runs = [run, dict(run, id=2, head_sha="a" * 40, **extra)]
            with patch.object(sync, "download", return_value=json.dumps({"workflow_runs": runs})):
                self.assertEqual(sync.latest_success(), expected)

    def test_unexpected_path(self):
        for name in ("../foo.js", ".env", "server.mjs", "/etc/passwd"):
            with self.assertRaisesRegex(ValueError, "Unexpected asset"):
                sync.build(lambda _: f'<script src="{name}"></script>'.encode(), "f" * 40)


if __name__ == "__main__":
    unittest.main()
