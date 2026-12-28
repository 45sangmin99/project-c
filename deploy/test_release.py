import subprocess
import unittest
from unittest.mock import patch

import release

SHA = "a" * 40


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.state = {release.LIVE: "original"}
        self.started = set()
        self.sqlite_label = ""
        self.networks = ["bridge"]
        self.has_env = False
        self.has_web_env = False
        exists = patch("release.os.path.exists", side_effect=lambda path: (
            self.has_web_env if path == release.WEB_ENV else self.has_env))
        exists.start()
        self.addCleanup(exists.stop)
        self.volume = 'local:local:default:"1"'
        self.launches = {}
        self.head = self.mock("require_dev_head")
        self.fetch = self.mock("fetch_images", return_value=("app", "api"))
        self.check = self.mock("wait_ready")
        self.api_check = self.mock("wait_api_ready")
        self.docker = self.mock("docker", side_effect=self.handle_docker)
        self.cleanup = self.mock("collect_images")

    def mock(self, name, **kwargs):
        target = patch.object(release, name, **kwargs)
        self.addCleanup(target.stop)
        return target.start()

    def handle_docker(self, op, *args, **kwargs):
        if op == "ps":
            return "\n".join(self.state)
        if op == "port":
            return "127.0.0.1:33123"
        if op == "network":
            if args[0] == "create":
                self.networks.append(args[1])
            return "\n".join(self.networks)
        if op == "image":
            self.assertEqual(args[:2], ("inspect", "--format"))
            self.assertIn('"sphinx.sqlite"', args[2])
            return self.sqlite_label
        if op == "volume":
            self.assertEqual(args[-1], "project-c-dev-sqlite")
            if args[0] == "create":
                self.assertEqual(args[1:-1], ("--driver", "local", "--label", "project-c.dev.sqlite=1"))
                return args[-1]
            self.assertEqual(args[:2], ("inspect", "--format"))
            for field in (".Driver", ".Scope", ".Options", "project-c.dev.sqlite"):
                self.assertIn(field, args[2])
            return self.volume
        if op == "run":
            name = args[args.index("--name") + 1]
            self.launches[name] = args
            self.assertNotIn(name, self.state)
            self.state[name] = args[-1]
        elif op == "rm":
            self.state.pop(args[-1])
        elif op == "rename":
            src, dst = args
            self.assertNotIn(dst, self.state)
            self.state[dst] = self.state.pop(src)
        elif op == "start":
            self.started.add(self.state[args[-1]])
        elif op == "stop":
            self.assertIn(args[-1], self.state)
        else:
            raise AssertionError(op)
        return ""

    def test_release(self):
        release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "app", release.BACKUP: "original"})
        self.assertEqual(self.check.call_args_list, [unittest.mock.call(33123, SHA, sqlite=False, api=False, login=False),
                                                    unittest.mock.call(80, SHA, sqlite=False, api=False, login=False)])
        self.assertEqual(self.head.call_count, 2)
        self.cleanup.assert_called_once_with(SHA)

    def test_disabled_images_keep_the_previous_launch_settings(self):
        for self.sqlite_label in ("", '"0"', '"1 "', '"true"'):
            with self.subTest(label=self.sqlite_label):
                release.deploy(SHA)
                for args in self.launches.values():
                    self.assertEqual(args[args.index("--user") + 1], "node")
                    self.assertNotIn("--tmpfs", args)
                    self.assertNotIn("--mount", args)
                    self.assertNotIn("SPHINX_SQLITE_PATH", " ".join(args))
                self.assertFalse(any(c.args[0] == "volume" for c in self.docker.call_args_list))

    def test_sqlite_probe_is_isolated_and_only_live_receives_the_named_volume(self):
        self.sqlite_label = '"1"'
        release.deploy(SHA)
        self.assertEqual(self.check.call_args_list, [unittest.mock.call(33123, SHA, sqlite=True, api=False, login=False),
                                                    unittest.mock.call(80, SHA, sqlite=True, api=False, login=False)])
        probe, live = self.launches[release.PROBE], self.launches[release.LIVE]
        for args in (probe, live):
            self.assertEqual(args[args.index("--user") + 1], "1000:1000")
            self.assertIn("SPHINX_SQLITE_PATH=/var/lib/sphinx/sphinx.sqlite", args)
            self.assertNotIn("docker.sock", " ".join(args))
            self.assertIn("no-new-privileges", args)
            self.assertEqual(args[args.index("--cap-drop") + 1], "ALL")
        self.assertNotIn("--mount", probe)
        self.assertNotIn(release.SQLITE_VOLUME, " ".join(probe))
        tmpfs = probe[probe.index("--tmpfs") + 1]
        self.assertEqual(tmpfs.split(":")[0], "/var/lib/sphinx")
        for flag in ("uid=1000", "gid=1000", "mode=0700", "noexec", "nosuid", "nodev"):
            self.assertIn(flag, tmpfs.split(":")[1].split(","))
        self.assertNotIn("--tmpfs", live)
        self.assertEqual(live[live.index("--mount") + 1],
                         "type=volume,source=project-c-dev-sqlite,target=/var/lib/sphinx")
        self.assertEqual(self.state, {release.LIVE: "app", release.BACKUP: "original"})

    def test_failed_sqlite_probe_does_not_even_create_the_live_volume(self):
        self.sqlite_label = '"1"'
        self.check.side_effect = RuntimeError("bad sqlite probe")
        with self.assertRaisesRegex(RuntimeError, "sqlite probe"):
            release.deploy(SHA)
        self.assertFalse(any(c.args[0] == "volume" for c in self.docker.call_args_list))
        self.assertEqual(self.state, {release.LIVE: "original"})

    def test_refuses_conflicting_volumes_before_stopping_the_live_container(self):
        self.sqlite_label = '"1"'
        for self.volume in ('plugin:local:default:"1"', 'local:global:default:"1"',
                            'local:local:configured:"1"', 'local:local:default:', ''):
            with self.subTest(metadata=self.volume), self.assertRaisesRegex(ValueError, "volume"):
                release.deploy(SHA)
            self.assertEqual(self.state, {release.LIVE: "original"})
            self.assertNotIn(release.LIVE, self.launches)
            self.assertFalse(any(c.args[0] == "stop" for c in self.docker.call_args_list))

    def test_failed_live_sqlite_check_restores_previous_container_without_deleting_volume(self):
        self.sqlite_label = '"1"'
        self.check.side_effect = [None, RuntimeError("storage failed")]
        with self.assertRaisesRegex(RuntimeError, "storage failed"):
            release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "original"})
        self.assertEqual(self.started, {"original"})
        self.assertFalse(any(c.args[:2] == ("volume", "rm") for c in self.docker.call_args_list))

    def test_invalid_commit_is_rejected_before_accessing_docker(self):
        with self.assertRaises(ValueError):
            release.deploy("dev")
        self.docker.assert_not_called()
        self.fetch.assert_not_called()

    def test_branch_changed_while_preparing(self):
        self.head.side_effect = [None, ValueError("stale")]
        with self.assertRaisesRegex(ValueError, "stale"):
            release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "original"})

    def test_pull_failure_leaves_live_site_alone(self):
        self.fetch.side_effect = subprocess.CalledProcessError(1, "docker")
        with self.assertRaises(subprocess.CalledProcessError):
            release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "original"})

    def test_bad_probe_does_not_replace_site(self):
        self.check.side_effect = RuntimeError("bad probe")
        with self.assertRaisesRegex(RuntimeError, "bad probe"):
            release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "original"})

    def test_bad_live_site_rolls_back(self):
        self.check.side_effect = [None, RuntimeError("bad production")]
        with self.assertRaisesRegex(RuntimeError, "bad production"):
            release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "original"})
        self.assertEqual(self.started, {"original"})

    def test_retry_after_interrupted_release(self):
        self.state = {release.BACKUP: "original", release.PROBE: "broken"}
        release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "app", release.BACKUP: "original"})
        self.assertEqual(self.started, {"original"})

    def test_repeated_deploy_preserves_only_one_previous_container(self):
        release.deploy(SHA)
        self.fetch.return_value = ("new app", None)
        release.deploy("b" * 40)
        self.assertEqual(self.state, {release.LIVE: "new app", release.BACKUP: "app"})

    def use_api(self):
        self.has_env = True
        self.state[release.API_LIVE] = "original api"

    def test_api_is_ignored_until_the_host_is_configured(self):
        release.deploy(SHA)
        self.assertNotIn(release.API_LIVE, self.state)
        self.assertNotIn("PROCTORING=on", self.launches[release.LIVE])
        self.api_check.assert_not_called()

    def test_running_api_is_kept_when_the_build_has_no_api_image(self):
        self.use_api()
        self.fetch.return_value = ("app", None)
        release.deploy(SHA)
        self.assertEqual(self.state[release.API_LIVE], "original api")
        self.assertNotIn(release.API_LIVE, self.launches)

    def test_first_api_release_connects_the_web_container(self):
        self.has_env = True
        release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "app", release.BACKUP: "original",
                                      release.API_LIVE: "api"})
        self.assertIn(release.NETWORK, self.networks)
        probe, live = self.launches[release.API_PROBE], self.launches[release.API_LIVE]
        self.assertNotIn("--network-alias", probe)
        self.assertEqual(live[live.index("--network-alias") + 1], "api")
        for args in (probe, live):
            self.assertEqual(args[args.index("--env-file") + 1], "/etc/project-c/api.env")
            # Never reachable from outside the host.
            self.assertEqual(args[args.index("--publish") + 1], "127.0.0.1::4000")
            self.assertEqual(args[args.index("--cap-drop") + 1], "ALL")
            self.assertIn("--read-only", args)
        for name in (release.PROBE, release.LIVE):
            self.assertIn("PROCTORING=on", self.launches[name])
            self.assertNotIn("--env-file", self.launches[name])
        self.assertEqual(self.check.call_args, unittest.mock.call(80, SHA, sqlite=False, api=True, login=False))

    def test_login_uses_postgres_instead_of_the_sqlite_volume(self):
        self.has_env = self.has_web_env = True
        self.sqlite_label = '"1"'
        release.deploy(SHA)
        for name in (release.PROBE, release.LIVE):
            args = self.launches[name]
            self.assertEqual(args[args.index("--env-file") + 1], "/etc/project-c/web.env")
            self.assertIn("API_ORIGIN=http://api:4000", args)
            self.assertNotIn("SPHINX_SQLITE_PATH", " ".join(args))
            self.assertNotIn(release.SQLITE_VOLUME, " ".join(args))
        self.assertIn("WEB_ORIGIN=http://web-test:3000", self.launches[release.API_LIVE])
        self.assertEqual(self.check.call_args,
                         unittest.mock.call(80, SHA, sqlite=False, api=True, login=True))

    def test_bad_api_probe_changes_nothing(self):
        self.use_api()
        self.api_check.side_effect = RuntimeError("bad api probe")
        with self.assertRaisesRegex(RuntimeError, "bad api probe"):
            release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "original", release.API_LIVE: "original api"})
        self.assertEqual(self.started, set())
        self.assertNotIn(release.PROBE, self.launches)

    def test_bad_live_api_rolls_back_without_touching_the_site(self):
        self.use_api()
        self.api_check.side_effect = [None, RuntimeError("bad api")]
        with self.assertRaisesRegex(RuntimeError, "bad api"):
            release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "original", release.API_LIVE: "original api"})
        self.assertEqual(self.started, {"original api"})

    def test_bad_site_rolls_back_the_api_too(self):
        self.use_api()
        self.check.side_effect = [None, RuntimeError("bad production")]
        with self.assertRaisesRegex(RuntimeError, "bad production"):
            release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "original", release.API_LIVE: "original api"})
        self.assertEqual(self.started, {"original", "original api"})

    def test_failed_first_release_leaves_no_api_behind(self):
        self.has_env = True
        self.check.side_effect = RuntimeError("bad probe")
        with self.assertRaisesRegex(RuntimeError, "bad probe"):
            release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "original"})

    def test_retry_after_the_api_swap_was_interrupted(self):
        self.has_env = True
        self.state = {release.LIVE: "original", release.API_BACKUP: "original api",
                      release.API_PROBE: "broken"}
        release.deploy(SHA)
        self.assertEqual(self.state, {release.LIVE: "app", release.BACKUP: "original",
                                      release.API_LIVE: "api", release.API_BACKUP: "original api"})


