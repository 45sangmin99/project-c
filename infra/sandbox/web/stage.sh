#!/usr/bin/env bash
# Copy the exact production catalog and gateway sources on the installer and the CI runner.
set -euo pipefail
cd "$(dirname "$0")/../../.."
base=/opt/sphinx
install -d -m 0755 "$base" "$base/infra/sandbox/web" "$base/infra/sandbox/team" "$base/apps/web/public/problems"
for file in catalog.mjs files.mjs seed.cjs collect.cjs rooms.mjs main.mjs invite.mjs gateway.mjs; do
  install -m 0644 "infra/sandbox/web/$file" "$base/infra/sandbox/web/"
done
install -m 0644 infra/sandbox/team/problems.mjs "$base/infra/sandbox/team/"
src=apps/web/public/problems
for file in "$src/index.json" "$src"/*/manifest.json "$src"/*/files.json; do
  [[ -f "$file" && ! -L "$file" ]]
  install -D -m 0644 "$file" "$base/$file"
done
