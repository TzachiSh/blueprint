#!/usr/bin/env bash
# Starts everything for real, looks at it through the CLI and in a browser, and stops it again.
# It has settings, ports and data of its own, made here and thrown away at the end. Yours aren't touched, and can stay up.
# Two checks at once: BLUEPRINT_PORTS=480 scripts/up.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ports="${BLUEPRINT_PORTS:-479}"
for port in 0 1 2 3 4 5; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$ports$port") 2>/dev/null; then
    echo "Something listens on $ports$port. Another check may be running: say other ports, such as BLUEPRINT_PORTS=480. After a check that was killed: end what still runs of it, and then STORE_PASSWORD=- EVENTS_PASSWORD=- docker compose -p blueprint-checks-$ports down --volumes" >&2
    exit 1
  fi
done
# Browsers and Node never open some ports, such as 5060. Nobody listens there yet, so any other one is only refused.
node -e '
  const ports = [0, 1, 2, 3, 4, 5].map((one) => process.argv[1] + one);
  const why = (port) => fetch(`http://127.0.0.1:${port}`).then(() => "", (e) => e.cause?.message);
  Promise.all(ports.map(why)).then((all) => {
    const bad = ports.filter((_, n) => all[n] === "bad port");
    if (bad.length === 0) return;
    console.error(`No browser opens ${bad.join(" or ")}. Say other ports, such as BLUEPRINT_PORTS=480`);
    process.exit(1);
  });
