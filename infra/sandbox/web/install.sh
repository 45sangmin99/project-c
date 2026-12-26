#!/usr/bin/env bash
# Only the administrator of the existing Ubuntu sandbox runs this file.
set -euo pipefail
umask 077
[[ $EUID == 0 && $(uname -s) == Linux && $1 =~ ^i-[a-f0-9]{17}$ ]] || exit 2
cd "$(dirname "$0")/../../.."
token=$(curl --noproxy '*' -fsS --max-time 3 -X PUT -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' http://169.254.169.254/latest/api/token)
metadata() {
  curl --noproxy '*' -fsS --max-time 3 -H "X-aws-ec2-metadata-token: $token" "http://169.254.169.254/latest/meta-data/$1"
}
[[ $(metadata instance-id) == "$1" && $(metadata instance-type) == m6i.large &&
   $(metadata placement/availability-zone) == ap-northeast-2a ]]
ip=$(metadata public-ipv4)
unset token
[[ "$ip" =~ ^[0-9.]+$ && "$ip" != 3.36.26.80 ]]
[[ $(docker info --format '{{.CgroupDriver}}') == systemd && -e /sys/fs/cgroup/cgroup.controllers ]]
if systemctl is-active --quiet sphinx.service || [[ -n $(docker ps -q) ]]; then
  echo 'Existing service or container detected. Drain it before installation.' >&2
  exit 1
fi
docker image inspect aiboj-workspace:team >/dev/null
live="/etc/letsencrypt/live/$ip"
openssl x509 -noout -checkend 21600 -in "$live/fullchain.pem"
openssl verify -CApath /etc/ssl/certs -verify_ip "$ip" -untrusted "$live/chain.pem" "$live/cert.pem"
install -d -m 0700 /etc/sphinx
install -m 0600 "$live/fullchain.pem" "$live/privkey.pem" /etc/sphinx/
printf 'SANDBOX_IP=%s\n' "$ip" >/etc/sphinx/pilot.conf
base=/opt/sphinx
install -d -m 0755 "$base" "$base/infra/sandbox/web" "$base/infra/sandbox/team" "$base/apps/web/public/problems"
for file in catalog.mjs files.mjs seed.cjs collect.cjs rooms.mjs main.mjs invite.mjs gateway.mjs; do
  install -m 0644 "infra/sandbox/web/$file" "$base/infra/sandbox/web/"
done
install -m 0644 infra/sandbox/team/problems.mjs "$base/infra/sandbox/team/"
src=apps/web/public/problems
for file in "$src/index.json" "$src"/*/manifest.json "$src"/*/files.json; do
  [[ -f "$file" && ! -L "$file" ]]
  install -D -m 0644 "$file" "$base/$file"
done
# Copy the Node runtime only, with no Docker socket or host mounts inside any IDE.
cid=$(docker create --network none --pull=never aiboj-workspace:team node --version)
trap 'docker rm "$cid" >/dev/null' EXIT
docker cp "$cid:/usr/local/bin/node" "$base/node"
chmod 0755 "$base/node"
"$base/node" -e 'if(process.versions.node.split(".")[0]!=="24")process.exit(1)'
install -m 0644 infra/sandbox/web/sphinx.{slice,service} /etc/systemd/system/
systemctl daemon-reload
systemctl start sphinx.service
curl --noproxy '*' -sS --retry 10 --retry-connrefused --retry-delay 1 --max-time 5 \
  --connect-to "$ip:443:127.0.0.1:443" -o /dev/null -w '%{http_code}' "https://$ip/" | grep -qx 401
echo 'Unauthenticated request rejected. The service is not enabled at boot.'
