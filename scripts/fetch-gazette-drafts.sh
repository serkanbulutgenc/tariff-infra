#!/usr/bin/env bash
# fetch-gazette-drafts.sh
#
# Read the day's Resmî Gazete index and open an unpublished Yazı for each new
# entry about customs (manage.py fetch_gazette_drafts in the django container),
# then ping GAZETTE_PING_URL if there is one. Meant for cron, once a day.
#
# The site is read politely: a few pages, seconds apart, and not more than once
# in 20 hours however often cron calls this (--force overrides, for a run by
# hand). A run that is skipped for that reason does not ping.
#
# There is no ping when the command fails, including when a page is not
# recognised any more: silence is the alarm. With ADMIN_PANEL_ENABLED off the
# command fetches nothing and succeeds, so the ping still says that cron runs.
set -o errexit -o nounset -o pipefail

config=${TARIFF_CONFIG:-$HOME/tariff/server.env}
django=${DJANGO_CONTAINER:-tariff-tariff-django-1}
stamp=${GAZETTE_STAMP:-$HOME/tariff/fetch-gazette-drafts.last}
min_age=${GAZETTE_MIN_AGE_SECONDS:-72000}

die() {
  echo "fetch-gazette-drafts: $*" >&2
  exit 1
}

# A value from the env file; empty if it is not set.
setting() {
  sed -n "s/^$1=//p" "$config" | tail -n 1
}

main() {
  [[ -r $config ]] || die "cannot read $config"
  if [[ ${1:-} != --force && -e $stamp ]]; then
    local age=$(($(date +%s) - $(stat -c %Y "$stamp")))
    if ((age < min_age)); then
      echo "fetch-gazette-drafts: ran ${age}s ago; not again so soon (--force to override)"
      return 0
    fi
  fi
  echo "fetch-gazette-drafts: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  docker exec "$django" python manage.py fetch_gazette_drafts ||
    die "fetch_gazette_drafts failed; not pinging"
  touch "$stamp"
  local url
  url=$(setting GAZETTE_PING_URL)
  if [[ -n $url ]]; then
    curl --silent --show-error --fail --max-time 20 --retry 3 --output /dev/null "$url" ||
      echo "fetch-gazette-drafts: done, but pinging GAZETTE_PING_URL failed" >&2
  fi
}

main "$@"
