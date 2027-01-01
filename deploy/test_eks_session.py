"""Exercise the Ubuntu deployment entry point without AWS, Kubernetes or Docker."""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


@unittest.skipUnless(sys.platform.startswith("linux"), "release uses Linux process groups")
class SessionTest(unittest.TestCase):
    def run_job(self, session, result, target="dev", off=False):
        script = Path(__file__).with_name("eks-release.sh").resolve()
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            for name, command in {
                "aws": """
case "$1 $2" in
  "ecr describe-images") printf 'sha256:%064d\\n' 0 ;;
  "s3api put-object") echo '"00000000000000000000000000000000"' ;;
  "s3api delete-object") touch unlocked ;;
  "ssm get-parameter")
    if [[ "$OFF" == yes ]]; then echo '(ParameterNotFound)' >&2; exit 254; fi
    echo '{}' ;;
  "eks describe-cluster") echo sphinx-prod-live-0123456789 ;;
  "ssm start-session")
    [[ "$4" == "i-aaaaaaaaaaaaaaaaa" ]]
    echo "Starting session with SessionId: $FAKE_SESSION"
    touch connected
    exec sleep 15 ;;
  "ssm terminate-session") echo "$3 $4" >> terminated ;;
  "eks update-kubeconfig"|"ecr get-login-password") ;;
  *) exit 5 ;;
esac""",
                "kubectl": """
case "$*" in
  *clusters*name*) echo "arn:aws:eks:$AWS_REGION:$ACCOUNT:cluster/sphinx-$TARGET" ;;
  *clusters*server*) echo "https://dev.ap-northeast-2.eks.amazonaws.com" ;;
  *get*deployment/web*) for i in {1..50}; do test -f connected && exit 0; sleep 0.02; done; exit 1 ;;
esac""",
                "docker": "exit 0",
                "jq": """
case "$2" in
  .instance) echo i-aaaaaaaaaaaaaaaaa ;;
  .runtime) echo sphinx-prod-live-0123456789 ;;
  .origin) echo https://practice.example.com ;;
  *) exit 1 ;;
esac""",
                "python3": 'exit "$FAKE_RESULT"',
            }.items():
                binary = work / name
                binary.write_text("#!/bin/bash\nset -eu\n" + command + "\n")
                binary.chmod(0o700)
            job = subprocess.run(
                ["bash", str(script)], cwd=work, capture_output=True, timeout=12, text=True,
                env={
                    "PATH": directory + ":/usr/bin:/bin", "RUNNER_TEMP": directory,
                    "GITHUB_REPOSITORY": "45sangmin99/project-c", "GITHUB_REF": "refs/heads/" + ("main" if target == "prod" else "dev"),
                    "GITHUB_EVENT_NAME": "push", "GITHUB_SHA": "a" * 40,
                    "GITHUB_RUN_ID": "123", "GITHUB_RUN_ATTEMPT": "2",
                    "GITHUB_STEP_SUMMARY": str(work / "summary"),
                    "AWS_REGION": "ap-northeast-2", "INSTANCE_ID": "i-" + "a" * 17,
                    "ACCOUNT": "111111111111", "FAKE_SESSION": session, "FAKE_RESULT": str(result),
                    "TARGET": target, "OFF": "yes" if off else "no",
                },
            )
            self.assertEqual(job.returncode, result, job.stderr)
            self.assertNotIn(session, job.stdout + job.stderr)
            if target == "prod":
                self.assertTrue((work / "unlocked").exists())
                self.assertEqual((work / "connected").exists(), not off)
                if off:
                    self.assertIn("without starting any servers", (work / "summary").read_text())
            closed = work / "terminated"
            return closed.read_text().splitlines() if closed.exists() else []

    def test_success_and_failure_close_their_own_connection(self):
        session = "dev-images-123-2-" + "a" * 26
        for status in (0, 7):
            with self.subTest(status=status):
                self.assertEqual(self.run_job(session, status), ["--session-id " + session])

    def test_another_run_or_attempt_cannot_be_terminated(self):
        for session in ("dev-images-124-2-abcdef", "dev-images-123-1-abcdef", "invalid --debug"):
            with self.subTest(session=session):
                self.assertEqual(self.run_job(session, 0), [])

    def test_main_never_wakes_a_stopped_cluster(self):
        self.assertEqual(self.run_job("prod-images-123-2-abcdef", 0, target="prod", off=True), [])

    def test_main_closes_the_tunnel_and_releases_its_lock(self):
        session = "prod-images-123-2-" + "c" * 26
        for status in (0, 7):
            with self.subTest(status=status):
                self.assertEqual(self.run_job(session, status, target="prod"), ["--session-id " + session])
