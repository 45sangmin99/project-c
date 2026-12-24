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
            ref = dict(ref="refs/heads/dev", object=dict(type="commit", sha=sha))
            stale = dict(ref="refs/heads/dev", object=dict(type="commit", sha="b" * 40))
            (root / "index.html").write_text("previous")
            with patch.object(sync, "ROOT", root), patch.object(
                    sync, "download", side_effect=[data.getvalue(), json.dumps(stale),
                                                   data.getvalue(), json.dumps(ref)]) as fetch:
                with self.assertRaisesRegex(ValueError, "stale"):
                    sync.sync(sha)
                self.assertEqual((root / "index.html").read_text(), "previous")
                self.assertFalse((root / "version.txt").exists())
                sync.sync(sha)
                sync.sync(sha)
                self.assertEqual(fetch.call_count, 4)
            self.assertIn(f"/releases/{sha}/app.js", (root / "index.html").read_text())
            self.assertEqual((root / "version.txt").read_text().strip(), sha)
            self.assertFalse(list(root.rglob(".env")))

    def test_invalid_revision_cannot_download(self):
        with patch.object(sync, "download") as fetch:
            for sha in ["main", "../dev", "a" * 39, "a" * 40 + ";ls", "g" * 40]:
                with self.assertRaisesRegex(ValueError, "Invalid revision"):
                    sync.sync(sha)
            fetch.assert_not_called()

    def test_wrong_branch_or_non_commit(self):
        sha = "c" * 40
        for branch, kind in [("refs/heads/main", "commit"), ("refs/heads/dev", "tag")]:
            ref = dict(ref=branch, object=dict(type=kind, sha=sha))
            with patch.object(sync, "download", return_value=json.dumps(ref)):
                with self.assertRaisesRegex(ValueError, "stale"):
                    sync.require_dev_head(sha)

    def test_unexpected_path(self):
        for name in ("../foo.js", ".env", "server.mjs", "/etc/passwd"):
            with self.assertRaisesRegex(ValueError, "Unexpected asset"):
                sync.build(lambda _: f'<script src="{name}"></script>'.encode(), "f" * 40)


if __name__ == "__main__":
    unittest.main()
