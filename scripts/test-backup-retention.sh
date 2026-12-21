#!/usr/bin/env bash
# Tests for the age limit in backup.sh, with docker and rclone faked.
set -o errexit -o nounset -o pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/bin" "$work/dumps" "$work/remote" "$work/media"
echo picture >"$work/media/0123456789abcdef0123456789abcdef.png"
failures=0

cat >"$work/bin/docker" <<'FAKE'
#!/usr/bin/env bash
if [[ $* == *" tar --create "* ]]; then
  [[ -z ${MEDIA_FAILS:-} ]] || exit 1
  # A real tar, as the container's would be, of what the test put in "media".
  tar --create --file - --directory "$MEDIA_SRC" .
elif [[ $* == *"deletion_ledger show"* ]]; then
  [[ -z ${LEDGER_FAILS:-} ]] || exit 1
  echo "7 2026-01-01T00:00:00+00:00"
elif [[ $* == *pg_dump* ]]; then
  [[ -z ${PG_DUMP_FAILS:-} ]] || exit 1
  echo dump
fi
FAKE
cat >"$work/bin/rclone" <<'FAKE'
#!/usr/bin/env bash
case $1 in
  lsf)
    # lsf --files-only --include <pattern> <remote>
    # shellcheck disable=SC2053
    for file in "$REMOTE_DIR"/*; do
      name=${file##*/}
      [[ -e $file && $name == $4 ]] && echo "$name"
    done
    exit 0
    ;;
  copyto) cp "$2" "$REMOTE_DIR/${3##*/}" ;;
  deletefile) rm "$REMOTE_DIR/${!###*/}" ;;
esac
FAKE
cat >"$work/bin/age" <<'FAKE'
#!/usr/bin/env bash
# age --encrypt --recipient <key> --output <file> [<input>]
if (($# > 5)); then cp "$6" "$5"; else cat >"$5"; fi
FAKE
chmod +x "$work"/bin/*

printf 'BACKUP_DIR=%s\nBACKUP_AGE_RECIPIENT=age1test\nBACKUP_RCLONE_REMOTE=fake:dumps\n' \
  "$work/dumps" >"$work/server.env"

# "prune" reaches it through check, which shellcheck cannot follow.
# shellcheck disable=SC2120,SC2119
backup() {
  PATH=$work/bin:$PATH TARIFF_CONFIG=$work/server.env REMOTE_DIR=$work/remote \
    MEDIA_SRC=$work/media \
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
newest_media() { find "$work/remote" -name 'nightly-*.media.age' | sort | tail -n 1; }
has_picture() { tar --list --file "$1" | grep -q 0123456789abcdef0123456789abcdef.png; }
uploaded() { compgen -G "$work/remote/nightly-*.$1.age" >/dev/null; }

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

reset
old_ledger=$work/remote/$(named nightly 35 ledger.age)
touch "$old_ledger" "$work/remote/$(named nightly 2 ledger.age)"
check "a run with the ledger succeeds" backup
check "the dump is uploaded" uploaded dump
check "the ledger is uploaded beside it" grep -q '^7 ' "$work"/remote/nightly-*.ledger.age
check "an old ledger copy is removed" gone "$old_ledger"
check "no encrypted copy is left here" test -z "$(find "$work/dumps" -name '*.age')"

reset
# shellcheck disable=SC2119
if LEDGER_FAILS=1 backup; then check "the run fails without the ledger" false; fi
check "no empty ledger is uploaded" gone "$(echo "$work"/remote/nightly-*.ledger.age)"

reset
old_media=$work/remote/$(named nightly 35 media.age)
touch "$old_media" "$work/remote/$(named nightly 2 media.age)"
check "a run with media succeeds" backup
check "the media is uploaded beside the dump" uploaded media
check "as a tar of the folder" has_picture "$(newest_media)"
check "an old media copy is removed" gone "$old_media"
check "no encrypted copy is left here" test -z "$(find "$work/dumps" -name '*.age')"

reset
# shellcheck disable=SC2119
if MEDIA_FAILS=1 backup; then check "the run fails without the media" false; fi
check "no empty media copy is uploaded" gone "$(echo "$work"/remote/nightly-*.media.age)"

if ((failures)); then
  echo "$failures failed; last output:"
  cat "$work/log"
  exit 1
fi
