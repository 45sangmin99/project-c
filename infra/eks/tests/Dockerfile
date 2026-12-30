FROM sphinx-eks-gateway:check AS gateway
FROM sphinx-eks-sidecar:check AS sidecar
FROM sphinx-eks-runner:check
COPY --from=gateway /opt/desktop/workspace/ /opt/desktop/workspace/
COPY --from=sidecar /opt/desktop/workspace/ /opt/desktop/workspace/
COPY --chmod=0555 cli-double.mjs /opt/cli/bin/agy
COPY workspace-check.mjs /opt/desktop/
RUN sed -i 's/\r$//' /opt/cli/bin/agy
ENTRYPOINT ["node","workspace-check.mjs"]
