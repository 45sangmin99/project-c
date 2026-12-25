# Build from apps/web after npm run build:apps on Linux x86_64.
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --chown=node:node .next/standalone/ ./
WORKDIR /app/apps/web
COPY --chown=node:node .next/static/ ./.next/static/
COPY --chown=node:node public/ ./public/
ARG REVISION
RUN test -f server.js && test -n "$REVISION" && printf '%s\n' "$REVISION" > public/version.txt && printf 'ok\n' > public/health.txt
LABEL org.opencontainers.image.revision=$REVISION
USER node
EXPOSE 3000
CMD ["node", "server.js"]
