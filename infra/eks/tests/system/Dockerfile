# Local integration test only. Build from a source-only Git archive.
ARG BASE_IMAGE=node:24-bookworm
FROM ${BASE_IMAGE}
WORKDIR /app
COPY package*.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN if [ ! -d /app/node_modules ]; then npm ci --ignore-scripts --no-audit --no-fund; fi
COPY infra/desktop-agent/workspace/privacy.mjs infra/desktop-agent/workspace/evidence.mjs infra/desktop-agent/workspace/
COPY packages/contracts packages/contracts
COPY packages/database packages/database
COPY apps/api apps/api
COPY tsconfig*.json ./
RUN npm run build -w @project-c/contracts && npm run build -w @project-c/database && npm run build -w @project-c/api
ENTRYPOINT ["node"]
