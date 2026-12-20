#!/usr/bin/env bash
# deploy.sh <back_tag> <front_tag> <infra_sha>
#
# All three are full git commit SHAs. As an SSH forced command, they arrive in
# SSH_ORIGINAL_COMMAND. A release that does not become healthy is replaced by
# the last one that did.
#
# The script checks out its own repository, so everything is in functions and
# the last line is read and run as one.
set -o errexit -o nounset -o pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
config=${TARIFF_CONFIG:-$HOME/tariff/server.env}
state=$(dirname "$config")
releases=$state/releases.log
health_timeout=${HEALTH_TIMEOUT:-120}
# The image tags of the release being tried or restored.
back='' front=''

die() {
  echo "deploy: $*" >&2
  exit 1
}

log() {
  echo "deploy: $*"
}

# A value from the env file, or the second argument if it is not set there.
setting() {
  local value
  value=$(sed -n "s/^$1=//p" "$config" | tail -n 1)
  value=${value:-${2:-}}
  [[ -n $value ]] || die "$1 is not set in $config"
  printf '%s' "$value"
}

compose() {
  BACK_TAG=$back FRONT_TAG=$front \
    docker compose --file "$repo/compose.production.yml" --env-file "$config" "$@"
}

checkout() {
  git -C "$repo" checkout --quiet --detach "$1"
}

dump_database() {
  local file
  file=$(setting BACKUP_DIR)/pre-migration-$(date -u +%Y%m%dT%H%M%SZ).dump
  log "pending migrations; dumping the database to $file"
  compose exec -T tariff-postgres \
    pg_dump --username tariff --format custom tariff >"$file.part" || return 1
  [[ -s $file.part ]] || return 1
  mv "$file.part" "$file"
  # Retention lives in backup.sh; a failed prune must not stop the deploy.
  "$repo/scripts/backup.sh" prune || log "could not prune old dumps"
}

# Everything that leaves the running application containers alone.
prepare() {
  compose pull --quiet --policy missing \
    tariff-django tariff-front tariff-postgres tariff-elasticsearch \
    tariff-redis ||
    die "could not pull the images"
  compose up --detach --wait tariff-postgres || die "postgres is not healthy"
  # The check also fails if it cannot run; an extra dump does no harm.
  if ! compose run --rm -T migrate python manage.py migrate --check >/dev/null 2>&1; then
    dump_database || die "the database dump failed; nothing was migrated"
    compose run --rm -T migrate || die "migrate failed"
  fi
}

# Write the site block, keeping the old one if Caddy rejects the new one.
update_caddy() {
  local container dir caddyfile site
  container=$(setting CADDY_CONTAINER)
  dir=$(setting CADDY_SITES_DIR)
  caddyfile=$(setting CADDY_CONFIG /etc/caddy/Caddyfile)
  site=$dir/tariff.caddy

  # An empty file imports as nothing, so it stands for "there was none".
  if [[ -f $site ]]; then
    cp "$site" "$site.bak" || return 1
  else
    : >"$site.bak" || return 1
  fi

  if "$repo/scripts/render-caddy.sh" "$(setting SITE_HOSTS)" >"$site" &&
    docker exec "$container" caddy validate --config "$caddyfile" --adapter caddyfile >/dev/null &&
    docker exec "$container" caddy reload --config "$caddyfile" --adapter caddyfile >/dev/null; then
    return 0
  fi
  cp "$site.bak" "$site"
  log "Caddy did not take the new site block; the previous one is back"
  return 1
}

# Whether Caddy on this host answers 200 for the public name.
responds() {
  local host=$1 port=$2 path=$3 code
  code=$(curl --silent --max-time 5 --resolve "$host:$port:127.0.0.1" \
    --output /dev/null --write-out '%{http_code}' "https://$host:$port$path") || return 1
  [[ $code == 200 ]]
}

# Whether the release being started or restored has a worker; older ones do not.
has_worker() {
  grep -qx tariff-worker <<<"$(compose config --services)"
}

