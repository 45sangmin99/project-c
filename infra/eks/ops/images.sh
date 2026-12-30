#!/usr/bin/env bash
set -euo pipefail
region=ap-northeast-2
account=$(aws sts get-caller-identity --query Account --output text)
registry="$account.dkr.ecr.$region.amazonaws.com"
[[ "$REPOSITORY" =~ ^[a-z0-9][a-z0-9_./-]+$ ]]
tag="$GITHUB_SHA-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
if [[ "$GROUP" == attempts ]]; then
  names=(gateway runner sidecar)
  cli=()
  runner=runner
  if [[ "$PERSONAL" == true ]]; then
    [[ "$CLI_SHA" =~ ^[0-9a-f]{64}$ && "$CLI_OBJECT" == s3://* ]]
    cli_dir=$(mktemp -d)
    trap 'rm -f "$cli_dir/agy" && rmdir "$cli_dir"' EXIT
    aws s3 cp "$CLI_OBJECT" "$cli_dir/agy" --only-show-errors
    echo "$CLI_SHA  $cli_dir/agy" | sha256sum -c -
    cli=(--build-context "agy=$cli_dir" --build-arg "AGY_SHA256=$CLI_SHA")
    runner=personal
  fi
  for name in "${names[@]}"; do
    target="$name"
    if [[ "$name" == runner ]]; then target="$runner"; fi
    docker build -t "sphinx-$name:release" -f infra/desktop-agent/Dockerfile.workspace \
      --target "$target" "${cli[@]}" infra/desktop-agent
  done
elif [[ "$GROUP" == services ]]; then
  names=(api web)
else
  exit 1
fi
aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry"
for name in "${names[@]}"; do
  dest="$registry/$REPOSITORY:$name-$tag"
  docker tag "sphinx-$name:release" "$dest"
  docker push "$dest"
  digest=$(aws ecr describe-images --repository-name "$REPOSITORY" --image-ids "imageTag=$name-$tag" \
      --query 'imageDetails[0].imageDigest' --output text)
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
  printf -- '- %s  %s/%s@%s\n' "$name" "$registry" "$REPOSITORY" "$digest" >> "$GITHUB_STEP_SUMMARY"
done
docker logout "$registry"
