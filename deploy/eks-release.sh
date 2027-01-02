#!/usr/bin/env bash
# Only the dev push job may publish. CI never needs the operator or database credentials.
set -euo pipefail
umask 077
test "$GITHUB_REPOSITORY" = 45sangmin99/project-c
test "$GITHUB_EVENT_NAME" = push
test "$GITHUB_REF" = refs/heads/dev
test "$AWS_REGION" = ap-northeast-2
[[ "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ && "$ACCOUNT" =~ ^[0-9]{12}$ && "$INSTANCE_ID" =~ ^i-[0-9a-f]{17}$ ]]
[[ "$GITHUB_RUN_ID" =~ ^[0-9]+$ && "$GITHUB_RUN_ATTEMPT" =~ ^[0-9]+$ ]]
registry="$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com"
repository=sphinx/dev-eks
export KUBECONFIG="$RUNNER_TEMP/kube-dev" DOCKER_CONFIG="$RUNNER_TEMP/docker-dev"
mkdir -p "$DOCKER_CONFIG"
tunnel=""
session_log="$RUNNER_TEMP/ssm-session.log"
end_session() {
  # The plugin prints the session ID once on startup. Never print its log or
  # select another job's session, including a previous attempt of the same run.
  local line session
  local pattern="^[[:space:]]*Starting session with SessionId: (dev-images-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-[a-zA-Z0-9-]{5,64})[[:space:]]*$"
  while IFS= read -r line; do
    if [[ "$line" =~ $pattern ]]; then
      session=${BASH_REMATCH[1]}
      timeout 20s aws ssm terminate-session --session-id "$session" >/dev/null 2>&1
      return $?
    fi
  done < "$session_log"
  return 1
}
cleanup() {
  if [[ -n "$tunnel" ]]; then
    # Killing the CLI alone leaves an active connection in Systems Manager.
    end_session || echo "::warning::Could not confirm closure of this dev delivery session"
    # The AWS CLI starts the plugin in its own child process.
    kill -TERM -- "-$tunnel" 2>/dev/null || true
    wait "$tunnel" 2>/dev/null || true
  fi
  docker logout "$registry" >/dev/null 2>&1 || true
}
trap cleanup EXIT
aws ecr get-login-password | docker login --username AWS --password-stdin "$registry"
roles=(api web)
if [[ "${PUBLISH_SIDECAR:-false}" == true ]]; then roles+=(sidecar); fi
for role in "${roles[@]}"; do
  tag="$role-dev-$GITHUB_SHA-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  dest="$registry/$repository:$tag"
  docker tag "project-c-dev-$role:$GITHUB_SHA" "$dest"
  docker push --quiet "$dest"
  digest=$(aws ecr describe-images --repository-name "$repository" --image-ids "imageTag=$tag" \
    --query 'imageDetails[0].imageDigest' --output text)
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
  export "${role^^}_DIGEST=$digest"
  if [[ "$role" == sidecar ]]; then
    echo "Verified sidecar image: $registry/$repository@$digest"
  fi
done

# Keep the cluster CA and original DNS name when dialing the local session endpoint.
aws eks update-kubeconfig --name sphinx-dev --alias sphinx-dev >/dev/null
cluster="arn:aws:eks:$AWS_REGION:$ACCOUNT:cluster/sphinx-dev"
test "$(kubectl config view --minify -o jsonpath='{.clusters[0].name}')" = "$cluster"
endpoint=$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')
[[ "$endpoint" =~ ^https://[A-Za-z0-9.-]+\.ap-northeast-2\.eks\.amazonaws\.com$ ]]
kubectl config set-cluster "$cluster" --server=https://127.0.0.1:16443 \
  --tls-server-name="${endpoint#https://}" >/dev/null
setsid aws ssm start-session --target "$INSTANCE_ID" --document-name SphinxDevEksTunnel \
  >"$session_log" 2>&1 &
tunnel=$!
for attempt in {1..24}; do
  if ! kill -0 "$tunnel" 2>/dev/null; then
    grep -Eo 'AccessDeniedException|InvalidDocument|TargetNotConnected|InvalidParameters|SessionManagerPlugin is not found' "$session_log" || true
    echo "::error::Failed to start the private dev delivery session"
    exit 1
  fi
  if kubectl --context=sphinx-dev -n dev --request-timeout=6s get deployment/web -o name; then
    python3 -B deploy/eks_release.py
    echo "sphinx-dev is ready at $GITHUB_SHA (api, worker, relay, web)" >> "$GITHUB_STEP_SUMMARY"
    exit 0
  fi
  sleep 3
done
echo "::error::Private dev API did not become reachable"
exit 1
