import subprocess
import unittest
from unittest.mock import patch

import release

SHA = "a" * 40


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.state = {release.LIVE: "original"}
        self.started = set()
        self.head = self.mock("require_dev_head")
        self.fetch = self.mock("fetch_image", return_value="app")
        self.check = self.mock("wait_ready")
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
        if op == "run":
            name = args[args.index("--name") + 1]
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
        self.assertEqual(self.check.call_args_list, [unittest.mock.call(33123, SHA),
                                                    unittest.mock.call(80, SHA)])
        self.assertEqual(self.head.call_count, 2)
        self.cleanup.assert_called_once()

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
        self.fetch.return_value = "new app"
        release.deploy("b" * 40)
        self.assertEqual(self.state, {release.LIVE: "new app", release.BACKUP: "app"})


if __name__ == "__main__":
    unittest.main()
