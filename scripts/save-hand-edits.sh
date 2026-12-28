#!/usr/bin/env bash
# save-hand-edits.sh <year> [out dir]
#
# Save the hand edits of one Cetvel Sürümü to CSV, on the server, before the next
# year's is published: of them only Açıklama edits carry over, so those are left
# out. It only reads the database. See docs/yearly-tariff.md.
#
# Writes two files to the out dir (default ~/tariff/hand-edits):
#   hand-edits-<year>-<UTC>-history.csv  every Düzeltme Kaydı, oldest first
#   hand-edits-<year>-<UTC>-net.csv      one row per value: what it was before
#                                        the first edit and after the last one.
#                                        Values edited back are left out. Check each
#                                        against next year's sources: redo only
#                                        what is still wrong there.
# A blank code means a Bölüm (section_no) or a membership (group_code, country).
set -o errexit -o nounset -o pipefail
umask 077

postgres=${POSTGRES_CONTAINER:-tariff-tariff-postgres-1}
# The files being written, removed if the script stops half way.
history='' net=''
trap 'rm -f -- ${history:+"$history.part"} ${net:+"$net.part"}' EXIT

die() {
  echo "save-hand-edits: $*" >&2
  exit 1
}

query() {
  docker exec "$postgres" psql -U tariff -d tariff -X -v ON_ERROR_STOP=1 \
    --tuples-only --no-align -c "$1"
}

[[ $# -ge 1 && $# -le 2 && $1 =~ ^[0-9]{4}$ ]] ||
  die "usage: save-hand-edits.sh <year> [out dir]"
year=$1
dir=${2:-$HOME/tariff/hand-edits}

found=$(query "select count(*) from tariff_edition where year = $year") ||
  die "could not read the database in $postgres"
[[ $found == 1 ]] || die "there is no $year Cetvel Sürümü"

edits="from tariff_correction c join tariff_edition e on e.id = c.edition_id
  where e.year = $year and c.field <> 'description'"
key="c.code, c.section_no, c.field, c.group_code, c.country"
net_rows="select $key,
    (array_agg(c.old order by c.created_at, c.id))[1] as old,
    (array_agg(c.new order by c.created_at desc, c.id desc))[1] as new,
    count(*) as edits, max(c.created_at) as last_edited_at
  $edits group by $key"
net_rows="select * from ($net_rows) n where old <> new"

mkdir -p -- "$dir"
stem=$dir/hand-edits-$year-$(date -u +%Y%m%dT%H%M%SZ)
history=$stem-history.csv
net=$stem-net.csv

query "copy (select $key, c.old, c.new, c.created_at $edits
  order by c.created_at, c.id) to stdout with (format csv, header)" >"$history.part"
query "copy ($net_rows order by field, code, section_no, group_code, country)
  to stdout with (format csv, header)" >"$net.part"
counts=$(query "select n.field || ': ' || count(*) from ($net_rows) n
  group by n.field order by n.field")

mv -- "$history.part" "$history"
mv -- "$net.part" "$net"

echo "save-hand-edits: wrote $history"
echo "save-hand-edits: wrote $net"
if [[ -z $counts ]]; then
  echo "save-hand-edits: nothing to check for $year"
else
  echo "save-hand-edits: values to check, by field:"
  printf '  %s\n' "${counts//$'\n'/$'\n'  }"
fi
