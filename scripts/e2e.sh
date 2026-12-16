#!/usr/bin/env bash
# Start the stack, load and publish the synthetic edition, run Playwright.
# KEEP=1 leaves the stack running afterwards.
set -o errexit -o nounset -o pipefail

cd "$(dirname "$0")/.."

compose=(docker compose -f compose.local.yml)
export PROXY_PORT="${PROXY_PORT:-8080}"

cleanup() {
  status=$?
  if [[ $status -ne 0 ]]; then
    "${compose[@]}" logs --no-color --tail=100 migrate django front proxy
  fi
  if [[ -z "${KEEP:-}" ]]; then
    "${compose[@]}" down --volumes
  fi
  exit "$status"
}
trap cleanup EXIT

"${compose[@]}" up --detach --wait proxy elasticsearch
"${compose[@]}" exec -T django python manage.py import_tariff /data/tree.json --edition 2026
"${compose[@]}" exec -T django python manage.py publish_edition 2026

pnpm --dir e2e install --frozen-lockfile
BASE_URL="http://localhost:${PROXY_PORT}" pnpm --dir e2e test
