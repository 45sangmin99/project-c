# Build from apps/web after npm run build:apps on Linux x86_64.
FROM node:24-bookworm-slim
WORKDIR /app
# RDS의 인증서를 확인할 때 쓴다. DATABASE_URL에 sslmode=verify-full&sslrootcert=/etc/ssl/rds.pem을 넣는다.
ADD https://truststore.pki.rds.amazonaws.com/ap-northeast-2/ap-northeast-2-bundle.pem /etc/ssl/rds.pem
RUN chmod 0644 /etc/ssl/rds.pem && test -s /etc/ssl/rds.pem
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --chown=node:node .next/standalone/ ./
WORKDIR /app/apps/web
COPY --chown=node:node .next/static/ ./.next/static/
COPY --chown=node:node public/ ./public/
ARG REVISION
RUN test -f server.js && test -n "$REVISION" && printf '%s\n' "$REVISION" > public/version.txt && printf 'ok\n' > public/health.txt
LABEL org.opencontainers.image.revision=$REVISION
# A fresh named volume inherits the non-root directory ownership.
RUN install -d -o 1000 -g 1000 -m 0700 /var/lib/sphinx && node -e "require('node:sqlite')"
LABEL sphinx.sqlite="1"
USER node
EXPOSE 3000
CMD ["node", "server.js"]
