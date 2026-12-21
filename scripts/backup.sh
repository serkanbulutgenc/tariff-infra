#!/usr/bin/env bash
# backup.sh [prune]
#
# Without an argument: dump the database to BACKUP_DIR as nightly-<UTC>.dump,
# prune old dumps, copy the new one off the server if that is set up, then ping
# BACKUP_PING_URL if there is one. Meant for cron.
# "prune" only prunes the local dumps; deploy.sh uses it after its
# pre-migration dump.
#
# The nightly run also removes expired Oturum rows from the database (Django's
# clearsessions). A failure there is only reported: the backup is what the ping
# stands for.
#
# It also drops deletion ledger lines older than 31 days, only once a new dump
# exists, so that no dump that could be restored outlives its lines. The ledger
# (deleted account numbers and dates) goes off the server with the dump, as
# nightly-<UTC>.ledger.age, and is kept and removed like the dumps.
#
# The pictures and attachments uploaded in the panel (the media volume) go the
# same way, as nightly-<UTC>.media.age, a tar of the whole folder. They are only
# on the server's disk otherwise, so without the off-site copy they are not backed
# up. They are kept and removed like the dumps; an upload from after the last
# nightly run is lost with the server, like a Yazı written after the last dump.
#
# Off the server: with BACKUP_AGE_RECIPIENT (an age public key) and
# BACKUP_RCLONE_REMOTE (for example gdrive:tariff-backups) both set, the nightly
# dump is encrypted and uploaded as nightly-<UTC>.dump.age. The server cannot
# decrypt it. With neither set, dumps stay local.
#
# Kept: the newest 14 nightly dumps and the newest 5 pre-migration dumps here,
# and the newest 30 nightly copies on the remote, older ones deleted for good.
# The names sort by time, so "newest" is the last by name.
#
# Whatever the counts allow, nothing older than 29 days is kept, here or on the
# remote: /gizlilik promises that deleted data leaves the backups within about
# 30 days. This runs before the dump, so that it happens when the dump fails too.
# The one exception is the newest dump in each place, which is never removed for
# its age: if no new one has been made for a month, it is all there is.
set -o errexit -o nounset -o pipefail

config=${TARIFF_CONFIG:-$HOME/tariff/server.env}
postgres=${POSTGRES_CONTAINER:-tariff-tariff-postgres-1}
django=${DJANGO_CONTAINER:-tariff-tariff-django-1}
# Where the django container keeps uploads (the media volume).
media_dir=/app/tariff_code/media
keep_nightly=14
keep_pre_migration=5
keep_remote=30
max_age_days=29
# cron's PATH is short; rclone and age may be installed outside it.
PATH=$PATH:/usr/local/bin:$HOME/.local/bin
# The dump just written, and its encrypted copy while it is being uploaded.
dumped='' encrypted=''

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

