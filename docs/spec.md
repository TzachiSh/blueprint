# What Blueprint does

This describes the first version. What is there today is much less: [see here](README.md).

Blueprint is where the owner of a project and their coding agents meet. **The blueprint** is what is known about the project: its features and what they use, the contract of each, what is only planned, what was decided and why, and which bugs were fixed. Agents read it before they start, and every piece of work goes back into it.

**The contract of a feature** says how it works, line by line, in sentences that the owner can check. A plan proposes its lines, and the owner's answers change them. What the owner approves is what gets built and reviewed, and it stays the contract until a later plan changes it.

[The messages](../contract/messages.md) are what each side can ask, with the rules. [The architecture](architecture.md) has how it is built.

## What it is for
The first version is good when these three are true. They are also what the evaluation measures.
1. The plan of an agent is easy to understand.
2. What gets built is what was agreed.
3. It is always clear where the project stands.

## Three loops
Each one starts from the blueprint and goes back into it. The owner and the agents never have to be there at the same time.

| Loop | What happens | What the blueprint gets | It ends early when |
| --- | --- | --- | --- |
| **Planning,** for something new and for a change | The agent learns what is there and writes a plan. The owner decides. This goes on until the plan is right | An approved plan, with the contract | The owner drops it |
| **Building,** only from an approved plan, in any session and by any agent | The agent builds the next open step. Another agent, which didn't write it, reviews it against the contract. If it isn't as agreed, it goes back | One more accepted step. After the last one another agent tries each line of the contract, and looks for what nobody agreed on. Then the feature is done, and this is how it works | The plan has to change. Then it goes back to planning, and what is accepted stays |
| **A bug** | The agent finds the cause, fixes it, and another agent reviews the fix | The bug, its cause and the fix | The fix changes the contract. Then it goes to planning |

A small, clear fix needs no plan. [The guide](../contract/guide.md) says when that is.

## What it doesn't do
- It starts, stops and chooses no agent, and it never calls a model. When something is approved it tells whoever listens, and it keeps the approval for whoever comes later.
- It writes and runs no code, and it doesn't know the project's tools. A step can say where its change is, such as a commit or a pull request, and Blueprint shows that as it is.
- It can't tell whether a report is true. It shows who said it.
- What an agent does while Blueprint can't be reached is up to the agent's side.

## User stories
[examples.json](../contract/examples.json) has a real ask and answer for each kind.

| # | Who, and what they want | What they do | What they get | When it doesn't work |
| --- | --- | --- | --- | --- |
| 1 | **Owner:** start | `blueprint up` | The page opens. The first time, their key is made | It is running already: it says so |
| 2 | **Owner:** use it in a project | `blueprint add` in the folder of the project | The page and the CLI can work in it | The name is taken: it asks for another. An agent runs it: refused |
| 3 | **Agent:** know the project | `things`, `list`, `read`, `search` | What is there, what uses what, what is planned, the contract of each, what was decided and why, and the bugs | Nobody planned there yet: it is empty, and the agent reads the code |
| 4 | **Agent:** write a plan | `guide`, `write`, `send` | The plan is with the owner | Something is missing: refused, with a list |
| 5 | **Owner:** see what waits | Opens the page | The questions, the contract, and what the agent settled alone | A plan can't be read: it is named, and the others show |
| 6 | **Owner:** decide | Chooses an answer, or writes their own words | The agent hears at once, and writes the contract for that answer | The question was changed meanwhile: it is asked again |
| 7 | **Agent:** follow the owner | `todo` with `wait`, `write`, `send` | The plan is with the owner again | A line of the owner isn't handled: refused |
| 8 | **Owner:** approve | Presses Approve | What is on the screen is approved, with the time and the connection it came through. The agent that waits goes on | Something changed since they looked, or something is open: refused, with what it is |
| 9 | **Agent:** build | `report` each step: built, then accepted after the review. They go by the contract, and not by the questions. At the end, each line of the contract, and what nobody agreed on | The page shows which steps are accepted and what is next. The owner takes what nobody agreed on into the contract, or says what to do with it | Not as agreed: the step goes back. Stuck: it waits for the owner |
| 10 | **Owner:** stop or change | Writes on an approved plan | It is open again, and nobody builds until it is approved. What is accepted and stayed the same stays accepted, unless the owner wrote on it | A late report is refused |
| 11 | **Agent:** go on where another one stopped | `todo`, then `take` | The plan, what is accepted, and the next step | The first window hears that it lost the plan |
| 12 | **Agent:** fix a bug | Story 3 first, then the cause and the fix, then `report` with the `bug` | The bug stays with the plan of its feature, and `search` finds it | The fix changes the contract: story 4. The feature never had an approved plan: refused, and the bug stays where the project keeps such things |
| 13 | **Owner:** let somebody in, or out | `blueprint allow`, `blueprint revoke` | It counts from the next ask | One connection would both write and decide in a project: refused |
| 14 | **Owner:** find out what went wrong | `blueprint trace <id>` | What each part of Blueprint did with that ask, in order, without any text of a plan | |

