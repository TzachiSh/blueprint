# The plan of Blueprint

Written on December 26, 2026, before any code. Nothing here is final except what the owner decided.

## Decided by the owner
- Blueprint is a project of its own, usable by anybody and later also as a package. It turns an agent's plan into one that a person can decide on, and back, until the plan is full.
- One contract, for reading and for writing. Everything around the brain can be replaced. By default the store is Dolt, NATS carries the bell to a React page, and the way in is a CLI. MCP comes after the loop works.
- Blueprint starts nobody. On approval it tells whoever listens, and what they do with it isn't ours to set.
- First one small loop: a Claude Code plugin that writes a plan through the CLI, and goes on after the approval.
- The brain is easy to maintain, durable, observable, easy to find bugs in, and made of parts like Lego.
- The brain and the CLI are in Rust, and the page in React.
- Checks are from outside, on the real thing.
- Architecture rules of a project are a short list, and come after the first loop: [architecture-rules.md](architecture-rules.md).

Taken, and not decided in words: the brain and its legs in one repo, and only the owner approves, on their own computer, without a login.

More on what holds: [decisions.md](decisions.md).

## 1. Is it worth building?
**The strongest case against:** the plan was never the bottleneck. In small trials a short plan by one agent did as well as a full one, and the code was about as good without a plan. What the plan gave was questions before the build and fewer silent deviations. A project for any store, any screen and any agent can turn into a framework that nobody uses, while tools for reviewing an agent's plan in a browser exist and are used: Plannotator (9.6k stars in October), and wipnote, which has questions in the plan, approval of each part and a database.

**What would make it fail**
1. The contract is closed before two real plans went through it.
2. Legs are built before the loop is good. Every leg makes a change of the contract dearer.
3. The questions are still hard to decide.
4. It takes an hour to install.
5. Somebody other than the owner can approve without a trace.

**So:** one loop, one way in, one store, one screen, until the owner has approved two or three real plans of their own with it. Then the next leg.

## 2. The boundary
| Blueprint | Not Blueprint |
| --- | --- |
| The plan, its versions, decisions, answers, small things, comments, approvals, and who gave each | Starting, stopping or choosing an agent |
| Refusing a plan that isn't whole, in words that say what to do | Writing or running code, tests, containers |
| Saying "approved" to whoever listens, and keeping it for whoever comes later | Branches, commits, PRs, issues |
| Showing what others report: built, checked, stuck, otherwise than agreed | Finding out whether a report is true. It shows who said it |
| The page, and the text (skill) that teaches an agent to plan | Accounts, quota, models. **It never calls a model** |

The last line has a price. The adviser, "More information", the breaker (a clean agent that tries to refute a plan) and the comparison with the code all need a model. So each is a request that waits in the plan, and an agent that listens does it. With nobody listening the page says "No agent is listening", and keeps it.

The agent that planned is woken for it and hands it to a clean helper, so whoever answers isn't whoever wrote the plan.

## 3. The contract, draft 0.6
[messages.md](../contract/messages.md), [examples.json](../contract/examples.json) (one loop, real asks and answers) and [plan.schema.json](../contract/plan.schema.json). Five drafts ran in small trials, and each time a clean agent found where they broke: an approval on a rewritten question, an owner locked out by their own words, two windows that build the same plan, an answer that the agent never heard of. The last trial and its checks are in `contract/trial/`. The trial brain is thrown away once the real one is written. Its checks stay as the list of what broke.

The rules are in messages.md and stand only there. In short: the agent's part and the owner's are kept apart, whoever waits asks `todo` for what is theirs, nobody builds while something is open, and the store has four small calls.

**How it stays easy to change while nothing is final**
1. The number begins with 0. Until the owner says so, any version may break the one before.
2. A field that somebody doesn't know, anywhere in the plan, is kept, passed on, and shown as its title and text. So adding one breaks nobody.
3. Renaming or removing: one function in one place brings an old plan up when it is read. Every version keeps one example plan, and all of them must still open.

**One example, tried** (this form with an earlier draft, the same loop with 0.6 in `contract/examples.json`; SQLite in place of Dolt). "An admin should be able to delete a user":

