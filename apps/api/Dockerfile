# 저장소 루트에서 npm run build:apps 다음에 만든다. docker build -f apps/api/Dockerfile .
FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit -w @project-c/api
COPY apps/api/scripts/install-tokenizer.mjs apps/api/scripts/
RUN npm run tokenizer:install -w @project-c/api

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=4000 MODELS_DIR=/var/lib/project-c/models
# RDS의 인증서를 확인할 때 쓴다. DATABASE_URL에 sslmode=verify-full&sslrootcert=/etc/ssl/rds.pem을 넣는다.
ADD https://truststore.pki.rds.amazonaws.com/ap-northeast-2/ap-northeast-2-bundle.pem /etc/ssl/rds.pem
RUN chmod 0644 /etc/ssl/rds.pem
COPY --from=dependencies /app/ ./
COPY packages/contracts/dist/ packages/contracts/dist/
COPY packages/database/dist/ packages/database/dist/
COPY packages/database/migrations/ packages/database/migrations/
COPY apps/api/dist/ apps/api/dist/
RUN install -d -o 1000 -g 1000 -m 0700 /var/lib/project-c/models
ARG REVISION
RUN test -n "$REVISION" && test -s /etc/ssl/rds.pem && test -f apps/api/dist/main.js
LABEL org.opencontainers.image.revision=$REVISION
USER 1000:1000
# 실제 API의 경로와 실행 권한으로 사전을 읽고 토큰을 세지 못하면 배포를 중단한다.
RUN node --input-type=module -e "import { countAttachmentTokens } from './apps/api/dist/workspaces/attachment-tokens.js'; if (!(countAttachmentTokens([{ text: '물류센터 A 120건' }]) > 0)) process.exit(1)"
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
