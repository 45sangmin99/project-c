import hashlib
import io
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import image


class ImageTest(unittest.TestCase):
    def test_requires_https_artifact_storage(self):
        image.validate_url("https://results.blob.core.windows.net/jobs/task")
        image.validate_url("https://results-receiver.actions.githubusercontent.com/jobs/task")
        for address in ("http://localhost/", "https://example.com", "file:///tmp/file",
                        "https://foo.blob.core.windows.net.example.com/",
                        "https://user@foo.blob.core.windows.net/"):
            with self.subTest(address=address), self.assertRaises(ValueError):
                image.validate_url(address)

    @patch("image.build_opener")
    @patch("image.subprocess.run")
    def test_checks_download_digest(self, decrypt, opener):
        decrypt.return_value.stdout = b"https://results.blob.core.windows.net/jobs/task"
        opener.return_value.open.side_effect = [io.BytesIO(b"zip"), io.BytesIO(b"changed")]
        expected = hashlib.sha256(b"zip").hexdigest()
        out = io.BytesIO()
        image.download(out, "YQ==", expected)
        self.assertEqual(out.read(), b"zip")
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            image.download(io.BytesIO(), "YQ==", expected)

    def test_rejects_extra_files_before_loading(self):
        source = io.BytesIO()
        with ZipFile(source, "w") as archive:
            archive.writestr("web.tar", b"example")
            archive.writestr("extra", b"example")
        with self.assertRaisesRegex(ValueError, "Unexpected web artifact"):
            image.load_archive(source, "a" * 40)

    @patch("image.subprocess.check_output")
    @patch("image.subprocess.run")
    def test_verifies_image_revision(self, run, inspect):
        source = io.BytesIO()
        with ZipFile(source, "w") as archive:
            archive.writestr("web.tar", b"example")
        inspect.return_value = "a" * 40
        self.assertEqual(image.load_archive(source, "a" * 40),
                         ("project-c-dev-web:" + "a" * 40, "project-c-dev-api:" + "a" * 40))
        # Builds from before the API was added carry only the website.
        inspect.side_effect = ["a" * 40, ""]
        self.assertEqual(image.load_archive(source, "a" * 40), ("project-c-dev-web:" + "a" * 40, None))
        inspect.side_effect = ["a" * 40, "image id", "b" * 40]
        with self.assertRaisesRegex(ValueError, "Unexpected image revision"):
            image.load_archive(source, "a" * 40)
        inspect.side_effect = None
        with self.assertRaisesRegex(ValueError, "Unexpected image revision"):
            image.load_archive(source, "b" * 40)

    @patch("image.subprocess.check_output")
    @patch("image.subprocess.run")
    def test_only_collects_unreferenced_dev_tags(self, run, listing):
        current, previous, old = (char * 40 for char in "abc")
        # The API of this build is not running yet.
        listing.side_effect = [f"project-c-dev-web:{current}\nproject-c-dev-web:{previous}",
                               f"{current}\n{previous}\n{old}\nlatest", f"{current}\n{old}"]
        image.collect_images(current)
        self.assertEqual([call.args[0][-1] for call in run.call_args_list],
                         [f"project-c-dev-web:{old}", f"project-c-dev-api:{old}"])

    def test_receipt_follows_service_and_http_checks(self):
        doc = json.loads(Path(__file__).with_name("ssm-document.json").read_text(encoding="utf8"))
        commands = "\n".join(doc["mainSteps"][0]["inputs"]["runCommand"])
        self.assertLess(commands.index("systemctl start"), commands.index("/version.txt"))
        self.assertLess(commands.index("/health.txt"), commands.index("put-parameter"))
        self.assertIn('${SSM_Commit}:${SSM_Delivery}', commands)


if __name__ == "__main__":
    unittest.main()