| # | Who | Does | What comes back |
| --- | --- | --- | --- |
| 1 | Agent, CLI | `write`, `send` | Refused: "missing: why, today, contract, steps, promises, build" |
| 2 | Agent | `write` the rest, with three decisions, `send` | The page has it. The agent waits |
| 3 | Owner, page | `say` on "Do the orders stay?": "stay, but show the name for a month" | The agent wakes at once |
| 4 | Agent | `write` that as a third answer. Meanwhile the owner answers the other two | Both hold |
| 5 | Owner | Chooses the third answer, and says no to a small thing | `approve` is refused: "your words wait for the agent" |
| 6 | Agent | Changes the steps, `send` with how it handled each | |
| 7 | Owner | `approve` | The approved plan is fixed, with who and when. The bell rings |
| 8 | Agent | Wakes, reads the approved plan, builds, `report` for each step | The page shows it, with who said so |

**Tried with 0.6:** that loop, about 30 places where an earlier draft broke or could, random games by a test that keeps its own record of who saw and said what (160 games, about 320 approvals, no rule broken), six writers at once (90 of 90 kept), and 8 kills in the middle (694 confirmed, none lost). Of 15 faults planted in the brain the story notices all. **Not tried:** real Dolt, real NATS, a real Claude Code, a browser.

**A third person's own part**
- **Another store,** such as Postgres: the four calls, then `blueprint check store`.
- **Another screen or way in,** in any language: the nine asks and the bell. It needs nothing of ours but the contract folder.
- **One set of checks for all:** `check store` tries the promises of the four calls, with writers at once and a kill in the middle. `check leg` sends the example above through the leg and compares what comes back. For a screen a person or an agent does the owner's part on it, and it passes when the brain got the same answers and the same approval.

**A host hands in its own parts:** the package has one entrance, which takes the store and whoever wants the bell. Whoever runs a NATS or a Dolt already passes that connection, and no second one starts.

## 4. Dolt and NATS, honestly
| | What has to run | Download | What it gives here |
| --- | --- | --- | --- |
| Dolt server 2.9 | A server on a port, with a password | about 105 MB as an image, 43 MB as a program | Every version of every plan, by whom, compared by SQL. Dolt advises 2 GB of memory for production. For a few plans it will be far less (not measured) |
| NATS 2.15 | A server, a port for programs and one for the browser, users and passwords | about 12 MB as an image | Many listeners on many machines, and permissions for each |

- **One command hides it:** `blueprint up` starts what the current step needs in Docker, at first only Dolt, and opens the page. So Docker is the one thing to have.
- **What the plan doesn't use:** Dolt's branches and merges. The brain keeps the versions itself, one row for each. Sharing a plan between people by `push` and `pull` may use Dolt later.
- **What NATS isn't needed for:** the agent and the page are on one computer, and the brain keeps the events. It earns its place when a second machine or many listeners come.
- **A lighter one that is still Dolt:** DoltLite, by the same company: Dolt's history inside the program, one file, no server. Beta since August 31, 2026, with a Rust package. About 1,600 downloads in all, so young. It speaks SQLite's SQL and not MySQL's.
- **Recommendation: Dolt from the first loop, NATS as the second step.** In the first loop the agent and the page are on one computer, and NATS would bring two connections, a second server, logins and permissions before anybody has seen one plan. The brain serves the page itself anyway, because NATS can't serve a page, so in the first loop the page also gets its data there. The place for the bell is there from the first day, so NATS is added without touching the brain, which is at once the first proof that parts are Lego. The owner decides (section 10).
- **Honest about Dolt:** the brain keeps the versions as rows and uses none of Dolt's branches, so in the first loop any table would do. Dolt earns its place with comparing versions by SQL and later with sharing plans between people. Dolt's own docs are to be read again on writing at the same time: one brain writes, under one lock.
- **DoltLite** when it goes to other people: then one program without Docker is enough. The four calls keep that change small.

## 5. The plugin, and how the agent wakes up (Claude Code docs, read 2026-12-26, not tried)
A plugin can hold skills, hooks, MCP servers, programs in `bin/`, and **monitors**: a command that runs for the whole session, and what it prints reaches Claude.

| In the plugin | What it does |
| --- | --- |
| A skill | How to write a plan, and which commands there are |
| A monitor, `blueprint listen` | Prints one line when something new waits for the agent. It starts with every session, also one that is opened again tomorrow, and then prints what waited meanwhile |
| MCP | Step 4 |

**Hours of waiting:** the docs give a monitor no time limit, unlike one that Claude starts by itself (30 minutes at most). It lives as long as the window is open, except perhaps on a computer short of memory after 30 idle minutes: the docs say that of background tasks, and not whether of monitors. If it was closed, the approval is kept, and the next session in that folder hears of it at the start. Nobody can wake a window that is closed, and Blueprint shouldn't: it starts nobody.

