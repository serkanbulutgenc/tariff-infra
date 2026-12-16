#!/usr/bin/env bash
# Print the Caddy site block for a comma-separated list of host names.
set -o errexit -o nounset -o pipefail

[[ ${1:-} =~ ^[a-z0-9.-]+(,[a-z0-9.-]+)*$ ]] || {
  echo "usage: render-caddy.sh host[,host...]" >&2
  exit 2
}
sed "s/__SITE_ADDRESSES__/${1//,/, }/" "$(dirname "$0")/../caddy/tariff.caddy.template"
