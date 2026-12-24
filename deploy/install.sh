#!/bin/bash
# Run this trusted script as root from a reviewed local copy on the test EC2.
set -euo pipefail
cd "$(dirname "$0")"
test "$(id -u)" = 0
test -f sync.py
test -f /opt/web-test/health.txt
test -f /opt/web-test/index.html
test ! -L /opt/web-test
test "$(docker inspect web-test --format '{{range .Mounts}}{{if eq .Destination "/usr/share/nginx/html"}}{{.Source}}{{end}}{{end}}')" = /opt/web-test
if ! id projectc-web >/dev/null 2>&1; then
  useradd --system --user-group --no-create-home --shell /sbin/nologin projectc-web
fi
install -d -m 0755 /usr/local/lib/project-c
if [ ! -e /usr/local/lib/project-c/pre-deploy.html ]; then
  install -m 0644 /opt/web-test/index.html /usr/local/lib/project-c/pre-deploy.html
fi
install -m 0644 sync.py /usr/local/lib/project-c/release.py
chgrp projectc-web /opt/web-test
chmod 0775 /opt/web-test
cat >/etc/systemd/system/project-c-release@.service <<'UNIT'
[Unit]
Description=Publish verified project-c dev static files
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
User=projectc-web
Group=projectc-web
ExecStart=/usr/bin/flock --wait 70 /opt/web-test /usr/bin/python3 -I /usr/local/lib/project-c/release.py --deploy %i
TimeoutStartSec=165
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=/opt/web-test
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectControlGroups=yes
ProtectKernelModules=yes
RestrictSUIDSGID=yes
CapabilityBoundingSet=
IPAddressDeny=169.254.169.254/32
IPAddressDeny=fd00:ec2::254/128
MemoryMax=192M
UNIT
systemctl daemon-reload
systemd-analyze verify project-c-release@0000000000000000000000000000000000000000.service
