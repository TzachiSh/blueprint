# How Blueprint is built

**Where it stands:** an agent can write a plan through the CLI, send it and wait for the owner, and it stays in Dolt. On the page the owner goes through the decisions, answers, approves and stops. Nothing is reported on the build yet, and nothing is known about the project.

| To know | Read |
| --- | --- |
| What Blueprint does, for whom, in what order, and what is open | [spec.md](spec.md) |
| The folders, the rules of the code, and what a change touches | [architecture.md](architecture.md) |
| What an agent and the page can ask, and the rules | [../contract/messages.md](../contract/messages.md), with [examples](../contract/examples.json) |
| How an agent writes a plan | [../contract/guide.md](../contract/guide.md) |
| What the page shows | [spec.md](spec.md), "The page", and [ui/index.html](ui/index.html), opened in a browser |

## Start it
You need Docker with Compose, a C compiler, [rustup](https://rustup.rs), which fetches the right Rust by itself, Node 22.19 or newer, and pnpm (`npm install -g pnpm`). In the folder of the repository:

```
scripts/setup.sh                        # your settings, in ~/.blueprint, and the passwords, also in .env here
docker compose up --detach --wait       # Dolt and NATS, for this computer only
pnpm install
pnpm --filter blueprint-sdk types       # the types of the contract, for the page
pnpm --filter page build
cargo run -- up                         # stays until Ctrl-C
```

The page opens in your browser, at http://127.0.0.1:4780. It says what to run first, and at the bottom that the server, the store and the events are up, and that the page hears when something changed. In a second terminal, `cargo run -- health` says the first three.

- **`blueprint`** is the same as `cargo run --`, once it is installed as below.
- **Without Dolt** `blueprint up` doesn't start. Without NATS it does, and the page looks for changes by itself once a minute.
- **Use it in a project:** `blueprint add` in its folder, as below. A second folder of the same project, such as a git worktree, is another `[[project]]` with `name` and `folder` in the settings.
- **What an agent types:** `blueprint --help`, and an example of each command in its own `--help`. The answer is text for the agent, and with `--json` it is the one in contract/messages.md, for a program.
- **The keys** of you, the page and the CLI are in `~/.blueprint/keys`, made at the first start. When yours is lost, `blueprint up --new-owner-key` makes a new one. After Dolt's data was deleted, run `blueprint add` in each project again.
- **Work on the page:** `pnpm --filter page dev`, at http://127.0.0.1:4784, beside `cargo run -- up`.
- **Change a setting:** in `~/.blueprint/config.toml`. [The code](../app/src/config/mod.rs) lists them all.
- **A second copy on this computer:** in a folder of its own, such as a git worktree, `BLUEPRINT_HOME=<a folder for it> BLUEPRINT_PORTS=480 scripts/setup.sh`, with a start from 103 to 6553. It then has the ports 4800 to 4804, with the page at the first, and containers and data of its own. Never run two copies on one Dolt: nothing stops you. Say the same `BLUEPRINT_HOME` before every `cargo run`.
- **Stop it:** Ctrl-C, then `docker compose down`. The data stays. With `--volumes` it is gone for good, also for another folder of this repository on the same ports: they share one Dolt. The data opens only with its first password, so keep `.env` and the settings as long as the data.

Blueprint sends nothing from your computer. Your agent sends what it reads to its model, as always. What Blueprint notes about what it did goes into `~/.blueprint/telemetry.jsonl`, which only your account can read, without the text of a plan or an answer.

## Use it with Claude Code
In the folder of the repository, once:

```
cargo install --path app --locked       # puts `blueprint` on your PATH. Again after a change
claude plugin marketplace add "$PWD"    # Claude Code reads the plugin from this folder
claude plugin install blueprint@blueprint
```

Then, while `blueprint up` runs:

1. In the folder of your project: `blueprint add`. It asks you, so run it in a terminal of your own and not through an agent.
2. Start a new session of Claude Code there and say what you want. The agent hears that the project uses Blueprint and writes a plan. Or type `/blueprint` and what you want.
3. The agent gives you the address of the plan. Decide and approve there. The agent waits in the background and goes on by itself, as long as its session is open.

- **It asks whether it may run `blueprint`.** To allow it once and for all, put these lines into `.claude/settings.json` of your project. They count once you trust the folder in Claude Code, and only when the session starts in that folder and not in one below it. Leave out `up` and `add`, which are yours, `ask`, which can do all that the others do, and `blueprint *`, which is all of them. It still asks about a command of more than 10,000 characters, so the plugin has the agent write a long plan in parts. What the building needs, such as changing files and running tests, it asks as in any project:

  ```
  { "permissions": { "allow": [
    "Bash(blueprint --help)", "Bash(blueprint guide *)", "Bash(blueprint list *)", "Bash(blueprint read *)",
    "Bash(blueprint todo *)", "Bash(blueprint write *)", "Bash(blueprint send *)", "Bash(blueprint take *)",
    "Bash(blueprint things *)", "Bash(blueprint search *)", "Bash(blueprint report *)"
  ] } }
  ```

  Every command that the guide names is among them, and none of them can answer, approve or add for you. `things`, `search` and `report` come with [#9](https://github.com/TzachiSh/blueprint/issues/9): until then they only answer that this Blueprint can't do that yet.
- **After `/clear`** the session has a new name, and the plan is still with the old one. Tell the agent to take it.
- **In other folders** the plugin says nothing. Take it away: `claude plugin uninstall blueprint@blueprint`.

## Check it
- **Before every push:** `scripts/check.sh`. The same runs on every pull request. It needs no Docker.
- **The whole thing for real:** `scripts/up.sh`, with a browser. It has ports and data of its own, 4790 to 4795, so yours can stay up. Before the first time: `pnpm --filter page exec playwright install chromium`.
- **Does an agent work by the guide?** `BLUEPRINT_HOME=<the folder of a second copy that is up> node scripts/eval.mjs <blueprint> feature 3 opus 5` gives a real Claude Code a wish in a small made-up project, three times, for at most 5 dollars each. It says what held how often, and keeps what each run did. It costs money, so only a person starts it. The cases are in [scripts/eval/cases.mjs](../scripts/eval/cases.mjs).
