#!/usr/bin/env bash
# Tests that restore.sh deletes the deleted accounts again, with docker faked.
set -o errexit -o nounset -o pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/bin"
failures=0

# Logs each call with its tags; "replay --stdin" also logs what it was given.
cat >"$work/bin/docker" <<FAKE
#!/usr/bin/env bash
echo "\${BACK_TAG:-} \${FRONT_TAG:-} \$*" >>"$work/docker.log"
[[ \$* != *"replay --stdin"* ]] || cat >>"$work/stdin"
if [[ \$* == *"tar --extract"* ]]; then
  [[ -z \${TAR_FAILS:-} ]] || exit 1
  tar --extract --file - --directory "$work/media-live"
  exit
fi
[[ -z \${REPLAY_FAILS:-} || \$* != *deletion_ledger* ]]
FAKE
chmod +x "$work/bin/docker"

mkdir "$work/media-live" "$work/media-src"
echo picture >"$work/media-src/0123456789abcdef0123456789abcdef.png"
tar --create --file "$work/media.tar" --directory "$work/media-src" .
echo dump >"$work/some.dump"
echo '7 2026-01-01T00:00:00+00:00' >"$work/ledger"

# shellcheck disable=SC2317,SC2329
restore() {
  rm -f -- "$work/docker.log" "$work/stdin"
  PATH=$work/bin:$PATH TARIFF_CONFIG=$work/server.env \
    "$repo/scripts/restore.sh" "$@" >"$work/out" 2>&1
}

check() {
  local what=$1
  shift
  if "$@"; then
    echo "ok   $what"
  else
    echo "FAIL $what"
    cat "$work/out"
    failures=$((failures + 1))
  fi
}

# Called through check.
# shellcheck disable=SC2317,SC2329
fails() { ! "$@"; }
# shellcheck disable=SC2317,SC2329
logged() { grep -q -- "$1" "$work/docker.log"; }
line() { grep -n -m 1 -- "$1" "$work/docker.log" | cut -d: -f1; }

touch "$work/server.env"
check "without a release it refuses" fails restore --replace-live "$work/some.dump"
check "and touches nothing" test ! -e "$work/docker.log"

echo '2026-01-01T00:00:00Z backsha frontsha infrasha' >"$work/releases.log"
check "a restore succeeds" restore "$work/some.dump"
check "the live release is migrated and replayed on the restored database" \
  logged '^backsha frontsha compose .*POSTGRES_DB=tariff_restore migrate python manage.py deletion_ledger replay$'
check "after loading" test "$(line pg_restore)" -lt "$(line 'manage.py migrate --noinput')"
check "after migrating" test "$(line 'manage.py migrate --noinput')" -lt "$(line 'deletion_ledger replay')"

check "with a ledger file" restore --replace-live --ledger "$work/ledger" "$work/some.dump"
check "it is given to the replay" grep -q '^7 ' "$work/stdin"
check "with the worker stopped" logged 'stop tariff-tariff-worker-1'
check "on the live database" logged 'POSTGRES_DB=tariff migrate python manage.py deletion_ledger replay --stdin'

check "a missing ledger file is refused" fails restore --ledger "$work/none" "$work/some.dump"

check "a media tar without --replace-live is refused" fails restore --media "$work/media.tar" "$work/some.dump"
check "and touches nothing" test ! -e "$work/docker.log"
check "a missing media file is refused" fails restore --replace-live --media "$work/none" "$work/some.dump"
check "a restore with media succeeds" restore --replace-live --media "$work/media.tar" "$work/some.dump"
check "the pictures are back" test -s "$work/media-live/0123456789abcdef0123456789abcdef.png"
check "after the database" test "$(line pg_restore)" -lt "$(line 'tar --extract')"
check "through the live release's image" logged '^backsha frontsha compose .*run --rm --no-deps -T migrate tar --extract'
rm -f -- "$work"/media-live/*
check "a failed unpack fails the restore" fails env TAR_FAILS=1 PATH="$work/bin:$PATH" TARIFF_CONFIG="$work/server.env" "$repo/scripts/restore.sh" --replace-live --media "$work/media.tar" "$work/some.dump"
check "a restore without media leaves the volume alone" restore --replace-live "$work/some.dump"
check "nothing was unpacked" test -z "$(ls -A "$work/media-live")"

export REPLAY_FAILS=1
check "a failed replay fails the restore" fails restore "$work/some.dump"
check "and says so" grep -q 'NOT deleted' "$work/out"

exit $((failures > 0))
