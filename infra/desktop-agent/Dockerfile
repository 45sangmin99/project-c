# syntax=docker/dockerfile:1
ARG NODE_IMAGE=node:24-bookworm
ARG GATEWAY_IMAGE=node:24-bookworm-slim
ARG CLI_IMAGE=scratch

FROM ${NODE_IMAGE} AS deps
WORKDIR /opt/desktop
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-fund --no-audit && \
    node -e "require('node-pty'); require('ws'); require('redis')"

FROM ${NODE_IMAGE} AS runner
RUN groupadd -g 10000 sphinx && \
    install -d -o 10001 -g 10000 -m 0750 /workspace && \
    install -d -o 1000 -g 10000 -m 0750 /run/sphinx && \
    chmod 0700 /home/node
WORKDIR /opt/desktop
COPY --from=deps /opt/desktop/node_modules/node-pty ./node_modules/node-pty
COPY --from=deps /opt/desktop/node_modules/node-addon-api ./node_modules/node-addon-api
COPY --from=deps /opt/desktop/node_modules/ws ./node_modules/ws
COPY runner.mjs protocol.mjs ./
USER 1000:10000
ENTRYPOINT ["node", "runner.mjs"]

# Optional private, operator-supplied image. Never downloads, uploads or
# redistributes provider executables as part of the default gateway build.
FROM ${CLI_IMAGE} AS tools
FROM runner AS runner-pinned
ARG CLI_IMAGE
RUN printf '%s\n' "$CLI_IMAGE" | grep -Eq '@sha256:[0-9a-f]{64}$'
COPY --from=tools --chown=0:0 /opt/cli /opt/cli
RUN test -x /opt/cli/bin/codex || test -x /opt/cli/bin/claude || test -x /opt/cli/bin/agy

FROM ${GATEWAY_IMAGE} AS relay
WORKDIR /opt/desktop
COPY --from=deps /opt/desktop/node_modules/ws ./node_modules/ws
COPY --from=deps /opt/desktop/node_modules/redis ./node_modules/redis
COPY --from=deps /opt/desktop/node_modules/@redis ./node_modules/@redis
COPY relay-main.mjs relay-metrics.mjs relay.mjs relay-registry.mjs relay-wire.mjs protocol.mjs ./
USER 1000:1000
EXPOSE 8444 8443 9443
ENTRYPOINT ["node", "relay-main.mjs"]

FROM ${GATEWAY_IMAGE} AS gateway
RUN groupadd -g 10000 sphinx && useradd -u 10001 -g 10000 -M gateway && \
    install -d -o 10001 -g 10000 -m 0750 /workspace && \
    install -d -o 1000 -g 10000 -m 0750 /run/sphinx
WORKDIR /opt/desktop
COPY --from=deps /opt/desktop/node_modules/ws ./node_modules/ws
COPY gateway.mjs protocol.mjs ticket.mjs files.mjs reverse-agent.mjs relay-wire.mjs ./
USER 10001:10000
EXPOSE 8787
ENTRYPOINT ["node", "gateway.mjs"]
