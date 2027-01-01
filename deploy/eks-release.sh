#!/usr/bin/env bash
# Branches share the release path, but never a cluster, lock or AWS role.
set -euo pipefail
umask 077
test "$GITHUB_REPOSITORY" = 45sangmin99/project-c
case "$GITHUB_REF:$GITHUB_EVENT_NAME" in
  refs/heads/dev:push)
    target=dev; port=16443; document=SphinxDevEksTunnel
    [[ "$INSTANCE_ID" =~ ^i-[0-9a-f]{17}$ ]] ;;
  refs/heads/main:push|refs/heads/main:workflow_dispatch)
    target=prod; port=16444; document=SphinxProdEksTunnel
    unset INSTANCE_ID ;;
  *) exit 1 ;;
esac
test "$AWS_REGION" = ap-northeast-2
[[ "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ && "$ACCOUNT" =~ ^[0-9]{12}$ ]]
[[ "$GITHUB_RUN_ID" =~ ^[0-9]+$ && "$GITHUB_RUN_ATTEMPT" =~ ^[0-9]+$ ]]
registry="$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com"
repository=sphinx/$target-eks
lease=''
state="sphinx-prod-state-$ACCOUNT-apne2"
export KUBECONFIG="$RUNNER_TEMP/kube-$target" DOCKER_CONFIG="$RUNNER_TEMP/docker-$target"
mkdir -p "$DOCKER_CONFIG"
tunnel=""
session_log="$RUNNER_TEMP/ssm-session.log"
end_session() {
  # The plugin prints the session ID once on startup. Never print its log or
  # select another job's session, including a previous attempt of the same run.
  local line session
  local pattern="^[[:space:]]*Starting session with SessionId: ($target-images-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-[a-zA-Z0-9-]{5,64})[[:space:]]*$"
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
    end_session || echo "::warning::Could not confirm closure of this $target delivery session"
    # The AWS CLI starts the plugin in its own child process.
    kill -TERM -- "-$tunnel" 2>/dev/null || true
    wait "$tunnel" 2>/dev/null || true
  fi
  if [[ -n "$lease" ]]; then
    aws s3api delete-object --bucket "$state" --key operations/locked --if-match "$lease" >/dev/null || {
      echo "::error::Check the production operation lock"; exit 1;
    }
  fi
  docker logout "$registry" >/dev/null 2>&1 || true
}
trap cleanup EXIT
aws ecr get-login-password | docker login --username AWS --password-stdin "$registry"
for role in api web; do
  tag="$role-dev-$GITHUB_SHA-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  # ECR tags for a main revision are immutable. A rerun can resume after
  # just one of the two images was published.
  upload=true
  if [[ "$target" == prod ]]; then
    tag="$role-prod-$GITHUB_SHA"
    if aws ecr describe-images --repository-name "$repository" --image-ids "imageTag=$tag" \
        >/dev/null 2>"$RUNNER_TEMP/tag.err"; then
      upload=false
    elif ! grep -q '(ImageNotFoundException)' "$RUNNER_TEMP/tag.err"; then
      echo "::error::Unable to check immutable tag"; exit 1
    fi
  fi
  if [[ "$upload" == true ]]; then
    dest="$registry/$repository:$tag"
    docker tag "project-c-dev-$role:$GITHUB_SHA" "$dest"
    docker push --quiet "$dest"
  fi
  digest=$(aws ecr describe-images --repository-name "$repository" --image-ids "imageTag=$tag" \
    --query 'imageDetails[0].imageDigest' --output text)
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
  export "${role^^}_DIGEST=$digest"
done

if [[ "$target" == prod ]]; then
  # Publish first, including when production is off. A launch can now
  # resolve the exact tag. Never provision resources from a GitHub job.
  printf '%s' "prod-images-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT" > "$RUNNER_TEMP/owner"
  for attempt in {1..90}; do
    if lease=$(aws s3api put-object --bucket "$state" --key operations/locked --body "$RUNNER_TEMP/owner" \
        --if-none-match '*' --query ETag --output text 2>"$RUNNER_TEMP/lease.err"); then
      [[ "$lease" =~ ^\"[a-f0-9]{32}\"$ ]]
      break
    fi
    lease=''
    grep -qE 'PreconditionFailed|ConditionalRequestConflict' "$RUNNER_TEMP/lease.err" || exit 1
    sleep 10
  done
  [[ -n "$lease" ]] || { echo "::error::Production operation still active. Rerun this job."; exit 1; }
  if ! data=$(aws ssm get-parameter --name /sphinx/prod/delivery --query Parameter.Value \
      --output text 2>"$RUNNER_TEMP/delivery.err"); then
    if grep -q '(ParameterNotFound)' "$RUNNER_TEMP/delivery.err"; then
      echo "Production is off. Published $GITHUB_SHA without starting any servers." >> "$GITHUB_STEP_SUMMARY"
      exit 0
    fi
    echo "::error::Unable to determine production state"; exit 1
  fi
  INSTANCE_ID=$(jq -er '.instance' <<<"$data")
  runtime=$(jq -er '.runtime' <<<"$data")
  PROD_ORIGIN=$(jq -er '.origin' <<<"$data")
  export PROD_ORIGIN
  [[ "$INSTANCE_ID" =~ ^i-[0-9a-f]{17}$ && "$runtime" =~ ^sphinx-prod-live-[0-9a-f]{10}$ ]]
  [[ "$PROD_ORIGIN" =~ ^https://[a-z0-9][a-z0-9.-]*[a-z0-9]$ && "$PROD_ORIGIN" != https://sphinxjudge.duckdns.org ]]
  test "$(aws eks describe-cluster --name sphinx-prod --query cluster.tags.SphinxRuntime --output text)" = "$runtime"
fi

# Keep the cluster CA and original DNS name when dialing the local session endpoint.
aws eks update-kubeconfig --name sphinx-$target --alias sphinx-$target >/dev/null
cluster="arn:aws:eks:$AWS_REGION:$ACCOUNT:cluster/sphinx-$target"
test "$(kubectl config view --minify -o jsonpath='{.clusters[0].name}')" = "$cluster"
endpoint=$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')
[[ "$endpoint" =~ ^https://[A-Za-z0-9.-]+\.ap-northeast-2\.eks\.amazonaws\.com$ ]]
kubectl config set-cluster "$cluster" --server=https://127.0.0.1:$port \
  --tls-server-name="${endpoint#https://}" >/dev/null
setsid aws ssm start-session --target "$INSTANCE_ID" --document-name "$document" \
  >"$session_log" 2>&1 &
tunnel=$!
for attempt in {1..24}; do
  if ! kill -0 "$tunnel" 2>/dev/null; then
    grep -Eo 'AccessDeniedException|InvalidDocument|TargetNotConnected|InvalidParameters|SessionManagerPlugin is not found' "$session_log" || true
    echo "::error::Failed to start the private $target delivery session"
    exit 1
  fi
  if kubectl --context=sphinx-$target -n "$target" --request-timeout=6s get deployment/web -o name; then
    python3 -B deploy/eks_release.py
    echo "sphinx-$target is ready at $GITHUB_SHA (api, worker, relay, web)" >> "$GITHUB_STEP_SUMMARY"
    exit 0
  fi
  sleep 3
done
echo "::error::Private $target API did not become reachable"
exit 1