# Replace the worker and wait until it takes jobs. It cannot without Redis, and
# a Redis outage must not fail a release: then it is only started.
switch_worker() {
  has_worker || return 0
  compose up --detach --wait --wait-timeout "$health_timeout" tariff-worker &&
    return 0
  if [[ $(compose exec -T tariff-redis redis-cli ping 2>/dev/null) == PONG ]]; then
    return 1
  fi
  log "Redis does not answer; the worker could not be checked"
}

# Replace the containers and check them; fail if not healthy in time.
switch() {
  local deadline hosts host port
  deadline=$((SECONDS + health_timeout))
  hosts=$(setting SITE_HOSTS)
  host=${hosts%%,*}
  port=$(setting HTTPS_PORT 443)

  # Search is not part of the health check, so Elasticsearch is not waited for.
  compose up --detach tariff-elasticsearch || return 1
  compose up --detach --wait --wait-timeout "$health_timeout" \
    tariff-django tariff-front || return 1
  switch_worker || return 1
  update_caddy || return 1
  until responds "$host" "$port" /api/health/ && responds "$host" "$port" /; do
    if ((SECONDS >= deadline)); then
      log "https://$host did not answer 200 within ${health_timeout}s"
      return 1
    fi
    sleep 3
  done
}

# Append to the release log, keeping the last ten.
record() {
  local lines
  touch "$releases"
  lines=$(
    cat "$releases"
    echo "$(date -u +%FT%TZ) $back $front $1"
  )
  tail -n 10 <<<"$lines" >"$releases"
}

check_config() {
  local key dir
  [[ -r $config ]] || die "cannot read $config"
  for key in SITE_HOSTS DJANGO_SECRET_KEY POSTGRES_PASSWORD BACKUP_DIR \
    CADDY_CONTAINER CADDY_SITES_DIR; do
    setting "$key" >/dev/null
  done
  for key in BACKUP_DIR CADDY_SITES_DIR; do
    dir=$(setting "$key")
    [[ -d $dir && -w $dir ]] || die "$key is not a writable directory: $dir"
  done
}

main() {
  local -a args=("$@")
  if [[ $# -eq 0 && -n ${SSH_ORIGINAL_COMMAND:-} ]]; then
    read -r -a args <<<"$SSH_ORIGINAL_COMMAND"
  fi
  [[ ${#args[@]} -eq 3 ]] || die "usage: deploy.sh <back_tag> <front_tag> <infra_sha>"
  local arg
  for arg in "${args[@]}"; do
    [[ $arg =~ ^[0-9a-f]{40}$ ]] || die "not a full commit SHA: ${arg@Q}"
  done
  local infra=${args[2]}
  check_config

  # Lock, check out the commit and start again with its deploy logic.
  if [[ -z ${TARIFF_DEPLOY_CHECKED_OUT:-} ]]; then
    exec 9>"$state/deploy.lock"
    flock --nonblock 9 || die "another deploy is running"
    git -C "$repo" fetch --quiet origin
    git -C "$repo" merge-base --is-ancestor "$infra" origin/main 2>/dev/null ||
      die "$infra is not on main"
    checkout "$infra"
    TARIFF_DEPLOY_CHECKED_OUT=1 exec "$repo/scripts/deploy.sh" "${args[@]}"
  fi

  back=${args[0]} front=${args[1]}
  log "deploying back $back, front $front, infra $infra"
  prepare
  if switch; then
    record "$infra"
    log "done"
    return
  fi

  compose logs --no-color --tail 50 tariff-django tariff-front >&2 || true
  compose logs --no-color --tail 50 tariff-worker >&2 || true
  [[ -s $releases ]] || die "not healthy, and there is no earlier release to return to"
  local _ previous_infra
  read -r _ back front previous_infra < <(tail -n 1 "$releases")
  log "not healthy; returning to back $back, front $front, infra $previous_infra"
  # Removed while this commit still names it: a release without a worker would
  # otherwise leave the new one running.
  compose rm --stop --force tariff-worker || log "could not remove the worker"
  checkout "$previous_infra"
  # No migrate: migrations stay compatible with the release before them.
  switch || die "could not restore the earlier release cleanly; check the site"
  die "rolled back; the new release was not healthy"
}

main "$@"; exit
