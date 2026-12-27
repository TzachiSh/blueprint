# How Blueprint is built

**Where it stands:** an agent can write a plan through the CLI, send it and wait for the owner, and it stays in Dolt. The core also takes the answers of the owner and their approval, but the page has no place for them yet: it only says what is up. Nothing is reported on the build yet, and nothing is known about the project.

| To know | Read |
| --- | --- |
| What Blueprint does, for whom, in what order, and what is open | [spec.md](spec.md) |
| The folders, the rules of the code, and what a change touches | [architecture.md](architecture.md) |
| What an agent and the page can ask, and the rules | [../contract/messages.md](../contract/messages.md), with [examples](../contract/examples.json) |
| How an agent writes a plan | [../contract/guide.md](../contract/guide.md) |
| What the page shows | [spec.md](spec.md), "The page", and [ui/index.html](ui/index.html), opened in a browser |

## Start it
You need Docker, a C compiler, [rustup](https://rustup.rs), Node 22 or newer and pnpm (`corepack enable` brings it). In the folder of the repository:

```
scripts/setup.sh                        # your settings, in ~/.blueprint, and the passwords
docker compose up --detach --wait       # Dolt and NATS, for this computer only
pnpm install
pnpm --filter blueprint-sdk types       # the types of the contract, for the page
pnpm --filter page build
cargo run -- up                         # stays until Ctrl-C
```

The page opens in your browser, at http://127.0.0.1:4780. It says that the server, the store and the events are up, and that the page hears when something changed. In a second terminal, `cargo run -- health` says the first three.

- **Use it in a project:** `blueprint add` in its folder. It asks you, so run it in a terminal of your own and not through an agent. A second folder of the same project, such as a git worktree, is another `[[project]]` with `name` and `folder` in the settings.
- **What an agent types:** `blueprint --help`, and an example of each command in its own `--help`.
- **The keys** of you, the page and the CLI are in `~/.blueprint/keys`, made at the first start. When yours is lost, `blueprint up --new-owner-key` makes a new one. After Dolt's data was deleted, run `blueprint add` in each project again.

- **Use it from other folders:** `cargo install --path app --locked` puts `blueprint` on your PATH. Run it again after a change.
- **Work on the page:** `pnpm --filter page dev`, at http://127.0.0.1:4784, beside `cargo run -- up`.
- **Change a setting:** in `~/.blueprint/config.toml`. [The code](../app/src/config/mod.rs) lists them all.
- **A second copy on this computer:** in a folder of its own, such as a git worktree, `BLUEPRINT_HOME=<a folder for it> BLUEPRINT_PORTS=480 scripts/setup.sh`, with a start from 103 to 6553. It then has the ports 4800 to 4804 and containers and data of its own. Say the same `BLUEPRINT_HOME` before every `cargo run`.
- **Stop it:** Ctrl-C, then `docker compose down`. The data stays. With `--volumes` it is gone for good, also for another copy of this repository on the same ports: they share one Dolt.

Blueprint sends nothing from your computer. Your agent sends what it reads to its model, as always. What Blueprint notes about what it did goes into `~/.blueprint/telemetry.jsonl`, which only your account can read, without the text of a plan or an answer.

## Check it
- **Before every push:** `scripts/check.sh`. The same runs on every pull request. It needs no Docker.
- **The whole thing for real:** `scripts/up.sh`, with a browser. It has ports and data of its own, 4790 to 4793, so yours can stay up. Before the first time: `pnpm --filter page exec playwright install chromium`.
