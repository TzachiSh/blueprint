#!/usr/bin/env bash
# Before the first start: your settings, and a password each for Dolt and NATS that only you can read. Run it again as often as you like.
# A second copy on this computer, in a folder of its own: BLUEPRINT_HOME=<its folder> BLUEPRINT_PORTS=480 scripts/setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
home="${BLUEPRINT_HOME:-$HOME/.blueprint}"
config="$home/config.toml"
# The first digits of the five ports: 4780 to 4784. This is the one place where another copy says other ones.
default=478
ports="${BLUEPRINT_PORTS:-$default}"
# From 1030, because those below 1024 need an administrator, to 65534, because there are none above 65535.
if ! [[ "$ports" =~ ^[1-9][0-9]{2,3}$ ]] || [ "$ports" -lt 103 ] || [ "$ports" -gt 6553 ]; then
  echo "BLUEPRINT_PORTS is the start of the ports, from 103 to 6553, such as 480 for 4800 to 4804. $ports isn't. Nothing was changed." >&2
  exit 1
fi
of_env=$([ ! -e .env ] || sed -n 's/^BLUEPRINT_PORTS=//p' .env)
of_env="${of_env:-$default}"
if [ -e .env ] && [ "$of_env" != "$ports" ]; then
  echo "$PWD/.env belongs to the copy on ${of_env}0 to ${of_env}4. Nothing was changed. A second copy needs a folder of its own, such as a git worktree." >&2
  exit 1
fi
of_config=$([ ! -e "$config" ] || sed -n 's#^store = "mysql://[^@]*@127\.0\.0\.1:\([0-9]*\)1/.*#\1#p' "$config")
if [ -n "$of_config" ] && [ "$of_config" != "$ports" ]; then
  echo "$config belongs to the copy on ${of_config}0 to ${of_config}4. Nothing was changed. A second copy needs a BLUEPRINT_HOME of its own." >&2
  exit 1
fi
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
# Another copy also gets containers and data of its own.
[ "$ports" = "$default" ] || printf 'BLUEPRINT_PORTS=%s\nCOMPOSE_PROJECT_NAME=blueprint-%s\n' "$ports" "$ports" >> .env
if [ ! -e "$config" ]; then
  mkdir -p "$home"
  cat > "$config" <<TOML
# What can stand here is in app/src/config/mod.rs.
store = "mysql://root:$store@127.0.0.1:${ports}1/blueprint"
events = "nats://blueprint:$events@127.0.0.1:${ports}2"
page = "$PWD/app/page/dist"
TOML
  [ "$ports" = "$default" ] || cat >> "$config" <<TOML
address = "127.0.0.1:${ports}0"
bell = "ws://page:local@127.0.0.1:${ports}3"
TOML
fi
echo "Ready: $config"
