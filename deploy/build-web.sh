#!/bin/bash
# CI builds on Linux so Next.js includes platform-specific dependencies for EC2.
set -euo pipefail
[[ "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ ]]
image="project-c-dev-web:$GITHUB_SHA"
test -s apps/web/.next/standalone/apps/web/server.js
mkdir -p apps/web/public
docker build --provenance=false --build-arg "REVISION=$GITHUB_SHA" --tag "$image" apps/web
volume=$(docker volume create)
container=""
cleanup_sqlite_test() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null; fi
  docker volume rm "$volume" >/dev/null
}
trap cleanup_sqlite_test EXIT
container=$(docker run -d --user node --cap-drop=ALL --security-opt no-new-privileges \
  --mount "type=volume,source=$volume,target=/var/lib/sphinx" \
  --env SPHINX_SQLITE_PATH=/var/lib/sphinx/sphinx.sqlite \
  --memory 320m -e NODE_OPTIONS=--max-old-space-size=192 -p 127.0.0.1::3000 "$image")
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

# The disposable runner volume must outlive the web container.
test "$(curl -fsS --max-time 5 "$base/api/storage/health")" = ok
docker rm -f "$container" >/dev/null
container=""
docker run --rm --network none --user node --cap-drop=ALL --security-opt no-new-privileges \
  --mount "type=volume,source=$volume,target=/var/lib/sphinx" \
  "$image" node -e '
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync("/var/lib/sphinx/sphinx.sqlite", { readOnly: true });
    for (const name of ["identity_users", "identity_sessions", "attempt_snapshots"]) {
      db.prepare("SELECT 1 FROM " + name + " LIMIT 1").get();
    }
    db.close();
  '
