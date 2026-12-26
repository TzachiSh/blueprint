#!/usr/bin/env bash
# The short check, before every push and on every pull request. It needs no Docker.
set -euo pipefail
cd "$(dirname "$0")/.."
scripts/rules.sh
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked --quiet
pnpm install --frozen-lockfile --silent
pnpm --fail-if-no-match --filter blueprint-sdk types >/dev/null
pnpm exec oxlint --deny-warnings sdk/ts/src app/page
pnpm -r run check
pnpm --fail-if-no-match --filter page build
