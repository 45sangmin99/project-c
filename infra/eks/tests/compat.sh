#!/usr/bin/env bash
# Local Linux checks only. No provider credentials, host mounts or daemon changes.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -f "$tmp/gvisor.tar.bz2" && rmdir "$tmp"' EXIT
release=$(node -p "require('./fixture.json').pool.gvisorRelease.slice(8)")
sha=$(node -p "require('./fixture.json').pool.gvisorSha512")
curl --fail --silent --show-error -L --retry 3 -o "$tmp/gvisor.tar.bz2" \
  "https://storage.googleapis.com/gvisor/releases/release/$release/x86_64/gvisor.tar.bz2"
echo "$sha  $tmp/gvisor.tar.bz2" | sha512sum -c -
for target in gateway runner sidecar; do
  docker build --target "$target" -t "sphinx-eks-$target:check" \
    -f ../../desktop-agent/Dockerfile.workspace ../../desktop-agent
done
docker build -t sphinx-eks-compat:check .
docker build -t sphinx-eks-compat-sc:check -f Dockerfile.runsc "$tmp"
for provider in raon antigravity codex claude; do
  docker run --rm --init --network none --pids-limit 192 --memory 1g \
    sphinx-eks-compat:check "$provider"
  # Nested rootless systrap needs user namespaces. Only the outer, offline test
  # process gets this seccomp setting. Pods in the chart use RuntimeDefault.
  docker run --rm --network none --user 11001:12000 --cap-drop ALL \
    --security-opt no-new-privileges --security-opt seccomp=unconfined \
    --tmpfs /home:uid=11001,gid=12000,mode=0755,size=64m \
    --pids-limit 192 --memory 1g sphinx-eks-compat-sc:check \
    /bin/sh -ec 'install -d -m 0700 -o 11000 -g 12000 /home/agent
                 install -d -m 0700 -o 11001 -g 12000 /home/candidate
                 exec node /opt/desktop/workspace-check.mjs "$1"' sh "$provider"
done
