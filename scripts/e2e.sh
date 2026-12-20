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
    "${compose[@]}" logs --no-color --tail=100 \
      postgres elasticsearch redis mailpit migrate django worker front proxy || true
  fi
  if [[ -z "${KEEP:-}" ]]; then
    "${compose[@]}" down --volumes
  fi
  exit "$status"
}
trap cleanup EXIT

"${compose[@]}" up --detach --wait proxy elasticsearch worker
# No page uses the cache yet, so check that Django reaches it.
"${compose[@]}" exec -T django python manage.py shell -c \
  'from django.core.cache import cache; cache.set("e2e", 1); assert cache.get("e2e") == 1, "the cache is not reachable"'
# A kept stack has used up the sign-up limit (5 an hour) after a few runs.
"${compose[@]}" exec -T redis redis-cli flushdb >/dev/null
# A kept stack already has 2026 published, and a published edition is read-only.
if ! "${compose[@]}" exec -T django python manage.py shell -c \
  'import sys; from apps.tariff.models import Edition; sys.exit(not Edition.objects.filter(year=2026, published_at__isnull=False).exists())'; then
  "${compose[@]}" exec -T django python manage.py import_tariff /data/tree.json --edition 2026
  # groups.csv is read from the same directory.
  "${compose[@]}" exec -T django python manage.py import_rates /data/rates.csv --edition 2026
  "${compose[@]}" exec -T django python manage.py publish_edition 2026
# new-edition.spec.ts publishes 2027; a run cut short leaves it current.
elif ! "${compose[@]}" exec -T django python manage.py shell -c \
  'import sys; from apps.tariff.models import Edition; sys.exit(not Edition.objects.filter(year=2026, is_current=True).exists())'; then
  "${compose[@]}" exec -T django python manage.py publish_edition 2026
fi

pnpm --dir e2e install --frozen-lockfile
BASE_URL="http://localhost:${PROXY_PORT}" pnpm --dir e2e test