**What may break:** plugin monitors are marked experimental, and don't run with `-p`. The docs don't say in so many words that a line wakes a session that sits idle. **So this is tried first.** If nothing works, the owner types "go on", and nothing is lost. If it doesn't:

| Way | What breaks |
| --- | --- |
| `blueprint wait`, a command that waits in the background | Ends with the window. After 30 idle minutes a computer short of memory may stop it. Unattended: 30 minutes to 2 hours |
| A mod that gives the session a message, as Plannotator does | One more thing to keep up. Falls back on Windows |
| MCP events, channels | Public beta behind a switch, and a research preview |

**The plugin is the real client that checks that everything connects.** It can't run the brain, Dolt and the page, because what a session starts ends with it. So `blueprint up` runs beside, started by the owner in their own terminal. `try/` is a small app to plan on, and the way to walk.

## 6. Shape
- **One repo, several packages,** so a change of the contract is one PR and is checked everywhere at once. With two repos every change is two PRs and a version between them, while the contract still changes daily. The border is held in another way: `core` may not know any leg (a check in the build), and `try/` uses only the packed packages. A leg moves to a repo of its own when somebody else keeps it, or when the contract had no breaking change for a month (my numbers).

```
contract/      schemas, messages, examples, the checks
core/          the brain: rules, versions, who may what
store-dolt/    the four calls
nats/          the bell and a leg, second step
cli/           `up`, `listen`, and the agent's asks of the contract. mcp/ comes later
page/          React, served by the brain
plugin/        for Claude Code: the skill and the listening
try/           a small app to plan on, and the way to walk
```

- **Language:** the brain and the CLI in Rust, the page in React . The contract is JSON, so a leg can be in any language.
- **Names:** `blueprint` is taken on npm and on crates.io, and Palantir's Blueprint is a known React library. It matters once a package is published. The command may get another name, `inward`.

## 7. The brain, and how each thing asked of it is really checked
| Asked | How it is built | How it is checked, for real |
| --- | --- | --- |
| Parts like Lego | The brain knows the four calls of the store, the bell, and asks. It has no name of a technology in it | When NATS joins: no file of the brain changes. Take it out again: the loop still works |
| Easy to maintain | Each action stands once, in one table with who may do it. What an agent wrote and what an owner said each have one owner | Add a field to the plan: count the files. The aim is the schema, and one line for its place on the page |
| Durable | A change, its author and the id of its ask are saved together, or not at all. What waits is worked out from that and never kept apart | Kill the brain in the middle of saving, many times: nothing that was confirmed is gone. The same ask twice is done once |
| Easy to find a bug | One id from the CLI or the page to the store and back. In and out at each crossing. `blueprint trace <id>` shows them in order, beside the last good run | Plant a bug in one part. A clean agent that has only the trace names the part |
| Observable | From the first day one file with a line for each crossing: traces and logs in one, and the times are worked out from them. The text of a plan or an answer never enters | Look for a sentence of the plan in the file: it isn't there |
| Holds under load | One brain writes | Many agents and answers at once on real Dolt |

Not in the first loop, and only the place for it: a screen of faults, metrics over time, OpenTelemetry (the field names already fit), several people.

**What must always hold**
1. Nobody builds from a plan that wasn't approved, and an approval holds for exactly the text that was on the screen.
2. Only the owner answers and approves, and it is written who and when.
3. What an owner said, and an approval, is never lost: not in a crash, not in a closed window.
4. An answer to a question that was rewritten doesn't count, and the owner sees that.
5. Everything the owner says is handled, or they see that it wasn't.
6. The same ask twice, or a bell twice, changes nothing more.
7. The approved plan never changes. A change opens a new round, and nobody builds until that is approved.
8. Blueprint starts nobody, and never calls a model.
9. One plan is built by one window. It is done only after all is built and then compared with the promises. That a clean agent did it can't be proved here.
10. No text of a plan or an answer, and no password, in a trace.

**Checks:** from outside, through the CLI and the page, with real Dolt and a real browser. No stand-ins. Code tests only for 1 to 4. On each PR the short ones that touch the change; load, kills and the whole loop after the merge. Once for each release the loop with a real Claude Code, on the owner's computer. A clean agent after every round of fixes.

## 8. The page
[ui/index.html](ui/index.html) is the design: its look, texts and behaviour, with made-up data. The screens are written in React, and its code isn't copied. It shows far more than the first loop needs.