class ReadinessTest(unittest.TestCase):
    @patch("release.time.sleep")
    @patch("release.time.monotonic", side_effect=[0, 20])
    @patch("release.read_url")
    def test_broken_login_settings_fail_the_check(self, read, *_):
        read.side_effect = [SHA.encode(), b"ok", b"home", OSError("404")]
        with self.assertRaisesRegex(RuntimeError, "HTTP checks failed"):
            release.wait_ready(80, SHA, login=True)
        read.side_effect = [SHA.encode(), b"ok", b"home", b'{"keys":[{"kty":"EC"']
        with patch("release.time.monotonic", return_value=0):
            release.wait_ready(80, SHA, login=True)

    @patch("release.read_url")
    def test_storage_readiness_only_for_opt_in_images(self, read):
        for sqlite in (False, True):
            with self.subTest(sqlite=sqlite):
                read.reset_mock()
                read.side_effect = [SHA.encode(), b"ok", b"home", b"ok"]
                release.wait_ready(80, SHA, sqlite=sqlite)
                paths = [c.args[1] for c in read.call_args_list]
                expected = ["/version.txt", "/health.txt", "/"]
                if sqlite:
                    expected.append("/api/storage/health")
                self.assertEqual(paths, expected)

    @patch("release.read_url")
    def test_web_must_reach_the_api(self, read):
        for body in (release.API_OK, b"Internal Server Error"):
            with self.subTest(body=body):
                read.side_effect = [SHA.encode(), b"ok", b"home", body]
                with patch("release.time.monotonic", side_effect=[0, 17]):
                    if body == release.API_OK:
                        release.wait_ready(80, SHA, api=True)
                    else:
                        with self.assertRaisesRegex(RuntimeError, "HTTP checks failed"):
                            release.wait_ready(80, SHA, api=True)

    @patch("release.urlopen")
    def test_storage_requires_exact_ok_and_no_redirect(self, open_url):
        endpoint = "http://127.0.0.1:80/api/storage/health"
        response = open_url.return_value.__enter__.return_value
        response.status = 200
        for payload, target in ((b"ok", endpoint), (b"ok\n", endpoint), (b"ok trailing", endpoint),
                                (b"ok", endpoint + "/"), (b"", endpoint)):
            with self.subTest(payload=payload, target=target):
                response.geturl.return_value = target
                response.read.side_effect = [SHA.encode() + b"\n", b"ok\n", b"home", payload]
                with patch("release.time.monotonic", side_effect=[0, 17]):
                    if payload == b"ok" and target == endpoint:
                        release.wait_ready(80, SHA, sqlite=True)
                    else:
                        with self.assertRaisesRegex(RuntimeError, "HTTP checks failed"):
                            release.wait_ready(80, SHA, sqlite=True)
                if target == endpoint:
                    self.assertEqual(response.read.call_args, unittest.mock.call(3))


if __name__ == "__main__":
    unittest.main()
