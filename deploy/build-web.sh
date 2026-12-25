#!/bin/bash
# CI builds on Linux so Next.js includes platform-specific dependencies for EC2.
set -euo pipefail
[[ "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ ]]
image="project-c-dev-web:$GITHUB_SHA"
test -s apps/web/.next/standalone/apps/web/server.js
mkdir -p apps/web/public
docker build --provenance=false --build-arg "REVISION=$GITHUB_SHA" --tag "$image" apps/web
container=$(docker run -d --user node --cap-drop=ALL --security-opt no-new-privileges \
  --memory 320m -e NODE_OPTIONS=--max-old-space-size=192 -p 127.0.0.1::3000 "$image")
trap 'docker rm -f "$container" >/dev/null' EXIT
base="http://$(docker port "$container" 3000/tcp)"
# Docker can reset the connection before the Node.js process has started listening.
if ! curl -fsS --max-time 5 --retry 16 --retry-all-errors --retry-delay 1 --retry-max-time 25 \
  "$base/" -o "$RUNNER_TEMP/web.html"; then
  docker logs --tail 20 "$container"
  exit 1
fi
test -s "$RUNNER_TEMP/web.html"
test "$(curl -fsS --max-time 5 "$base/version.txt")" = "$GITHUB_SHA"
test "$(curl -fsS --max-time 5 "$base/health.txt")" = ok
asset=$(grep -oE '/_next/static/[^"<> ]+\.css' "$RUNNER_TEMP/web.html" | sed -n '1p')
test -n "$asset"
curl -fsS --max-time 5 "$base$asset" -o "$RUNNER_TEMP/web.css"
test -s "$RUNNER_TEMP/web.css"
