#!/usr/bin/env bash
# Tests for the age limit in backup.sh, with docker and rclone faked.
set -o errexit -o nounset -o pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/bin" "$work/dumps" "$work/remote"
failures=0

cat >"$work/bin/docker" <<'FAKE'
#!/usr/bin/env bash
if [[ $* == *pg_dump* ]]; then
  [[ -z ${PG_DUMP_FAILS:-} ]] || exit 1
  echo dump
fi
FAKE
cat >"$work/bin/rclone" <<'FAKE'
#!/usr/bin/env bash
case $1 in
  lsf) ls "$REMOTE_DIR" ;;
  copyto) cp "$2" "$REMOTE_DIR/${3##*/}" ;;
  deletefile) rm "$REMOTE_DIR/${!###*/}" ;;
esac
FAKE
cat >"$work/bin/age" <<'FAKE'
#!/usr/bin/env bash
cp "${!#}" "$5"
FAKE
chmod +x "$work"/bin/*

printf 'BACKUP_DIR=%s\nBACKUP_AGE_RECIPIENT=age1test\nBACKUP_RCLONE_REMOTE=fake:dumps\n' \
  "$work/dumps" >"$work/server.env"

# "prune" reaches it through check, which shellcheck cannot follow.
# shellcheck disable=SC2120,SC2119
backup() {
  PATH=$work/bin:$PATH TARIFF_CONFIG=$work/server.env REMOTE_DIR=$work/remote \
    "$repo/scripts/backup.sh" "$@" >"$work/log" 2>&1
}

# A dump name made <days> ago.
named() {
  echo "$1-$(date -u -d "-$2 days" +%Y%m%dT%H%M%SZ).$3"
}

reset() {
  rm -f -- "$work"/dumps/* "$work"/remote/*
}

check() {
  local what=$1
  shift
  if "$@"; then
    echo "ok   $what"
  else
    echo "FAIL $what"
    failures=$((failures + 1))
  fi
}

gone() { [[ ! -e $1 ]]; }

make_dumps() {
  old_nightly=$work/dumps/$(named nightly 40 dump)
  old_migration=$work/dumps/$(named pre-migration 31 dump)
  old_part=$work/dumps/$(named nightly 33 dump.part)
  recent=$work/dumps/$(named pre-migration 28 dump)
  old_copy=$work/remote/$(named nightly 35 dump.age)
  recent_copy=$work/remote/$(named nightly 2 dump.age)
  touch "$old_nightly" "$old_migration" "$old_part" "$recent" "$old_copy" "$recent_copy"
}

reset
make_dumps
check "a nightly run succeeds" backup
check "an old nightly dump is removed" gone "$old_nightly"
check "an old pre-migration dump is removed, whatever the count" gone "$old_migration"
check "an old partial dump is removed" gone "$old_part"
check "a dump under the limit is kept" test -e "$recent"
check "an old remote copy is removed" gone "$old_copy"
check "a recent remote copy is kept" test -e "$recent_copy"

reset
make_dumps
export PG_DUMP_FAILS=1
# shellcheck disable=SC2119
if backup; then check "the run fails with pg_dump" false; fi
unset PG_DUMP_FAILS
check "old dumps go when pg_dump fails" gone "$old_migration"
check "old remote copies go when pg_dump fails" gone "$old_copy"

reset
only=$work/dumps/$(named nightly 60 dump)
older=$work/dumps/$(named pre-migration 90 dump)
only_copy=$work/remote/$(named nightly 60 dump.age)
older_copy=$work/remote/$(named nightly 61 dump.age)
touch "$only" "$older" "$only_copy" "$older_copy"
check "prune succeeds" backup prune
check "the newest dump is kept however old" test -e "$only"
check "an older one is not" gone "$older"
check "prune leaves the remote alone" test -e "$older_copy"
# shellcheck disable=SC2119
PG_DUMP_FAILS=1 backup || true
check "the newest remote copy is kept however old" test -e "$only_copy"
check "an older remote copy is not" gone "$older_copy"

if ((failures)); then
  echo "$failures failed; last output:"
  cat "$work/log"
  exit 1
fi
