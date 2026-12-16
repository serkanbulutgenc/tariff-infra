#!/usr/bin/env bash
# One-time server preparation, run on the server by the deploy user from the
# checkout. It checks each prerequisite and prints what to do about the ones
# that are missing; it needs no root and changes only ~/tariff. Run it again
# until it reports no problems. See docs/server-setup.md.
set -o errexit -o nounset -o pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
state=$HOME/tariff
config=$state/server.env
problems=0

ok() {
  echo "  ok       $*"
}

todo() {
  echo "  TO DO    $*"
  problems=$((problems + 1))
}

setting() {
  sed -n "s/^$1=//p" "$config" | tail -n 1
}

fill() {
  sed -i "s|^$1=.*|$1=$2|" "$config"
}

echo "1. Tools"
for tool in docker git curl flock openssl; do
  if command -v "$tool" >/dev/null; then ok "$tool"; else todo "install $tool"; fi
done
if docker compose version >/dev/null 2>&1; then
  ok "docker compose"
else
  todo "install the docker compose plugin, or add this user to the docker group"
fi

echo "2. Elasticsearch kernel setting"
if (($(cat /proc/sys/vm/max_map_count) >= 262144)); then
  ok "vm.max_map_count"
else
  todo "as root:
             echo vm.max_map_count=262144 > /etc/sysctl.d/99-elasticsearch.conf
             sysctl --system"
fi

echo "3. Env file"
mkdir -p "$state"
if [[ ! -e $config ]]; then
  (umask 077 && cp "$repo/env/server.env.example" "$config")
  fill DJANGO_SECRET_KEY "$(openssl rand -hex 32)"
  fill POSTGRES_PASSWORD "$(openssl rand -hex 32)"
  echo "  created $config with new secrets; keep a copy off the server"
fi
for key in SITE_HOSTS DJANGO_SECRET_KEY POSTGRES_PASSWORD BACKUP_DIR \
  CADDY_CONTAINER CADDY_SITES_DIR; do
  if [[ -n $(setting "$key") ]]; then ok "$key"; else todo "set $key in $config"; fi
done

echo "4. Data disk"
backups=$(setting BACKUP_DIR)
if [[ -n $backups && -d $backups && -w $backups ]]; then
  ok "$backups is writable ($(df -h --output=avail "$backups" | tail -n 1 | tr -d ' ') free)"
else
  todo "create BACKUP_DIR on the data disk, owned by $USER"
fi
if crontab -l >/dev/null 2>&1 || [[ $(crontab -l 2>&1) == *"no crontab"* ]]; then
  ok "crontab"
else
  todo "allow $USER to use crontab (nightly backups)"
fi

echo "5. Caddy"
caddy=$(setting CADDY_CONTAINER)
sites=$(setting CADDY_SITES_DIR)
caddyfile=$(setting CADDY_CONFIG)
caddyfile=${caddyfile:-/etc/caddy/Caddyfile}
inside=${caddyfile%/*}/sites
if [[ -z $caddy || -z $sites ]]; then
  todo "set CADDY_CONTAINER (see: docker ps) and CADDY_SITES_DIR first"
else
  if docker network inspect caddy-net >/dev/null 2>&1; then
    ok "network caddy-net"
  else
    todo "create the network caddy-net and attach Caddy to it"
  fi
  if [[ -d $sites && -w $sites ]]; then
    ok "$sites is writable"
  else
    todo "as root: mkdir -p $sites && chown $USER $sites"
  fi
  if docker exec "$caddy" grep -q '^import sites/\*\.caddy' "$caddyfile"; then
    ok "Caddyfile imports sites/*.caddy"
  else
    todo "as root, add this line to Caddy's Caddyfile: import sites/*.caddy"
  fi
  # A marker written on the host must be visible to Caddy.
  marker=$sites/.setup-check
  if [[ -w $sites ]] && : >"$marker" && docker exec "$caddy" test -e "$inside/.setup-check"; then
    ok "$sites is $inside inside $caddy"
  else
    todo "$sites must be mounted in $caddy as $inside"
  fi
fi

echo "6. DNS"
hosts=$(setting SITE_HOSTS)
for host in ${hosts//,/ }; do
  if address=$(getent ahostsv4 "$host"); then
    ok "$host resolves to ${address%% *} (check that this is the server's public IP)"
  else
    todo "add a DNS A record for $host"
  fi
done

echo "7. Deploy key (by hand)"
cat <<EOF
  Add the deploy public key to ~/.ssh/authorized_keys on one line:
    command="$repo/scripts/deploy.sh",restrict ssh-ed25519 AAAA... deploy
EOF

if ((problems)); then
  echo "$problems to do. Run this again afterwards."
  exit 1
fi
echo "Ready."
