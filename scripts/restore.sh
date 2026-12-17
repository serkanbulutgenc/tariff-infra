#!/usr/bin/env bash
# restore.sh [--into <database>] [--replace-live] <dump file>
#
# Restore a dump made by backup.sh or deploy.sh. By default it loads into a
# disposable database, tariff_restore (dropped first if it exists), so a dump
# can be rehearsed without touching the live one:
#
#   ./scripts/restore.sh ~/backups/nightly-20260101T020000Z.dump
#
# Restoring over the live database "tariff" needs --replace-live. It stops
# the django and front containers first and leaves them stopped; deploy
# again (or `docker start` them) once the data looks right.
set -o errexit -o nounset -o pipefail

postgres=${POSTGRES_CONTAINER:-tariff-tariff-postgres-1}
live=tariff
into=tariff_restore
replace_live=no

die() {
  echo "restore: $*" >&2
  exit 1
}

psql() {
  docker exec -i "$postgres" psql --username tariff --dbname postgres \
    --no-psqlrc --set ON_ERROR_STOP=1 "$@"
}

main() {
  local dump=''
  while (($#)); do
    case $1 in
      --into) into=${2:?--into needs a database name}; shift 2 ;;
      --replace-live) replace_live=yes; shift ;;
      -*) die "unknown option $1" ;;
      *) [[ -z $dump ]] || die "only one dump file"; dump=$1; shift ;;
    esac
  done
  [[ -n $dump ]] || die "usage: restore.sh [--into <database>] [--replace-live] <dump file>"
  [[ -s $dump ]] || die "not a readable dump: $dump"
  [[ $into =~ ^[a-z_][a-z0-9_]*$ ]] || die "not a plain database name: $into"
  [[ $into != "$live" || $replace_live == yes ]] ||
    die "that is the live database; add --replace-live if you mean it"
  [[ $into == "$live" || $replace_live == no ]] ||
    die "--replace-live only goes with --into $live (or no --into)"

  if [[ $replace_live == yes ]]; then
    into=$live
    echo "restore: stopping the application containers"
    docker stop tariff-tariff-django-1 tariff-tariff-front-1 >/dev/null
  fi

  echo "restore: recreating database $into"
  psql --command "DROP DATABASE IF EXISTS $into WITH (FORCE)" \
    --command "CREATE DATABASE $into OWNER tariff"
  echo "restore: loading $dump"
  docker exec -i "$postgres" \
    pg_restore --username tariff --dbname "$into" --no-owner --exit-on-error <"$dump"
  echo "restore: done; database $into holds the dump"
  if [[ $replace_live == yes ]]; then
    echo "restore: django and front are stopped; check the data, then deploy or docker start them"
  fi
}

main "$@"
