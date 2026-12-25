#!/usr/bin/env bash
# sync-btb.sh [--force] [--dry-run] [--max-pages N]
#
# Walk GTB's list of Bağlayıcı Tarife Bilgileri, store the new and changed ones
# and hide the ones that have gone (manage.py sync_btb in the django container),
# then ping BTB_PING_URL if there is one. Meant for cron, once a day, at night
# (Istanbul time).
#
# The site is read politely (the command waits at least 3 seconds between
# requests, so a whole walk takes hours), so the script does not run while
# another run holds the lock, and not more than once in 20 hours however often
# cron calls it (--force overrides, for a run by hand). A run that is skipped for
# either reason does not ping.
#
# --dry-run and --max-pages N go to the command, for a run by hand (the first
# fill is done with --max-pages). Such a run leaves no stamp and does not ping,
# so that it neither holds back tonight's run nor says that cron works. Arguments
# other than --force are the command's own; the command is not told --force.
#
# There is no ping when the command fails, including when a page is not
# recognised any more and when the walk was not believed (under half the rows of
# the last complete one; the command exits non-zero): silence is the alarm. The command does not depend on
# BTB_ENABLED: the data is loaded before the switch is turned on.
set -o errexit -o nounset -o pipefail

config=${TARIFF_CONFIG:-$HOME/tariff/server.env}
django=${DJANGO_CONTAINER:-tariff-tariff-django-1}
stamp=${BTB_STAMP:-$HOME/tariff/sync-btb.last}
lock=${BTB_LOCK:-$HOME/tariff/sync-btb.lock}
min_age=${BTB_MIN_AGE_SECONDS:-72000}

die() {
  echo "sync-btb: $*" >&2
  exit 1
}

# A value from the env file; empty if it is not set.
setting() {
  sed -n "s/^$1=//p" "$config" | tail -n 1
}

main() {
  local force=0 arg
  local -a passed=()
  for arg in "$@"; do
    if [[ $arg == --force ]]; then
      force=1
    else
      passed+=("$arg")
    fi
  done
  [[ -r $config ]] || die "cannot read $config"
  # Held until the script ends, for the command too.
  exec 9>"$lock"
  if ! flock --nonblock 9; then
    echo "sync-btb: another run is going; not starting one more"
    return 0
  fi
  if ((force == 0 && ${#passed[@]} == 0)) && [[ -e $stamp ]]; then
    local age=$(($(date +%s) - $(stat -c %Y "$stamp")))
    if ((age < min_age)); then
      echo "sync-btb: ran ${age}s ago; not again so soon (--force to override)"
      return 0
    fi
  fi
  echo "sync-btb: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  docker exec "$django" python manage.py sync_btb ${passed[@]+"${passed[@]}"} ||
    die "sync_btb failed; not pinging"
  # A run by hand with options is not the nightly run.
  ((${#passed[@]} == 0)) || return 0
  touch "$stamp"
  local url
  url=$(setting BTB_PING_URL)
  if [[ -n $url ]]; then
    curl --silent --show-error --fail --max-time 20 --retry 3 --output /dev/null "$url" ||
      echo "sync-btb: done, but pinging BTB_PING_URL failed" >&2
  fi
}

main "$@"
