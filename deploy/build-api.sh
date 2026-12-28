#!/bin/bash
# Build the API image from the repository root and test it against an empty PostgreSQL 17.
set -euo pipefail
[[ "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ ]]
image="project-c-dev-api:$GITHUB_SHA"
test -s apps/api/dist/main.js
docker build --provenance=false --build-arg "REVISION=$GITHUB_SHA" --tag "$image" --file apps/api/Dockerfile .

name="project-c-api-test-$$"
docker network create "$name" >/dev/null
cleanup() {
  docker rm -f -v "$name-db" "$name-api" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null
}
trap cleanup EXIT
docker run -d --name "$name-db" --network "$name" --network-alias db \
  -e POSTGRES_PASSWORD=test -e POSTGRES_DB=test postgres:17-alpine >/dev/null
until docker exec "$name-db" pg_isready -q -h 127.0.0.1; do sleep 0.5; done

run=(--network "$name" --read-only --cap-drop=ALL --security-opt no-new-privileges
  -e DATABASE_URL=postgres://postgres:test@db:5432/test)
docker run -d --name "$name-api" "${run[@]}" --memory 320m \
  --tmpfs /var/lib/project-c/models:rw,noexec,nosuid,nodev,size=64m,uid=1000,gid=1000,mode=0700 \
  -e S3_BUCKET=test -e AWS_REGION=ap-northeast-2 -e REVIEWER_PASSWORD=test \
  -p 127.0.0.1::4000 "$image" >/dev/null
base="http://$(docker port "$name-api" 4000/tcp)"
if ! curl -fsS --max-time 5 --retry 16 --retry-all-errors --retry-delay 1 --retry-max-time 25 "$base/api/health"; then
  docker logs --tail 20 "$name-api"
  exit 1
fi
# An unmigrated database must not count as ready.
test "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "$base/api/health/ready")" = 503
docker run --rm "${run[@]}" "$image" node packages/database/dist/migrate.js
test "$(curl -fsS --max-time 5 "$base/api/health/ready")" = '{"service":"api","status":"ok"}'
