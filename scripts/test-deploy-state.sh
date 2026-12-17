#!/usr/bin/env bash
# Tests scripts/deploy-state.sh against a fake gh and docker: no network, no GitHub.
set -o errexit -o nounset -o pipefail

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin" "$work/data"
failures=0

# A gh that answers from files in $FAKE and logs dispatches.
cat >"$work/bin/gh" <<'FAKE'
#!/usr/bin/env bash
path='' expr=. method=GET
shift # "api"
while (($#)); do
  case $1 in
    --method) method=$2; shift 2 ;;
    --jq) expr=$2; shift 2 ;;
    --input | -f) [[ $1 == -f ]] && fields+=("$2"); shift 2 ;;
    *) [[ -z $path ]] && path=$1; shift ;;
  esac
done
if [[ $method == POST && $path == */dispatches ]]; then
  echo "${fields[*]}" >>"$FAKE/dispatches.log"
  exit 0
fi
case $path in
  */deployments\?*) file=deployments.json ;;
  */deployments/*/statuses) id=${path%/statuses}; file=status_${id##*/}.json ;;
  */deployments/*) file=deployment_${path##*/}.json ;;
  */tariff-back/actions/*) file=runs_back.json ;;
  */tariff-front/actions/*) file=runs_front.json ;;
  *) echo "fake gh: unexpected $path" >&2; exit 1 ;;
esac
jq -r "$expr" "$FAKE/$file"
FAKE
printf '#!/usr/bin/env bash\nexit 0\n' >"$work/bin/docker"
chmod +x "$work/bin/gh" "$work/bin/docker"

INFRA_SHA=$(printf 'c%.0s' {1..40})
export FAKE=$work/data PATH=$work/bin:$PATH GITHUB_REPOSITORY=owner/tariff-infra
export GITHUB_OUTPUT=$work/output INFRA_SHA
b1=$(printf 'a%.0s' {1..40}) b2=$(printf 'b%.0s' {1..40}) f1=$(printf 'e%.0s' {1..40}) f2=$(printf 'f%.0s' {1..40})

reset() {
  rm -f "${FAKE:?}"/* "$GITHUB_OUTPUT"
  echo '[]' >"$FAKE/deployments.json"
}
runs() { # app sha time
  echo "{\"workflow_runs\":[{\"head_sha\":\"$2\",\"updated_at\":\"$3\"}]}" >"$FAKE/runs_$1.json"
}
deployed() { # id back front source created_at (newest first: call in that order)
  local list
  list=$(jq -c ". + [{id: $1}]" "$FAKE/deployments.json")
  echo "$list" >"$FAKE/deployments.json"
  echo '[{"state":"success"}]' >"$FAKE/status_$1.json"
  jq -n --arg b "$2" --arg f "$3" --arg s "$4" --arg t "$5" \
    '{created_at: $t, payload: {back: $b, front: $f, infra: "x", source: $s}}' >"$FAKE/deployment_$1.json"
}
check() { # description, actual, expected
  if [[ $2 == "$3" ]]; then echo "ok    $1"; else echo "FAIL  $1: got '$2', wanted '$3'"; failures=$((failures + 1)); fi
}
planned() { # event app -> value of an output
  : >"$GITHUB_OUTPUT"
  EVENT=$1 APP=$2 IN_BACK=${3:-} IN_FRONT='' IN_INFRA='' "$here/deploy-state.sh" plan
}
out() { sed -n "s/^$1=//p" "$GITHUB_OUTPUT"; }

reset; runs back "$b1" 2026-01-01T10:00:00Z; runs front "$f1" 2026-01-01T10:00:00Z
planned push ''
check "first deploy takes the newest of both" "$(out back) $(out front)" "$b1 $f1"

reset; deployed 1 "$b1" "$f1" auto 2026-01-01T10:00:00Z
runs back "$b1" 2026-01-01T10:00:00Z; runs front "$f2" 2026-01-01T11:00:00Z
planned repository_dispatch front
check "a front image leaves back as deployed" "$(out back) $(out front) $(out skip)" "$b1 $f2 false"

reset; deployed 1 "$b1" "$f1" auto 2026-01-01T10:00:00Z
runs back "$b1" 2026-01-01T10:00:00Z; runs front "$f1" 2026-01-01T10:00:00Z
planned repository_dispatch back
check "a run for what is already live is skipped" "$(out skip)" "true"

reset; deployed 1 "$b1" "$f1" auto 2026-01-01T10:00:00Z
runs back "$b2" 2026-01-01T11:00:00Z; runs front "$f1" 2026-01-01T10:00:00Z
planned push ''
check "a push to infra keeps what is live" "$(out back) $(out front)" "$b1 $f1"

reset; deployed 1 "$b1" "$f1" auto 2026-01-01T10:00:00Z
runs back "$b2" 2026-01-01T11:00:00Z; runs front "$f1" 2026-01-01T10:00:00Z
if planned workflow_dispatch '' 'not-a-sha!' 2>/dev/null; then r=accepted; else r=refused; fi
check "a manual run with a bad commit is refused" "$r" "refused"

echo "-- followup"
reset; deployed 1 "$b1" "$f2" auto 2026-01-01T12:00:00Z
runs back "$b2" 2026-01-01T11:00:00Z; runs front "$f2" 2026-01-01T11:00:00Z
EVENT=x "$here/deploy-state.sh" followup >/dev/null
check "a missed back image is asked for" "$(cat "$FAKE/dispatches.log" 2>/dev/null | tr '\n' ' ')" "event_type=deploy client_payload[app]=back client_payload[sha]=$b2 "

reset; deployed 2 "$b1" "$f2" auto 2026-01-01T12:30:00Z; deployed 1 "$b1" "$f1" manual 2026-01-01T12:00:00Z
runs back "$b2" 2026-01-01T11:00:00Z; runs front "$f2" 2026-01-01T11:00:00Z
"$here/deploy-state.sh" followup >/dev/null
check "an image older than a manual deploy is left alone" "$(cat "$FAKE/dispatches.log" 2>/dev/null || true)" ""

reset; deployed 2 "$b1" "$f2" auto 2026-01-01T12:30:00Z; deployed 1 "$b1" "$f1" manual 2026-01-01T12:00:00Z
runs back "$b2" 2026-01-01T13:00:00Z; runs front "$f2" 2026-01-01T11:00:00Z
"$here/deploy-state.sh" followup >/dev/null
check "an image newer than a manual deploy is asked for" "$(wc -l <"$FAKE/dispatches.log" | tr -d ' ')" "1"

((failures == 0)) || { echo "$failures failed"; exit 1; }
echo "all passed"
