#!/usr/bin/env bash
# Compare both runners on the same Linux host. No registry pushes or AWS credentials.
set -euo pipefail
context=infra/desktop-agent
build() {
  docker build --target "$1" -f "$2" -t "sphinx-eks-$3:check" "$context"
}
for target in gateway sidecar runner; do
  build "$target" "$context/Dockerfile.workspace" "$target"
done
docker run --rm --network none --entrypoint /bin/sh sphinx-eks-runner:check -ec '
  for bin in git curl unzip jq sqlite3 gcc g++ make javac kotlinc gradle mvn tsc tsx; do
    command -v "$bin" >/dev/null
  done
  node -e "require(\"node-pty\"); require(\"ws\")"
  /opt/python/bin/python -c "import pandas, numpy, requests, pytest, fastapi, uvicorn, matplotlib, openpyxl, PIL"
'
docker build -t sphinx-eks-compat:check infra/eks/tests
for provider in raon antigravity codex claude; do
  docker run --rm --init --network none --pids-limit 192 --memory 1g sphinx-eks-compat:check "$provider"
done
# Pi 시범 이미지는 실제 Pi와 가짜 게이트웨이로 확인한다.
build pi-runner "$context/Dockerfile.workspace" pi-runner
docker build --build-context "testing=$context/testing" -t sphinx-eks-pi:check \
  -f infra/eks/tests/Dockerfile.pi infra/eks/tests
docker run --rm --init --network none --pids-limit 192 --memory 1g sphinx-eks-pi:check pi

# Count shared layers once, with identical compression for both archives.
if git cat-file -e "HEAD^1:$context/Dockerfile.workspace"; then
  git show "HEAD^1:$context/Dockerfile.workspace" | build runner - previous
  for target in previous runner; do
    bytes=$(docker image save sphinx-eks-gateway:check sphinx-eks-sidecar:check \
      "sphinx-eks-$target:check" | gzip -1 | wc -c)
    printf 'Combined workspace archive (%s): %s bytes\n' "$target" "$bytes"
  done
fi
