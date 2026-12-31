#!/usr/bin/env bash
# Run from a clean Linux checkout, on a local Docker daemon, after building the three check images.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
test -z "$(git status --porcelain -- infra/eks apps/api packages)" || {
  echo 'Run from the exact committed tree to keep the sidecar and server versions aligned.' >&2
  exit 1
}
project=sphinx-offline-$(date +%s)-$$
compose=(docker compose -p "$project" -f infra/eks/tests/system/compose.yaml)
test -z "$(docker ps -aq --filter label=com.docker.compose.project="$project")"
for role in gateway runner sidecar compat; do docker image inspect "sphinx-eks-$role:check" >/dev/null; done
git archive --format=tar HEAD -- package.json package-lock.json tsconfig.base.json apps/api apps/web/package.json packages infra/desktop-agent/workspace/privacy.mjs infra/desktop-agent/workspace/evidence.mjs infra/eks/tests/system/Dockerfile |
  docker build -t sphinx-eks-system:check -f infra/eks/tests/system/Dockerfile -
trap '"${compose[@]}" down --volumes --timeout 10' EXIT
"${compose[@]}" up -d --wait --wait-timeout 300 postgres storage cache
"${compose[@]}" run --rm -T migrate
"${compose[@]}" exec -T postgres psql -U sphinx_dev_migrate -d sphinx_dev -Xq \
  -f /testsql/grants.sql -f /testsql/operations.sql -f /testsql/verify.sql
"${compose[@]}" up -d --no-build gateway runner sidecar edge
result=$(docker wait "$("${compose[@]}" ps -aq edge)")
"${compose[@]}" logs --no-log-prefix --no-color edge
test "$result" = 0