## 9. The order
0. **A trial, no product:** a plugin with one monitor that prints a line after an hour, and a real Claude Code that sits idle. Does it go on? On the owner's computer, because it needs a real window. It decides how the plugin listens. The steps are ready in [try/wake](../try/wake/README.md). **The contract ran** (section 3).
1. **The loop.** Contract, brain, Dolt, CLI, plugin with skill and listening, one plain file with the id of each action, and a page with only the plan, the decisions, the small things, words on any place, the agent's lines, and approve. How the owner installs the program is part of it: a plugin's own programs are found only by Claude, and not in the owner's terminal. `blueprint trace <id>` is in from the start. The comparison with a good run, `check store` and `check leg` come with NATS, when there is a second part to compare. **The owner sees:** one sentence to Claude Code, a plan in the browser, answers, approve, and it goes on by itself. Changes to an approved plan are in the contract from here, and on the page only as the whole plan again.
2. **NATS,** in and out, as the proof of Lego.
3. **Two real plans** in a project of the owner's. The contract changes freely by what they show.
4. **MCP,** and the checks for other people's stores and legs.
5. The rest of the page, one by one: More information, approval part by part, editing and undo, the project level, shared things, the flow views.
6. Version 1 of the contract, one program without Docker, and then a package for others.

## 10. Open
1. **NATS already in the first loop, or right after it?** Recommended: right after it. This departs from the default that the owner named, so it waits for their word.
2. **Does a plugin monitor wake a Claude Code that sits idle?** [try/wake](../try/wake/README.md), on the owner's computer.
3. **How shared things are written in a plan** (`uses` in the schema). A first version has to get better first. Don't build on it yet.
4. On which project the first two real plans are. Recommended: a small one of the owner's own.
5. A licence. There is none yet, so nobody else may use the code. Needed before others are to use it.
6. The name of the command: `blueprint` or `inward`. Needed before the first release, not before the first loop.

**For whoever builds the first loop to propose,** in the first PR, because nothing outside depends on it yet: how the CLI and the page reach the brain (recommended: HTTP on this computer only), how the browser gets the page's key (recommended: `blueprint up` opens the page with it once, and never prints it), and what `project` is (recommended: a name that is worked out from the folder of the Git repo).

Taken unless the owner says otherwise: only they approve, on their computer, without a login. **The honest limit:** the brain refuses an approval from the agent's login, and the CLI has none. It takes an ask with the page's key as the owner's, and everything else as the agent's. The page's key is made when the owner runs `blueprint up` in their own terminal, and never passes through the agent. That stops a mistake. An agent with a terminal on the same computer that sets out to get round it can, and so can one that drives the owner's browser.

## 11. What exists, and what we don't build
- **Plannotator:** plans as text, notes on lines, approve or deny, local. Its inbox has questions with a click. No decisions with their consequences, no contract that is agreed, and no other store or screen of one's own that I found. Closest in how it wakes the agent: learn from it.
- **wipnote:** a plan in YAML, questions inside it, approval by part, SQLite. Closest in the plan. Its approval starts work items of its own.
- **Spec Kit, OpenSpec, Kiro, Tessl, Traycer:** folders of text. Fowler's site: "I'd rather review code than all these markdown files". That is our reason to exist, and the test for our page.
- **ACP** (editor and agent): a plan there is a list of lines with a state, or a text. No approval in what I read. A leg for editors later.
- **AG-UI:** its interrupts are close to our `answer`: an id, a question, a shape for the answer, resolved or cancelled. A leg for such screens can translate. It rests on one conversation, and our plan outlives it.
- **xBRIEF:** a JSON form for plans, beta. No questions or approval that I found.
So nothing standard holds decisions and an approval that outlive the session. Our contract is needed, and should stay small enough to translate into these.

## Sources (read on December 26, 2026)
Claude Code docs: tools-reference, interactive-mode, sessions, hooks, mcp, channels, plugins/mods/api. docs.plannotator.ai (claude-code, hooks) and its README. dolthub.com: hardware requirements, server troubleshooting, doltlite-beta, why-doltlite. crates.io and Docker Hub for sizes. nats.docs: websocket. agentclientprotocol.com v2 agent-plan. docs.ag-ui.com interrupts. martinfowler.com sdd-3-tools. shakestzd.github.io/wipnote plan-mode-structured-plans. github.com/eltmon/vBRIEF. Not read: DoltLite's own page on use at the same time (the fetch was limited).
