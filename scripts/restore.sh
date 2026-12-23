#!/usr/bin/env bash
# restore.sh [--into <database>] [--replace-live] [--ledger <file>] [--media <file>] <dump file>
#
# Restore a dump made by backup.sh or deploy.sh. By default it loads into a
# disposable database, tariff_restore (dropped first if it exists), so a dump
# can be rehearsed without touching the live one:
#
#   ./scripts/restore.sh ~/backups/nightly-20260101T020000Z.dump
#
# Restoring over the live database "tariff" needs --replace-live. It stops
# the django, front and worker containers first and leaves them stopped; deploy
# again (or `docker start` them) once the data looks right.
#
# A dump holds accounts that were deleted after it was made. So once it is
# loaded, the restored database is migrated to the live release and every account
# in the deletion ledger is deleted from it again. The ledger is on this server;
# on a new server, give the one from the backup with --ledger (decrypted, see
# docs/server-setup.md). This needs a deployed release (releases.log).
#
# --media <file> puts back the uploaded pictures and attachments from the tar
# made by backup.sh (nightly-<UTC>.media.age, decrypted). It only goes with
# --replace-live, as it writes into the live media volume, and only adds files:
# names are random and never reused, so nothing there is overwritten.
set -o errexit -o nounset -o pipefail

postgres=${POSTGRES_CONTAINER:-tariff-tariff-postgres-1}
repo=$(cd "$(dirname "$0")/.." && pwd)
config=${TARIFF_CONFIG:-$HOME/tariff/server.env}
compose_file=${TARIFF_COMPOSE_FILE:-$repo/compose.production.yml}
# The image tags of the live release.
back='' front=''
live=tariff
# Without --into: the live database with --replace-live, else a disposable one.
into=''
replace_live=no

die() {
  echo "restore: $*" >&2
  exit 1
}

psql() {
  docker exec -i "$postgres" psql --username tariff --dbname postgres \
    --no-psqlrc --set ON_ERROR_STOP=1 "$@"
}

# Unpack the media tar into the live media volume, as the django user.
restore_media() {
  echo "restore: unpacking the media files"
  BACK_TAG=$back FRONT_TAG=$front \
    docker compose --file "$compose_file" --env-file "$config" \
    run --rm --no-deps -T migrate tar --extract --file - --directory /app/tariff_code/media <"$1"
}

# A manage.py command of the live release, against the restored database.
manage() {
  BACK_TAG=$back FRONT_TAG=$front \
    docker compose --file "$compose_file" --env-file "$config" \
    run --rm --no-deps -T --env "POSTGRES_DB=$into" migrate python manage.py "$@"
}

# Delete again the accounts deleted since the dump.
delete_again() {
  echo "restore: deleting again the accounts in the deletion ledger"
  manage migrate --noinput </dev/null || return 1
  if [[ -n $1 ]]; then
    manage deletion_ledger replay --stdin <"$1"
  else
    manage deletion_ledger replay </dev/null
  fi
}

main() {
  local dump='' ledger='' media=''
  while (($#)); do
    case $1 in
      --into) into=${2:?--into needs a database name}; shift 2 ;;
      --replace-live) replace_live=yes; shift ;;
      --ledger) ledger=${2:?--ledger needs a file}; shift 2 ;;
      --media) media=${2:?--media needs a file}; shift 2 ;;
      -*) die "unknown option $1" ;;
      *) [[ -z $dump ]] || die "only one dump file"; dump=$1; shift ;;
    esac
  done
  if [[ -z $into ]]; then
    into=tariff_restore
    [[ $replace_live == no ]] || into=$live
  fi
  [[ -n $dump ]] || die "usage: restore.sh [--into <database>] [--replace-live] [--ledger <file>] [--media <file>] <dump file>"
  [[ -s $dump ]] || die "not a readable dump: $dump"
  [[ $into =~ ^[a-z_][a-z0-9_]*$ ]] || die "not a plain database name: $into"
  [[ $into != "$live" || $replace_live == yes ]] ||
    die "that is the live database; add --replace-live if you mean it"
  [[ $into == "$live" || $replace_live == no ]] ||
    die "--replace-live only goes with --into $live (or no --into)"

  [[ -z $ledger || -r $ledger ]] || die "cannot read the ledger: $ledger"
  [[ -z $media || -s $media ]] || die "cannot read the media file: $media"
  [[ -z $media || $replace_live == yes ]] ||
    die "--media writes into the live media volume; add --replace-live if you mean it"
  # Checked before anything is dropped: without them nothing can be deleted again.
  [[ -r $config ]] || die "cannot read $config"
  local releases
  releases=$(dirname "$config")/releases.log
  [[ -s $releases ]] || die "no release in $releases; deploy before restoring"
  read -r _ back front _ < <(tail -n 1 "$releases")

  if [[ $replace_live == yes ]]; then
    echo "restore: stopping the application containers"
    docker stop tariff-tariff-django-1 tariff-tariff-front-1 >/dev/null
    # A release from before the worker has none.
    if docker inspect tariff-tariff-worker-1 >/dev/null 2>&1; then
      docker stop tariff-tariff-worker-1 >/dev/null
    fi
  fi

  echo "restore: recreating database $into"
  psql --command "DROP DATABASE IF EXISTS $into WITH (FORCE)" \
    --command "CREATE DATABASE $into OWNER tariff"
  echo "restore: loading $dump"
  docker exec -i "$postgres" \
    pg_restore --username tariff --dbname "$into" --no-owner --exit-on-error <"$dump"
  delete_again "$ledger" ||
    die "loaded $into, but the deleted accounts were NOT deleted from it again; do not use it, fix the error and run restore.sh again"
  if [[ -n $media ]]; then
    restore_media "$media" ||
      die "loaded $into, but the media files were NOT restored; fix the error and run restore.sh again"
  fi
  echo "restore: done; database $into holds the dump"
  if [[ $replace_live == yes ]]; then
    echo "restore: django, front and the worker are stopped; check the data, then deploy or docker start them"
  fi
}

main "$@"
