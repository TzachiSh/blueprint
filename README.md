# Blueprint

Turns an agent's plan into one that a person can decide on, and back, until the plan is full and approved. Then it tells whoever listens. It starts no agent and calls no model.

One small brain holds the plan, the answers and the approvals. Everything around it speaks one contract and can be replaced: the way in (a CLI first, MCP later), the store (Dolt), the bell (NATS) and the page (React). The brain and the CLI are in Rust.

**Where it stands:** no code yet. The contract is a draft that ran in a trial.

| To know | Read |
| --- | --- |
| What each side can say, and the rules | [contract/messages.md](contract/messages.md), with [examples](contract/examples.json) and [the plan's schema](contract/plan.schema.json) |
| Why it is built this way, the order, and what is open | [docs/plan.md](docs/plan.md) |
| How the page looks and behaves | [docs/ui/index.html](docs/ui/index.html), opened in a browser |
| What comes after the first loop | [docs/architecture-rules.md](docs/architecture-rules.md) |
| What holds, and what comes later | [docs/decisions.md](docs/decisions.md) |

**First to show:** one sentence to Claude Code, a plan in the browser, answers, an approval, and Claude Code goes on by itself.
