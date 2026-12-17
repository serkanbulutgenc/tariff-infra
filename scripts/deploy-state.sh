#!/usr/bin/env bash
# Deploy bookkeeping for .github/workflows/deploy.yml, kept in GitHub:
#
#   plan      decide which back/front/infra commits to deploy; may say "skip"
#   record    note a successful deploy as a GitHub Deployment
#   followup  ask for another deploy of an app whose newest image was missed
#
# What is live is the newest successful Deployment of the "production"
# environment: asking the server would not do, because the end-to-end gate has
# to test the exact pair before anything is sent there. An app's newest image is
# the head of its last successful "Publish image" run on main.
#
# Input (environment): GH_TOKEN, GITHUB_REPOSITORY, GITHUB_OUTPUT, and for plan:
#   EVENT (repository_dispatch|push|workflow_dispatch), APP (back|front),
#   IN_BACK, IN_FRONT, IN_INFRA (inputs of a manual run), INFRA_SHA.
set -o errexit -o nounset -o pipefail

owner=${GITHUB_REPOSITORY%%/*}
environment=production
sha_pattern='^[0-9a-f]{40}$'

die() {
  echo "deploy-state: $*" >&2
  exit 1
}

output() {
  echo "$1=$2" >>"${GITHUB_OUTPUT:-/dev/stdout}"
}

# "<sha> <time>" of the head of the app's last successful publish run on main.
newest() {
  local line
  line=$(gh api "repos/$owner/tariff-$1/actions/workflows/publish.yml/runs?branch=main&event=push&status=success&per_page=1" \
    --jq '.workflow_runs[0] | select(. != null) | "\(.head_sha) \(.updated_at)"')
  [[ -n $line ]] || die "tariff-$1 has no successful image publish on main"
  echo "$line"
}

# The newest successful deployment as one line of JSON, or nothing.
live() {
  local id state
  for id in $(gh api "repos/$GITHUB_REPOSITORY/deployments?environment=$environment&per_page=30" --jq '.[].id'); do
    state=$(gh api "repos/$GITHUB_REPOSITORY/deployments/$id/statuses" --jq '.[0].state // empty')
    if [[ $state == success ]]; then
      gh api "repos/$GITHUB_REPOSITORY/deployments/$id" \
        --jq '{created_at, payload: (.payload | if type == "string" then fromjson else . end)}' |
        tr -d '\n'
      return
    fi
  done
}

# When the last manual deploy was made: later images are newer than its choice.
manual_at() {
  local id state
  for id in $(gh api "repos/$GITHUB_REPOSITORY/deployments?environment=$environment&per_page=30" --jq '.[].id'); do
    state=$(gh api "repos/$GITHUB_REPOSITORY/deployments/$id/statuses" --jq '.[0].state // empty')
    [[ $state == success ]] || continue
    gh api "repos/$GITHUB_REPOSITORY/deployments/$id" \
      --jq 'select((.payload | if type == "string" then fromjson else . end).source == "manual") | .created_at' |
      grep . && return
  done
  echo 1970-01-01T00:00:00Z
}

# A commit given in full or abbreviated, as the full SHA of that repo.
expand() {
  local repo=$1 sha=$2
  [[ $sha =~ ^[0-9a-f]{7,40}$ ]] || die "not a commit SHA: ${sha@Q}"
  gh api "repos/$owner/$repo/commits/$sha" --jq .sha
}

image_exists() {
  docker manifest inspect "ghcr.io/$owner/tariff-$1:$2" >/dev/null 2>&1 ||
    die "ghcr.io/$owner/tariff-$1:$2 does not exist"
}

plan() {
  local now cur_back='' cur_front='' back front infra source=auto skip=false
  now=$(live)
  if [[ -n $now ]]; then
    cur_back=$(jq -r .payload.back <<<"$now")
    cur_front=$(jq -r .payload.front <<<"$now")
  fi
  # Before the first deploy there is nothing to keep: take the newest of both.
  back=${cur_back:-$(newest back | cut -d' ' -f1)}
  front=${cur_front:-$(newest front | cut -d' ' -f1)}
  infra=$INFRA_SHA

  case $EVENT in
    repository_dispatch)
      case $APP in
        back) back=$(newest back | cut -d' ' -f1) ;;
        front) front=$(newest front | cut -d' ' -f1) ;;
        *) die "unknown app: ${APP@Q}" ;;
      esac
      # Another run already deployed what this one came for.
      if [[ $back == "$cur_back" && $front == "$cur_front" ]]; then skip=true; fi
      ;;
    workflow_dispatch)
      [[ -z $IN_BACK ]] || { back=$(expand tariff-back "$IN_BACK"); source=manual; }
      [[ -z $IN_FRONT ]] || { front=$(expand tariff-front "$IN_FRONT"); source=manual; }
      [[ -z $IN_INFRA ]] || { infra=$(expand tariff-infra "$IN_INFRA"); source=manual; }
      ;;
    push) ;;
    *) die "unexpected event: ${EVENT@Q}" ;;
  esac

  for sha in "$back" "$front" "$infra"; do
    [[ $sha =~ $sha_pattern ]] || die "not a full commit SHA: ${sha@Q}"
  done
  if [[ $skip == false ]]; then
    image_exists back "$back"
    image_exists front "$front"
  fi
  output back "$back"
  output front "$front"
  output infra "$infra"
  output source "$source"
  output skip "$skip"
  output previous_back "${cur_back:-none}"
  output previous_front "${cur_front:-none}"
}

record() {
  local payload
  # shellcheck disable=SC2153 # BACK, FRONT, INFRA and SOURCE come from the workflow
  payload=$(jq -n --arg back "$BACK" --arg front "$FRONT" --arg infra "$INFRA" --arg source "$SOURCE" \
    '{ref: $infra, environment: "production", auto_merge: false, required_contexts: [],
      description: "Deployed by the deploy workflow",
      payload: {back: $back, front: $front, infra: $infra, source: $source}}')
  local id
  id=$(gh api --method POST "repos/$GITHUB_REPOSITORY/deployments" --input - <<<"$payload" --jq .id)
  gh api --method POST "repos/$GITHUB_REPOSITORY/deployments/$id/statuses" \
    -f state=success -f environment_url="https://$SITE_HOST" >/dev/null
  echo "recorded deployment $id"
}

# After a deploy made without a choice of versions: an app whose newest image is
# not the deployed one, and was published after the last manual deploy, was
# missed (a queued run replaced by a newer one). Ask for it again.
followup() {
  local app head time live_sha now manual
  now=$(live)
  manual=$(manual_at)
  for app in back front; do
    read -r head time < <(newest "$app")
    live_sha=$(jq -r ".payload.$app" <<<"$now")
    if [[ $head != "$live_sha" && $time > $manual ]]; then
      echo "tariff-$app: $head was published after the last deploy; asking for it"
      gh api --method POST "repos/$GITHUB_REPOSITORY/dispatches" \
        -f event_type=deploy -f "client_payload[app]=$app" -f "client_payload[sha]=$head" >/dev/null
    fi
  done
}

case ${1:-} in
  plan) plan ;;
  record) record ;;
  followup) followup ;;
  *) die "usage: deploy-state.sh plan|record|followup" ;;
esac