' "$ports"
export BLUEPRINT_PORTS="$ports" COMPOSE_PROJECT_NAME="blueprint-checks-$ports" STORE_PASSWORD=checks EVENTS_PASSWORD=checks
docker compose pull --quiet --policy missing
BLUEPRINT_HOME=$(mktemp -d)
export BLUEPRINT_HOME
cat > "$BLUEPRINT_HOME/config.toml" <<TOML
address = "127.0.0.1:${ports}0"
store = "mysql://root:checks@127.0.0.1:${ports}1/blueprint"
events = "nats://blueprint:checks@127.0.0.1:${ports}2"
bell = "ws://page:local@127.0.0.1:${ports}3"
page = "$PWD/app/page/dist"
TOML
# What a run leaves that failed or was stopped: which asks came when, and what the browser did in each check that failed.
# The next run on these ports throws it away.
left="$PWD/target/up-$ports"
rm -rf "$left"
# Whatever a run starts ends with it, however it ends: this one outlives the script, and hears by the pipe that it is gone.
# First all that works, so that nothing uses Dolt or starts it again, and then Dolt and NATS with their data and network.
end() {
  set +e # also when there is no terminal any more to write to
  local works="" passed="" said browsers group
  read -r works && read -r passed
  if [ -n "$works" ]; then
    # Each browser is a group of its own and ends by itself when who started it is gone. So it only has to be known: frozen,
    # nobody starts another one. Until the last one is gone, its folder in this one is in use.
    kill -STOP -- "-$works" 2>/dev/null
    browsers=$(pgrep -u "$UID" -f -- "--user-data-dir=$BLUEPRINT_HOME/")
    kill -KILL -- "-$works" 2>/dev/null
    for group in $works $browsers; do
      while kill -0 -- "-$group" 2>/dev/null; do sleep 0.1; done
    done
  fi
  said=$(docker compose down --volumes 2>&1) || echo "$said" >&2
  if [ -z "$passed" ] && [ -f "$BLUEPRINT_HOME/telemetry.jsonl" ]; then
    mkdir -p "$left" && cp "$BLUEPRINT_HOME/telemetry.jsonl" "$left/" && echo "See $left" >&2
  fi
  rm -r "$BLUEPRINT_HOME"
}
# Runs these checks of the app. A name that no check has is an error: cargo alone would run nothing and be content.
checks() {
  local said
  said=$(cargo test --quiet -p blueprint-app -- --ignored --exact "$@" 2>&1) || { echo "$said" >&2; return 1; }
  echo "$said"
  grep -q "^test result: ok\. $# passed" <<<"$said" || { echo "Not all of these $# checks ran: $*" >&2; return 1; }
}
work() {
  export TMPDIR="$BLUEPRINT_HOME" # what is temporary goes with the rest, also when nobody has the time to remove it
  docker compose up --detach --wait
  # What every store has to pass, on this Dolt, and nothing is lost when its container starts again.
  checks checks::dolt_passes checks::before_a_restart_of_dolt checks::each_save_is_one_commit checks::a_start_waits_for_a_slow_commit checks::a_line_that_broke_hides_no_other checks::two_starts_add_the_columns checks::two_starts_make_the_lines
  docker compose restart dolt
  docker compose up --detach --wait
  checks checks::after_a_restart_of_dolt
  # Dolt is killed in the middle of saving, many times. What was confirmed is there, and nothing is there by half.
  touch "$BLUEPRINT_HOME/confirmed"
  confirmed() { wc -l <"$BLUEPRINT_HOME/confirmed"; }
  for _ in $(seq 10); do
    enough=$(($(confirmed) + 20 + RANDOM % 20))
    checks checks::saves_until_dolt_is_gone &
    saves=$!
    while [ "$(confirmed)" -lt "$enough" ] && kill -0 "$saves" 2>/dev/null; do sleep 0.02; done
    docker compose kill dolt
    wait "$saves"
    # Compose goes by Docker's list, and on a busy disk that still says "running" for a while. Then it starts nothing. So Dolt is
    # started by its id: that goes by the container itself. The wait before it is for an end that takes over ten seconds, when
    # the kill gives up and says nothing.
    dolt=$(docker compose ps --all --quiet dolt)
    docker wait "$dolt"
    docker start "$dolt"
    docker compose up --detach --wait
    checks checks::every_save_is_whole
  done
  cargo build --quiet
  # Where cargo builds is a setting of whoever runs this.
  bin="$(cargo metadata --format-version 1 --no-deps | sed -n 's/.*"target_directory":"\([^"]*\)".*/\1/p')/debug/blueprint"
  pnpm --fail-if-no-match --filter blueprint-sdk types >/dev/null
  pnpm --fail-if-no-match --filter page build >/dev/null
  "$bin" up --no-open >"$BLUEPRINT_HOME/up.log" 2>&1 &
  up=$!
  for _ in $(seq 40); do
    kill -0 "$up" 2>/dev/null || { cat "$BLUEPRINT_HOME/up.log" >&2; echo "Blueprint didn't stay up" >&2; exit 1; }
    "$bin" health >/dev/null 2>&1 && break
    sleep 0.25
  done
  "$bin" health
  # Through the CLI and over HTTP. What it wrote is still there after another restart of Dolt.
  node scripts/outside.mjs "$bin" before
  docker compose stop dolt
  node scripts/outside.mjs "$bin" away
  docker compose up --detach --wait
  node scripts/outside.mjs "$bin" after
  # In a browser. Some checks start another Blueprint, with a database of its own: on port ${ports}5 to stop it, and on
  # ${ports}4 one that nobody started before.
  docker compose exec -T dolt sh -c "DOLT_CLI_PASSWORD=\$DOLT_ROOT_PASSWORD dolt --host 127.0.0.1 --port 3306 --user root --no-tls sql -q 'create database another'"
  # The browser doesn't notice the containers that others start and stop on this computer meanwhile.
  alone=(node scripts/alone.mjs "$BLUEPRINT_HOME" "${ports}0,${ports}1,${ports}2,${ports}3")
  if ! unshare --net --map-root-user ip link set lo up 2>/dev/null; then
    echo "No network of its own for the browser here. A container that starts or stops now can fail a check." >&2
    alone=()
  fi
  BLUEPRINT_BIN="$bin" "${alone[@]}" pnpm --fail-if-no-match --filter page exec playwright test --trace retain-on-failure --output "$left"
  node scripts/outside.mjs "$bin" stop "$up"
}

# Each of the two is a process group of its own, so Ctrl-C and a closed terminal reach only this script.
mkfifo "$BLUEPRINT_HOME/ends"
exec 3<>"$BLUEPRINT_HOME/ends"
set -m
end <"$BLUEPRINT_HOME/ends" 3>&- &
ends=$!
# Docker goes on making what was asked for, also when the asking was cut off. So this isn't, and it holds the pipe until then.
docker compose create &
made=$!
works=
# When the other one was killed, this one does it.
trap 'trap "" INT TERM HUP; exec 3>&-; wait "$ends" || { wait "$made" || true; end <<<"$works"; }' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
wait "$made"
# It says who it is before it starts anything.
{ echo "$BASHPID" >&3; exec 3>&-; work; } </dev/null &
works=$!
set +m
wait "$works"
echo passed >&3
