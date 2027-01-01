import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ops"))
import release
from control import Hold


class CollectorIdentity(unittest.TestCase):
    @unittest.skipUnless(shutil.which("openssl"), "requires OpenSSL")
    def test_exact_san_chain_and_key(self):
        with tempfile.TemporaryDirectory() as temp:

            def pair(host):
                with open(os.devnull, "wb") as null:
                    subprocess.run(
                        [
                            "openssl",
                            "req",
                            "-x509",
                            "-nodes",
                            "-newkey",
                            "ec",
                            "-pkeyopt",
                            "ec_paramgen_curve:prime256v1",
                            "-subj",
                            "/CN=" + host,
                            "-addext",
                            "subjectAltName=DNS:" + host,
                            "-days",
                            "3",
                            "-keyout",
                            "key",
                            "-out",
                            "crt",
                        ],
                        cwd=temp,
                        check=True,
                        stdout=null,
                        stderr=null,
                    )
                crt = (Path(temp) / "crt").read_text()
                return {
                    "tls.crt": crt,
                    "ca.crt": crt,
                    "tls.key": (Path(temp) / "key").read_text(),
                }

            good = pair("collector.dev.svc")
            wrong = pair("collector.dev.svc.other")
            release.validate_collector(good)
            for invalid in [
                wrong,
                {**good, "tls.key": wrong["tls.key"]},
                {**good, "ca.crt": wrong["ca.crt"]},
            ]:
                with self.assertRaises(Hold):
                    release.validate_collector(invalid)

    def test_dev_database_compatibility_requires_pinned_host_and_name(self):
        host = "dev.example.test"
        for approved, database, ok in [
            ("", "sphinx_dev", True),
            (host, "sphinx", True),
            (host, "sphinx_prod", False),
            ("other.example.test", "sphinx", False),
        ]:
            with patch.dict(
                os.environ, SPHINX_EXISTING_DEV_HOST=approved,
                PGHOST=host, PGDATABASE=database,
            ):
                if ok:
                    self.assertEqual(release.dev_database(), database)
                else:
                    with self.assertRaises(Hold):
                        release.dev_database()

    def test_reject_override_before_applying_any_secret(self):
        def env(name):
            role = name.split("-")[0]
            db = (
                "postgres://sphinx_dev_"
                + role
                + "@db.example.test/sphinx_dev?sslmode=verify-full&sslrootcert=/etc/ssl/rds.pem"
            )
            settings = {"DATABASE_URL": db}
            if role != "web":
                settings["WORKSPACE_SIGNING_KEY"] = "local-test"
            if role == "relay":
                settings["WORKSPACE_RUNTIME"] = "ecs"
            if role == "api":
                settings["RAON_API_KEY"] = "test"
            return settings

        with (
            patch.object(release, "secret", side_effect=env),
            patch.object(release, "write_secret") as write,
            patch.dict(os.environ, PGHOST="db.example.test"),
        ):
            with self.assertRaisesRegex(Hold, "forbidden environment"):
                release.install_secrets(
                    {"redis": "rediss://cache", "attempt": {"provider": "raon"}}
                )
            write.assert_not_called()
