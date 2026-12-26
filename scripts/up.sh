#!/usr/bin/env bash
# Starts everything for real, looks at it through the CLI and in a browser, and stops it again.
# It has settings and data of its own, made here and thrown away at the end. Yours aren't touched.
set -euo pipefail
cd "$(dirname "$0")/.."
for port in 4780 4781 4782 4783; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    echo "Something listens on $port. Stop Blueprint, and run: docker compose down. After a check that was cut off: docker compose -p blueprint-checks down --volumes" >&2
    exit 1
  fi
done
BLUEPRINT_HOME=$(mktemp -d)
export BLUEPRINT_HOME COMPOSE_PROJECT_NAME=blueprint-checks STORE_PASSWORD=checks EVENTS_PASSWORD=checks
cat > "$BLUEPRINT_HOME/config.toml" <<TOML
store = "mysql://root:checks@127.0.0.1:4781/blueprint"
events = "nats://blueprint:checks@127.0.0.1:4782"
page = "$PWD/app/page/dist"
TOML
up=
stop() {
  trap "" INT TERM # a second Ctrl-C doesn't leave Dolt and NATS behind
  [ -z "$up" ] || kill "$up" 2>/dev/null || true
  wait
  docker compose down --volumes >/dev/null 2>&1
  rm -r "$BLUEPRINT_HOME"
}
trap stop EXIT
docker compose up --detach --wait
cargo build --quiet
pnpm --filter blueprint-sdk types >/dev/null
pnpm --filter page build >/dev/null
target/debug/blueprint up &
up=$!
for _ in $(seq 40); do
  kill -0 "$up" 2>/dev/null || { echo "Blueprint didn't stay up" >&2; exit 1; }
  target/debug/blueprint health >/dev/null 2>&1 && break
  sleep 0.25
done
target/debug/blueprint health
pnpm --filter page exec playwright test
