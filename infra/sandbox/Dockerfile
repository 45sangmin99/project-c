FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git python3 make g++ \
    && rm -rf /var/lib/apt/lists/* \
    && npm install -g @openai/codex \
    && install -d -o node -g node /workspace
USER node
WORKDIR /workspace
RUN node --version && npm --version && codex --version
CMD ["sleep", "infinity"]
