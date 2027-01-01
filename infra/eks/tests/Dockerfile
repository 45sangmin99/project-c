FROM sphinx-eks-gateway:check AS gateway
FROM sphinx-eks-sidecar:check AS sidecar
FROM sphinx-eks-runner:check
COPY --from=gateway /opt/desktop/workspace/ /opt/desktop/workspace/
COPY --from=sidecar /opt/desktop/workspace/ /opt/desktop/workspace/
COPY --chmod=0555 cli-double.mjs /opt/cli/bin/agy
COPY --chmod=0555 native-double.mjs /opt/cli/bin/codex
COPY --chmod=0555 native-double.mjs /opt/cli/bin/claude
RUN sed -i 's/\r$//' /opt/cli/bin/codex /opt/cli/bin/claude && node workspace/install-native-hooks.mjs
COPY workspace-check.mjs /opt/desktop/
RUN sed -i 's/\r$//' /opt/cli/bin/agy
ENTRYPOINT ["node","workspace-check.mjs"]
