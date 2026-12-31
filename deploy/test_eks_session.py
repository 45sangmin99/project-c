"""Exercise the Ubuntu deployment entry point without AWS, Kubernetes or Docker."""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


@unittest.skipUnless(sys.platform.startswith("linux"), "release uses Linux process groups")
class SessionTest(unittest.TestCase):
    def run_job(self, session, result):
        script = Path(__file__).with_name("eks-release.sh").resolve()
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            for name, command in {
                "aws": """
case "$1 $2" in
  "ecr describe-images") printf 'sha256:%064d\\n' 0 ;;
  "ssm start-session")
    echo "Starting session with SessionId: $FAKE_SESSION"
    touch connected
    exec sleep 15 ;;
  "ssm terminate-session") echo "$3 $4" >> terminated ;;
  "eks update-kubeconfig"|"ecr get-login-password") ;;
  *) exit 5 ;;
esac""",
                "kubectl": """
case "$*" in
  *clusters*name*) echo "arn:aws:eks:$AWS_REGION:$ACCOUNT:cluster/sphinx-dev" ;;
  *clusters*server*) echo "https://dev.ap-northeast-2.eks.amazonaws.com" ;;
  *get*deployment/web*) for i in {1..50}; do test -f connected && exit 0; sleep 0.02; done; exit 1 ;;
esac""",
                "docker": "exit 0",
                "python3": 'exit "$FAKE_RESULT"',
            }.items():
                binary = work / name
                binary.write_text("#!/bin/bash\nset -eu\n" + command + "\n")
                binary.chmod(0o700)
            job = subprocess.run(
                ["bash", str(script)], cwd=work, capture_output=True, timeout=12, text=True,
                env={
                    "PATH": directory + ":/usr/bin:/bin", "RUNNER_TEMP": directory,
                    "GITHUB_REPOSITORY": "45sangmin99/project-c", "GITHUB_REF": "refs/heads/dev",
                    "GITHUB_EVENT_NAME": "push", "GITHUB_SHA": "a" * 40,
                    "GITHUB_RUN_ID": "123", "GITHUB_RUN_ATTEMPT": "2",
                    "GITHUB_STEP_SUMMARY": str(work / "summary"),
                    "AWS_REGION": "ap-northeast-2", "INSTANCE_ID": "i-" + "a" * 17,
                    "ACCOUNT": "111111111111", "FAKE_SESSION": session, "FAKE_RESULT": str(result),
                },
            )
            self.assertEqual(job.returncode, result, job.stderr)
            self.assertNotIn(session, job.stdout + job.stderr)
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
