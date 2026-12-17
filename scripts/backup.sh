#!/usr/bin/env bash
# backup.sh [prune]
#
# Without an argument: dump the database to BACKUP_DIR as nightly-<UTC>.dump,
# prune old dumps, then ping BACKUP_PING_URL if there is one. Meant for cron.
# "prune" only prunes; deploy.sh uses it after its pre-migration dump.
#
# Kept: the newest 14 nightly dumps and the newest 5 pre-migration dumps. The
# names sort by time, so "newest" is the last by name.
set -o errexit -o nounset -o pipefail

config=${TARIFF_CONFIG:-$HOME/tariff/server.env}
postgres=${POSTGRES_CONTAINER:-tariff-tariff-postgres-1}
keep_nightly=14
keep_pre_migration=5

die() {
  echo "backup: $*" >&2
  exit 1
}

# A value from the env file, or the second argument; empty is allowed for
# anything with a default of "".
setting() {
  local value
  value=$(sed -n "s/^$1=//p" "$config" | tail -n 1)
  printf '%s' "${value:-${2:-}}"
}

# prune <prefix> <count>: delete all but the newest <count> dumps of a kind.
prune() {
  local -a files
  mapfile -t files < <(find "$dir" -maxdepth 1 -type f -name "$1-*.dump" | sort)
  local excess=$((${#files[@]} - $2)) i
  for ((i = 0; i < excess; i++)); do
    rm -- "${files[i]}"
    echo "backup: removed ${files[i]}"
  done
}

prune_all() {
  prune nightly "$keep_nightly"
  prune pre-migration "$keep_pre_migration"
}

dump() {
  local file
  file=$dir/nightly-$(date -u +%Y%m%dT%H%M%SZ).dump
  if ! docker exec "$postgres" \
    pg_dump --username tariff --format custom tariff >"$file.part" ||
    [[ ! -s $file.part ]]; then
    rm -f -- "$file.part"
    die "pg_dump failed; nothing was kept"
  fi
  mv "$file.part" "$file"
  echo "backup: wrote $file"
}

main() {
  [[ -r $config ]] || die "cannot read $config"
  dir=$(setting BACKUP_DIR)
  [[ -n $dir && -d $dir && -w $dir ]] || die "BACKUP_DIR is not a writable directory: $dir"
  if [[ ${1:-} == prune ]]; then
    prune_all
    return
  fi
  [[ $# -eq 0 ]] || die "usage: backup.sh [prune]"
  dump
  prune_all
  # Only reached when the dump succeeded: silence is the alarm.
  local url
  url=$(setting BACKUP_PING_URL)
  if [[ -n $url ]]; then
    curl --silent --show-error --fail --max-time 20 --retry 3 --output /dev/null "$url" ||
      echo "backup: the dump is fine, but pinging BACKUP_PING_URL failed" >&2
  fi
}

main "$@"
