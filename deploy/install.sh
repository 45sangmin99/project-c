#!/bin/bash
# Run once from a reviewed copy on the Amazon Linux test host.
set -euo pipefail
cd "$(dirname "$0")"
test "$(id -u)" = 0
for tool in docker python3 aws openssl flock curl; do command -v "$tool" >/dev/null; done
docker inspect web-test >/dev/null
test "$(uname -m)" = x86_64
umask 077
install -d -m 0700 /etc/project-c
pushd /etc/project-c >/dev/null
if [ ! -e recipient.key ] && [ ! -e recipient.crt ]; then
  openssl req -x509 -newkey rsa:3072 -noenc -days 1825 -subj /CN=project-c-dev-artifacts -keyout recipient.key -out recipient.crt 2>/dev/null
fi
test -s recipient.key
openssl x509 -in recipient.crt -noout -checkend 86400
popd >/dev/null
install -d -m 0755 /usr/local/lib/project-c/web
install -m 0644 release.py image.py /usr/local/lib/project-c/web/
install -m 0644 project-c-web@.service /etc/systemd/system/
systemctl daemon-reload
systemd-analyze verify project-c-web@0000000000000000000000000000000000000000.service
echo 'Public certificate for the GitHub Actions variable PROJECT_C_DEV_RECIPIENT'
openssl x509 -in /etc/project-c/recipient.crt -outform DER | base64 -w0
echo