# The UTC time in a dump's name, or nothing if the name has none.
stamp() {
  local name=${1##*/}
  name=${name#nightly-}
  name=${name#pre-migration-}
  name=${name%%.*}
  [[ $name =~ ^[0-9]{8}T[0-9]{6}Z$ ]] && printf '%s' "$name"
  return 0
}

# Whether a dump of this name is older than max_age_days.
expired() {
  local at
  at=$(stamp "$1")
  [[ -n $at && $at < $(date -u -d "-$max_age_days days" +%Y%m%dT%H%M%SZ) ]]
}

# Delete the local dumps, and what a killed run left of one, that are too old.
prune_expired() {
  local file newest='' latest=''
  local -a files
  mapfile -t files < <(find "$dir" -maxdepth 1 -type f \
    \( -name 'nightly-*.dump*' -o -name 'pre-migration-*.dump*' \))
  for file in "${files[@]}"; do
    if [[ $file == *.dump && $(stamp "$file") > $latest ]]; then
      newest=$file latest=$(stamp "$file")
    fi
  done
  for file in "${files[@]}"; do
    if [[ $file != "$newest" ]] && expired "$file"; then
      rm -f -- "$file"
      echo "backup: removed $file (older than $max_age_days days)"
    fi
  done
}

# The same for one kind of copy on the remote, dump or ledger. A failure here is
# only reported: the new dump matters more, and its upload reports a remote that
# is broken.
prune_remote_kind_expired() {
  local remote=$1 listing i
  local -a files=()
  if ! listing=$(rclone lsf --files-only --include "nightly-*.$2.age" "$remote"); then
    echo "backup: could not list $remote to remove expired copies" >&2
    return 0
  fi
  [[ -z $listing ]] || mapfile -t files < <(sort <<<"$listing")
  for ((i = 0; i < ${#files[@]} - 1; i++)); do
    expired "${files[i]}" || continue
    if rclone deletefile --drive-use-trash=false "${remote%/}/${files[i]}"; then
      echo "backup: removed ${files[i]} from $remote (older than $max_age_days days)"
    else
      echo "backup: could not remove ${files[i]} from $remote" >&2
    fi
  done
}

prune_remote_expired() {
  local remote
  remote=$(setting BACKUP_RCLONE_REMOTE)
  [[ -n $remote ]] && command -v rclone >/dev/null || return 0
  prune_remote_kind_expired "$remote" dump
  prune_remote_kind_expired "$remote" ledger
  prune_remote_kind_expired "$remote" media
}

prune_all() {
  prune_expired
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
  dumped=$file
}

# Delete all but the newest nightly copies of a kind (dump or ledger) on the
# remote, bypassing its trash.
prune_remote() {
  local remote=$1 listing i
  local -a files=()
  listing=$(rclone lsf --files-only --include "nightly-*.$2.age" "$remote") ||
    die "uploaded, but could not list $remote to remove old copies"
  [[ -z $listing ]] || mapfile -t files < <(sort <<<"$listing")
  for ((i = 0; i < ${#files[@]} - keep_remote; i++)); do
    rclone deletefile --drive-use-trash=false "${remote%/}/${files[i]}" ||
      die "uploaded, but could not remove ${files[i]} from $remote"
    echo "backup: removed ${files[i]} from $remote"
  done
}

# Encrypt the new dump and upload it, if that is set up. Any failure ends the
# script, so that there is no ping.
offsite() {
  local recipient remote name tool
  recipient=$(setting BACKUP_AGE_RECIPIENT)
  remote=$(setting BACKUP_RCLONE_REMOTE)
  [[ -n $recipient || -n $remote ]] || return 0
  [[ -n $recipient && -n $remote ]] ||
    die "set both BACKUP_AGE_RECIPIENT and BACKUP_RCLONE_REMOTE, or neither"
  for tool in age rclone; do
    command -v "$tool" >/dev/null || die "$tool is not installed; the dump was not uploaded"
  done
  name=${dumped##*/}.age
  # A run that was killed may have left its encrypted copy behind.
  find "$dir" -maxdepth 1 -type f \
    \( -name 'nightly-*.dump.age' -o -name 'nightly-*.ledger.age' \
    -o -name 'nightly-*.media.age' \) -delete
  encrypted=$dir/$name
  trap 'rm -f -- "$encrypted"' EXIT
  age --encrypt --recipient "$recipient" --output "$encrypted" "$dumped" ||
    die "could not encrypt the dump; nothing was uploaded"
  rclone copyto "$encrypted" "${remote%/}/$name" ||
    die "could not upload the dump to $remote"
  echo "backup: uploaded $name to $remote"

  rm -f -- "$encrypted"
  name=${name%.dump.age}.ledger.age
  encrypted=$dir/$name
  docker exec "$django" python manage.py deletion_ledger show |
    age --encrypt --recipient "$recipient" --output "$encrypted" ||
    die "could not read and encrypt the deletion ledger; it was not uploaded"
  rclone copyto "$encrypted" "${remote%/}/$name" ||
    die "could not upload the deletion ledger to $remote"
  echo "backup: uploaded $name to $remote"


  rm -f -- "$encrypted"
  name=${name%.ledger.age}.media.age
  encrypted=$dir/$name
  docker exec "$django" tar --create --file - --directory "$media_dir" . |
    age --encrypt --recipient "$recipient" --output "$encrypted" ||
    die "could not read and encrypt the media files; they were not uploaded"
  rclone copyto "$encrypted" "${remote%/}/$name" ||
    die "could not upload the media files to $remote"
  echo "backup: uploaded $name to $remote"

  prune_remote "$remote" dump
  prune_remote "$remote" ledger
  prune_remote "$remote" media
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
  prune_expired
  prune_remote_expired
  dump
  prune_all
  docker exec "$django" python manage.py deletion_ledger prune ||
    echo "backup: the dump is fine, but pruning the deletion ledger failed" >&2
  offsite
  # Only reached when the dump and any upload succeeded: silence is the alarm.
  local url
  url=$(setting BACKUP_PING_URL)
  if [[ -n $url ]]; then
    curl --silent --show-error --fail --max-time 20 --retry 3 --output /dev/null "$url" ||
      echo "backup: the backup is fine, but pinging BACKUP_PING_URL failed" >&2
  fi
  docker exec "$django" python manage.py clearsessions ||
    echo "backup: the backup is fine, but clearsessions failed" >&2
}

main "$@"
