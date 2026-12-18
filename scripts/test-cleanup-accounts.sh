#!/usr/bin/env bash
# Tests scripts/cleanup-accounts.sh against a fake docker and curl: no network,
# no containers.
set -o errexit -o nounset -o pipefail

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
failures=0

# Both log their arguments; docker exits with $FAKE_DOCKER, curl with $FAKE_CURL.
for tool in docker curl; do
  cat >"$work/bin/$tool" <<FAKE
#!/usr/bin/env bash
echo "\$*" >>"$work/$tool.log"
exit "\${FAKE_${tool^^}:-0}"
FAKE
  chmod +x "$work/bin/$tool"
done

# run <env file contents>: sets $status.
run() {
  rm -f "$work/docker.log" "$work/curl.log"
  printf '%s\n' "$1" >"$work/server.env"
  status=0
  PATH="$work/bin:$PATH" TARIFF_CONFIG="$work/server.env" \
    "$here/cleanup-accounts.sh" >"$work/out" 2>&1 || status=$?
}

check() {
  local name=$1
  shift
  if "$@"; then
    echo "ok: $name"
  else
    echo "FAIL: $name"
    cat "$work/out"
    failures=$((failures + 1))
  fi
}

# Called through check.
# shellcheck disable=SC2317,SC2329
pinged() { grep -q -- "$1" "$work/curl.log" 2>/dev/null; }
# shellcheck disable=SC2317,SC2329
not_pinged() { [[ ! -e $work/curl.log ]]; }

url=https://ping.invalid/check

run "ACCOUNT_CLEANUP_PING_URL=$url"
check "runs the command in the django container" \
  grep -qx 'exec tariff-tariff-django-1 python manage.py clean_up_accounts' "$work/docker.log"
check "pings after success" pinged "$url"
check "succeeds" test "$status" -eq 0

FAKE_DOCKER=1 run "ACCOUNT_CLEANUP_PING_URL=$url"
check "a failed command is not pinged" not_pinged
check "a failed command fails the script" test "$status" -ne 0

run "SITE_HOSTS=example.invalid"
check "without a URL it runs and does not ping" not_pinged
check "without a URL it succeeds" test "$status" -eq 0

FAKE_CURL=22 run "ACCOUNT_CLEANUP_PING_URL=$url"
check "a failed ping does not fail the script" test "$status" -eq 0

exit $((failures > 0))
