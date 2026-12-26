#!/usr/bin/env bash
# Before the first start: your settings, and a password each for Dolt and NATS that only you can read. Run it again as often as you like.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
home="${BLUEPRINT_HOME:-$HOME/.blueprint}"
config="$home/config.toml"
in_config=$([ ! -e "$config" ] || sed -n 's#^store = "mysql://root:\([^@]*\)@.*#\1#p' "$config")
in_env=$([ ! -e .env ] || sed -n 's/^STORE_PASSWORD=//p' .env)
if [ -n "$in_config" ] && [ -n "$in_env" ] && [ "$in_config" != "$in_env" ]; then
  echo "$config and $PWD/.env have different passwords. Nothing was changed. The Dolt of this folder knows the one in .env." >&2
  exit 1
fi
new() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
store="${in_config:-${in_env:-$(new)}}"
# Not the same one: a client of NATS sends its password as it is to whoever listens there.
events=$([ ! -e "$config" ] || sed -n 's#^events = "nats://blueprint:\([^@]*\)@.*#\1#p' "$config")
events="${events:-$([ ! -e .env ] || sed -n 's/^EVENTS_PASSWORD=//p' .env)}"
events="${events:-$(new)}"
printf 'STORE_PASSWORD=%s\nEVENTS_PASSWORD=%s\n' "$store" "$events" > .env
if [ ! -e "$config" ]; then
  mkdir -p "$home"
  cat > "$config" <<TOML
# What can stand here is in app/src/config/mod.rs.
store = "mysql://root:$store@127.0.0.1:4781/blueprint"
events = "nats://blueprint:$events@127.0.0.1:4782"
page = "$PWD/app/page/dist"
TOML
fi
echo "Ready: $config"
