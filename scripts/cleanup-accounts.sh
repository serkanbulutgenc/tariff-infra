#!/usr/bin/env bash
# cleanup-accounts.sh
#
# Delete accounts never verified within 7 days, warn those not logged into for
# 2 years and delete them 30 days later (manage.py clean_up_accounts in the
# django container), then ping ACCOUNT_CLEANUP_PING_URL if there is one. Meant
# for cron.
#
# There is no ping when the command fails, including when a warning e-mail could
# not be sent: silence is the alarm. With MEMBERSHIP_ENABLED off the command
# deletes and sends nothing and succeeds, so the ping still says that cron runs.
set -o errexit -o nounset -o pipefail

config=${TARIFF_CONFIG:-$HOME/tariff/server.env}
django=${DJANGO_CONTAINER:-tariff-tariff-django-1}

die() {
  echo "cleanup-accounts: $*" >&2
  exit 1
}

# A value from the env file; empty if it is not set.
setting() {
  sed -n "s/^$1=//p" "$config" | tail -n 1
}

main() {
  [[ -r $config ]] || die "cannot read $config"
  echo "cleanup-accounts: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  docker exec "$django" python manage.py clean_up_accounts ||
    die "clean_up_accounts failed; not pinging"
  local url
  url=$(setting ACCOUNT_CLEANUP_PING_URL)
  if [[ -n $url ]]; then
    curl --silent --show-error --fail --max-time 20 --retry 3 --output /dev/null "$url" ||
      echo "cleanup-accounts: done, but pinging ACCOUNT_CLEANUP_PING_URL failed" >&2
  fi
}

main "$@"
