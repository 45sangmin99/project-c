#!/usr/bin/env bash
# 실제 Gateway, Runner, Sidecar, Pi를 컨테이너 하나에서 켜고 응시 API와 모델만 대신한다.
# 다른 터미널에서 npm run dev:web을 켜고 http://localhost:3000/prototype/studio 를 연다.
set -euo pipefail
cd "$(dirname "$0")/../../../.."
agent=infra/desktop-agent
port="${STUDIO_PORT:-4000}"
docker build -q -t sphinx-local-studio -f "$agent/testing/local/Dockerfile" "$agent" >/dev/null
# 계약(zod)은 웹과 같은 것을 쓴다. npm run prepare로 만든 dist가 있어야 한다.
exec docker run --rm --init --name "sphinx-local-studio-$port" --memory 1g --pids-limit 256 \
  -p "127.0.0.1:$port:4000" \
  -v "$PWD/$agent/workspace:/opt/desktop/workspace:ro" \
  -v "$PWD/$agent/testing:/opt/desktop/testing:ro" \
  -v "$PWD/packages/contracts:/opt/desktop/node_modules/@project-c/contracts:ro" \
  -v "$PWD/node_modules/zod:/opt/desktop/node_modules/zod:ro" \
  ${STUDIO_SECONDS:+-e "STUDIO_SECONDS=$STUDIO_SECONDS"} ${STAFF:+-e "STAFF=$STAFF"} ${PREVIEW:+-e "PREVIEW=$PREVIEW"} -e "PUBLIC_PORT=$port" \
  ${STUDIO_MODEL_URL:+-e "STUDIO_MODEL_URL=$STUDIO_MODEL_URL" -e STUDIO_MODEL_KEY -e "STUDIO_MODEL=${STUDIO_MODEL:?}"} \
  sphinx-local-studio
