#!/usr/bin/env bash
# rehearse-deploy.sh <back_tag> <front_tag>
#
# Run deploy.sh on this machine against a stand-in Caddy and a throwaway clone of
# the committed HEAD: first deploy, data import, redeploy and every rollback.
# Both images must be pullable or already tagged locally, and ../tariff-back (or
# TARIFF_BACK_DIR) must have the back tag's commit. COMPOSE_PROJECT_NAME renames
# the stack, "tariff" otherwise.
#
# deploy.sh's curl is replaced by a fake that sends nothing, so the real HTTP
# check is NOT exercised. Routing is checked from inside the front container.
set -o errexit -o nounset -o pipefail

[[ $# -eq 2 ]] || {
  echo "usage: rehearse-deploy.sh <back_tag> <front_tag>" >&2
  exit 2
}
back=$1 front=$2
src=$(cd "$(dirname "$0")/.." && pwd)
front_repo=ghcr.io/serkanbulutgenc/tariff-front
back_repo=ghcr.io/serkanbulutgenc/tariff-back
back_dir=${TARIFF_BACK_DIR:-$src/../tariff-back}
project=${COMPOSE_PROJECT_NAME:-tariff}
unhealthy=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
noworker=dddddddddddddddddddddddddddddddddddddddd
badpage=cccccccccccccccccccccccccccccccccccccccc

# It creates and destroys these, so it must not find them already there.
if docker network inspect caddy-net >/dev/null 2>&1 ||
  [[ -n $(docker volume ls --quiet --filter label=com.docker.compose.project="$project") ]]; then
  echo "refusing to run: caddy-net or the $project stack's volumes already exist" >&2
  exit 1
fi

work=$(mktemp -d)
mkdir -p "$work/caddy/sites" "$work/backups" "$work/state" "$work/bin"
config=$work/state/server.conf

compose() {
  BACK_TAG=$back FRONT_TAG=$front docker compose \
    --file "$work/server/compose.production.yml" --env-file "$config" "$@"
}

cleanup() {
  compose down --volumes >/dev/null 2>&1 || true
  docker stop tariff-rehearsal-caddy >/dev/null 2>&1 || true
  docker network rm caddy-net >/dev/null 2>&1 || true
  docker rmi "$front_repo:$unhealthy" "$front_repo:$badpage" "$back_repo:$noworker" >/dev/null 2>&1 || true
  echo "left behind: $work"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  tail -n 30 "$work/last.log" >&2 || true
  docker logs --tail 30 "$project-tariff-django-1" >&2 || true
  docker exec "$project-tariff-postgres-1" psql -U tariff -d tariff -tAc "select count(*) from tariff_node" >&2 || true
  exit 1
}

git clone --quiet "$src" "$work/origin"
git -C "$work/origin" checkout --quiet -B main "$(git -C "$src" rev-parse HEAD)"
git clone --quiet --branch main "$work/origin" "$work/server"
infra=$(git -C "$work/server" rev-parse HEAD)
for file in tree.json rates.csv groups.csv; do
  git -C "$back_dir" show "$back:tests/fixtures/synthetic/$file" >"$work/$file"
done

printf '{\n\tlocal_certs\n}\nimport sites/*.caddy\n' >"$work/caddy/Caddyfile"
printf '%s\n' \
  SITE_HOSTS=tariff.test \
  DJANGO_SECRET_KEY=rehearsal-only-not-a-secret-0123456789abcdef0123456789 \
  POSTGRES_PASSWORD=rehearsal-only \
  "BACKUP_DIR=$work/backups" \
  CADDY_CONTAINER=tariff-rehearsal-caddy \
  "CADDY_SITES_DIR=$work/caddy/sites" >"$config"

# The fake curl: answers 500 while the front container runs the "bad page" tag.
cat >"$work/bin/curl" <<EOF
#!/usr/bin/env bash
image=\$(docker inspect --format '{{.Config.Image}}' "$project-tariff-front-1")
if [[ \$image == *:$badpage ]]; then printf 500; else printf 200; fi
EOF
chmod +x "$work/bin/curl"

compose pull --quiet --policy missing tariff-front
docker tag "$front_repo:$front" "$front_repo:$badpage"
# The Caddy image has no node, so the front healthcheck can never pass.
docker pull --quiet caddy:2 >/dev/null
docker tag caddy:2 "$front_repo:$unhealthy"

# The back end with a worker that never connects.
printf '%s\n' "FROM $back_repo:$back" 'USER root' \
  'RUN printf "#!/bin/sh\nexec sleep infinity\n" >/app/.venv/bin/celery' 'USER django' |
  docker build --quiet --tag "$back_repo:$noworker" - >/dev/null

docker network create caddy-net >/dev/null
docker run --detach --rm --name tariff-rehearsal-caddy --network caddy-net \
  --network-alias tariff.test --volume "$work/caddy:/etc/caddy" caddy:2 >/dev/null

export PATH="$work/bin:$PATH" TARIFF_CONFIG="$config" HEALTH_TIMEOUT=60
[[ $(command -v curl) == "$work/bin/curl" ]] || fail "the fake curl is not first on PATH"

# expect <exit status> <message in the output> <command...>
expect() {
  local want=$1 message=$2 got=0
  shift 2
  "$@" >"$work/last.log" 2>&1 || got=$?
  [[ $got -eq $want ]] || fail "exit $got, expected $want: $message"
  grep -qF "$message" "$work/last.log" || fail "no '$message' in the output"
  echo "ok: $message"
}

worker() {
  docker inspect --format "$1" "$project-tariff-worker-1"
}

running_front() {
  docker inspect --format '{{.Config.Image}}' "$project-tariff-front-1"
}

# Fetch a path through the stand-in Caddy and require a status and a text.
page() {
  docker exec --env NODE_TLS_REJECT_UNAUTHORIZED=0 --env NODE_NO_WARNINGS=1 \
    "$project-tariff-front-1" node -e '
    const [path, status, text] = process.argv.slice(1);
    fetch("https://tariff.test" + path, { redirect: "manual" }).then(async (r) => {
      const ok = String(r.status) === status && (await r.text()).includes(text);
      console.log(ok ? "ok:" : "FAIL:", path, r.status, text);
      process.exit(ok ? 0 : 1);
    });
  ' "$@" || fail "page $1"
}

deploy=$work/server/scripts/deploy.sh
dumps() {
  find "$work/backups" -name '*.dump' | wc -l
}

expect 1 "not a full commit SHA" "$deploy" "$back" "$front" main
expect 1 "is not on main" "$deploy" "$back" "$front" "$unhealthy"
expect 0 "deploy: done" env SSH_ORIGINAL_COMMAND="$back $front $infra" "$deploy"
[[ $(dumps) -eq 1 ]] || fail "expected a dump before the first migration"
page /api/health/ 200 ok
page /admin 301 ""
page / 200 "henüz yayınlanmadı"
page /robots.txt 200 "Sitemap: https://tariff.test/sitemap.xml"

# Loading data, as documented in docs/server-setup.md.
for file in tree.json rates.csv groups.csv; do
  docker cp "$work/$file" "$project-tariff-django-1:/tmp/$file"
done
docker exec "$project-tariff-django-1" python manage.py import_tariff /tmp/tree.json --edition 2026
docker exec "$project-tariff-django-1" python manage.py import_rates /tmp/rates.csv --edition 2026
# Publishing builds the search index; deploy.sh does not wait for Elasticsearch.
compose up --detach --wait tariff-elasticsearch >/dev/null 2>&1
docker exec "$project-tariff-django-1" python manage.py publish_edition 2026
page / 200 "Sentetik"
page /bolum/1 200 "Sentetik"
page "/ara?q=cay" 200 "Kahve, çay"
# The data must survive new containers. Django is recreated too: it would
# otherwise answer its next request with the connection to the old postgres.
compose up --detach --wait --force-recreate tariff-postgres tariff-django >/dev/null 2>&1
page /bolum/1 200 "Sentetik"

expect 0 "deploy: done" "$deploy" "$back" "$front" "$infra"
[[ $(dumps) -eq 1 ]] || fail "dumped with nothing to migrate"

[[ $(worker '{{.State.Health.Status}}') == healthy ]] || fail "the worker is not healthy"

expect 1 "rolled back" "$deploy" "$noworker" "$front" "$infra"
[[ $(worker '{{.Config.Image}}') == *:"$back" ]] || fail "the previous worker is not running"
[[ $(worker '{{.State.Health.Status}}') == healthy ]] || fail "the restored worker is not healthy"

expect 1 "rolled back" "$deploy" "$back" "$unhealthy" "$infra"
[[ $(running_front) == *:"$front" ]] || fail "the previous front is not running"

# A newer infra commit, so that the rollback also has to check out the old one.
git -C "$work/origin" -c user.name=rehearsal -c user.email=rehearsal@invalid \
  commit --quiet --allow-empty -m newer
newer=$(git -C "$work/origin" rev-parse HEAD)
expect 1 "did not answer 200" "$deploy" "$back" "$badpage" "$newer"
[[ $(running_front) == *:"$front" ]] || fail "the previous front is not running"
[[ $(git -C "$work/server" rev-parse HEAD) == "$infra" ]] || fail "infra not rolled back"

# Another site's block clashes with a new host name, so Caddy rejects ours.
echo 'other.test {
}' >"$work/caddy/sites/other.caddy"
cp "$work/caddy/sites/tariff.caddy" "$work/before.caddy"
sed -i 's/^SITE_HOSTS=.*/SITE_HOSTS=tariff.test,other.test/' "$config"
expect 1 "Caddy did not take the new site block" "$deploy" "$back" "$front" "$infra"
cmp -s "$work/before.caddy" "$work/caddy/sites/tariff.caddy" || fail "site block not restored"
page /bolum/1 200 "Sentetik"

[[ $(wc -l <"$work/state/releases.log") -eq 2 ]] || fail "only good releases belong in the log"
echo "rehearsal passed"
