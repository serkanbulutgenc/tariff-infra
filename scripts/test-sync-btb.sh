#!/usr/bin/env bash
# Tests scripts/sync-btb.sh against a fake docker and curl: no network, no
# containers.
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

# run <env file contents> [args]: sets $status. The stamp is not there unless a
# test makes it.
run() {
  rm -f "$work/docker.log" "$work/curl.log"
  printf '%s\n' "$1" >"$work/server.env"
  shift
  status=0
  PATH="$work/bin:$PATH" TARIFF_CONFIG="$work/server.env" BTB_STAMP="$work/stamp" \
    BTB_LOCK="$work/lock" "$here/sync-btb.sh" "$@" >"$work/out" 2>&1 || status=$?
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
# shellcheck disable=SC2317,SC2329
ran() { grep -qx "exec tariff-tariff-django-1 python manage.py sync_btb$1" "$work/docker.log" 2>/dev/null; }
# shellcheck disable=SC2317,SC2329
not_run() { [[ ! -e $work/docker.log ]]; }

url=https://ping.invalid/check

run "BTB_PING_URL=$url"
check "runs the command in the django container" ran ""
check "pings after success" pinged "$url"
check "succeeds" test "$status" -eq 0
check "leaves a stamp" test -e "$work/stamp"

run "BTB_PING_URL=$url"
check "a second run within the day does not read the site again" not_run
check "a skipped run does not ping" not_pinged
check "a skipped run succeeds" test "$status" -eq 0

run "BTB_PING_URL=$url" --force
check "--force runs again" ran ""
check "--force does not pass --force on" ran ""
check "--force pings" pinged "$url"

touch -d '21 hours ago' "$work/stamp"
run "BTB_PING_URL=$url"
check "after 20 hours it runs again" ran ""

# A run that holds the lock keeps every other run out, --force or not.
exec 8>"$work/lock"
flock --nonblock 8
run "BTB_PING_URL=$url" --force
exec 8>&-
check "a run while another holds the lock does nothing" not_run
check "a run while another holds the lock does not ping" not_pinged
check "a run while another holds the lock succeeds" test "$status" -eq 0
check "a run while another holds the lock says so" grep -q 'another run is going' "$work/out"

rm -f "$work/stamp"

run "BTB_PING_URL=$url" --max-pages 3
check "options go to the command" ran " --max-pages 3"
check "a run with options does not ping" not_pinged
check "a run with options leaves no stamp" test ! -e "$work/stamp"

touch "$work/stamp"
run "BTB_PING_URL=$url" --dry-run
check "a run with options ignores the 20-hour guard" ran " --dry-run"
rm -f "$work/stamp"

FAKE_DOCKER=1 run "BTB_PING_URL=$url"
check "a failed command is not pinged" not_pinged
check "a failed command fails the script" test "$status" -ne 0
check "a failed command leaves no stamp" test ! -e "$work/stamp"
check "a failed command says so" grep -q 'sync_btb failed; not pinging' "$work/out"

# The command exits non-zero for a walk that was not believed (too few rows);
# the script treats it like any failure: no ping, the old stamp stays, so the
# next cron run tries again.
touch -d '21 hours ago' "$work/stamp"
FAKE_DOCKER=1 run "BTB_PING_URL=$url"
check "an unbelievable walk does not ping" not_pinged
check "an unbelievable walk fails the script" test "$status" -ne 0
check "an unbelievable walk leaves the old stamp as it was" test "$(stat -c %Y "$work/stamp")" -lt "$(($(date +%s) - 72000))"

rm -f "$work/stamp"
run "SITE_HOSTS=example.invalid"
check "without a URL it runs and does not ping" not_pinged
check "without a URL it succeeds" test "$status" -eq 0

rm -f "$work/stamp"
FAKE_CURL=22 run "BTB_PING_URL=$url"
check "a failed ping does not fail the script" test "$status" -eq 0

exit $((failures > 0))