## What must always hold
1. Nobody builds from a plan that wasn't approved, and an approval holds for exactly what was on the screen.
2. Only a connection that may answer answers, and only one that may approve approves. Neither may write in that project. When, and through which connection, is kept.
3. What the owner said, and an approval, is never lost: not in a crash, and not in a closed window.
4. An answer to a question that was changed doesn't count, and the owner sees that.
5. Everything the owner says is handled, or they see that it wasn't.
6. The same ask twice, or the same event twice, changes nothing more.
7. An approved plan never changes. When something has to change, the plan is opened again, and nobody builds until the new one is approved.
8. One window builds a plan at a time. A step isn't built on one that isn't accepted, and a feature is done only when all steps are accepted, every line of the contract is kept, and the owner saw what nobody agreed on.
9. What is planned is never shown as if it were there, and no plan changes a contract before the owner saw the old text beside the new one.
10. No text of a plan or an answer, and no key, is in the telemetry.

**How it is checked:** from outside, through the CLI and the page, on a real Dolt, a real NATS and a real browser. The core is also checked on the smallest real store, without Docker. No tests of the code itself. `scripts/check.sh` runs on each pull request, and `scripts/up.sh` runs everything for real after a merge. Before a release the owner goes through all three loops with a real Claude Code.

| It should be | How we find out |
| --- | --- |
| Easy to change | Run without NATS, and the loop still works. Run the checks of the core on another store, and no file of the core changes |
| Durable | Kill it many times in the middle of saving. Nothing that was confirmed is gone |
| Easy to find a bug in | Plant a bug in one part. An agent that has only the telemetry names the part |
| Steady under load | Many agents and answers at once, on a real Dolt |

## The page
[ui/index.html](ui/index.html) is the design: the look, the texts and the behaviour, with made-up data. The page is written in React, and the code of the design isn't copied. The design shows more than the first version needs. Its fonts come with the page, so that nothing is loaded from elsewhere.

**The first version shows:**
- **A plan:** the questions, the contract, with the old text beside a line that changes, and what else holds for these things, and words on any place. Marked in it: what the agent settled alone, taken with one press. The agent's words, with what nobody agreed on, and Approve.
- **Building:** where each step stands, with the link to its change, and what is next.
- **The project:** its plans, and the list of `things` by label. Each has its contract, what it uses, what uses it, whether it is there or planned, and a link to its plans. Above them, the contract of the whole project. A plan that can't be read stands there by its name.

**The design doesn't show these yet:**
- The contract as lines under each thing, with the example of each, and the old text beside the new one. The design still has what goes in, comes out and fails, the promises and the small things apart from each other.
- A line with a `setting`: the name, the type and the default. A secret shows its name and type, and that its value is set elsewhere.
- `extensions`: the name of the client, with its fields as plain text.
- `things` of a plan: what it needs, and what it changes, adds and takes out.

## The order
1. **The first loop,** thin and whole. The owner says one sentence to Claude Code, a plan opens in the browser, they answer, the answer comes back into the contract, they approve, and the agent builds from it.
2. **The rest of the first version:** building step by step with a review, bugs, what is known about the project, and what must hold under load and after a crash. Both are in the epic "The first version".
3. **Evaluate on real projects,** and keep, change or take out each part by what comes out.

What comes after that is in the issues with the label `epic`. They have the label `parked` until their turn comes.

## Settled for the first version
- **Who decides:** only the owner approves, on their own computer, without a login. The CLI has no command for it. There is no urgent way around an approval.
- **Replacing a part:** every technology can be replaced. A second one is written when somebody needs it.
- **The way to the core:** `POST /ask` on `127.0.0.1`, with the key as a bearer token and the window's name in `blueprint-window`.
- **Other pages stay out:** every route, also `/health` and the files of the page, looks at `Host` and `Origin`, and no other page may show ours in a frame.
- **Three keys,** for the owner, the page and the CLI. `blueprint up` makes them at the first start, each in a file under `~/.blueprint/keys` that only the owner's account can read. The core has only their hashes.
- **How the page gets its key:** `blueprint up` writes a small file that only the owner's account can read, and opens it in the browser. The file sends the browser on to the page with a code after the `#`. The code works once, for a minute. The page gives it to `POST /enter`, keeps the key it gets, and takes the code out of the address. A wrong code doesn't replace a key that is there. The key itself is never in an address, in a list of programs, or printed.
- **Settings, keys and telemetry** are in `~/.blueprint`, or all together where `BLUEPRINT_HOME` says. They are never read from the folder somebody stands in, because a project could send the key elsewhere.
- **Dolt and NATS** have a password each, which `scripts/setup.sh` makes. Whoever can write to Dolt can write an approval.
- **The plugin** puts the sentence of [hello.txt](../contract/hello.txt) into each session, with a SessionStart hook that runs `blueprint hello`. Outside a project it prints nothing. The skill `/blueprint` is only for a person who types it.
- **A known limit:** a program that listens on the port of Blueprint, Dolt or NATS while that one is stopped may get a key or a password. Only a program that is already on this computer and means harm can do that.

## To be found out on real projects
Nobody knows yet whether these help. They are built in the simplest way, or not at all, until the evaluation says.
- **The four parts** that can be turned off: [the architecture](architecture.md) has the table.
- **A short page for one step,** in place of the whole plan, for whoever builds it. In one small trial with six builds it made no difference, so it isn't there.
- **How much a question needs:** `today`, `why`, `pros`, `cons`, `affects` and `improves` may be too much to read.
- **Rules on locks and on data that several services share.** Without them builds broke only seldom.

## Open
Ask the owner before you build on one of these.
1. **How the plugin listens** when Claude Code sits idle for long. The owner tries it with [try/wake](../try/wake/README.md). Until then the agent waits with `todo`.
2. **Which project** gets the first real plans.
3. **A licence.** There is none, so nobody else may use the code yet.
4. **The name of the command.** `blueprint` is taken on npm and on crates.io. It has to be settled before the first release.
