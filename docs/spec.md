# What Blueprint does

This describes the first version. What is there today is much less: [see here](README.md).

Blueprint is where the owner of a project and their coding agents meet. **The blueprint** is what is known about the project: its features and what they use, the contract of each, what is only planned, what was decided and why, and which bugs were fixed. Agents read it before they start, and every piece of work goes back into it.

**The contract of a feature** says how it works, line by line, in sentences that the owner can check. In a plan the agent decides everything and writes the lines for it. The owner goes through the decisions, and what they want otherwise changes the lines. What the owner approves is what gets built and reviewed, and it stays the contract until a later plan changes it.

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
| **Planning,** for something new and for a change | The agent learns what is there, decides, and writes a plan with the whole contract. The owner goes through its decisions, takes another way where they want one, and approves the whole once | An approved plan, with the contract | The owner drops it |
| **Building,** only from an approved plan, in any session and by any agent | The agent goes on alone to the end, and stops for the owner only when something can't be as agreed. It builds the next open step. Another agent, which didn't write it, reviews it against the contract. If it isn't as agreed, it goes back | One more accepted step. After the last one another agent tries each line of the contract, and looks for what nobody agreed on. Then the feature is done, and this is how it works | The plan has to change. Then it goes back to planning, and what is accepted stays |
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
| 5 | **Owner:** see what waits | Opens the page | What waits, and the plan: one decision on a screen, and the contract | A plan can't be read: it is named, and the others show |
| 6 | **Owner:** go through it | On each decision: what the agent decided, why, and the other way. Next leaves it. Or they take the other way, write what is wrong, or write a line of the contract themselves | Only that comes back changed, and the rest stays | The decision was written anew meanwhile: the press is refused, and they see the new one |
| 7 | **Agent:** follow the owner | `todo` with `wait`, `write`, `send` | The plan is with the owner again | A line of the owner isn't handled: refused |
| 8 | **Owner:** approve | Presses Approve, once, for the whole plan | What is on the screen is approved, with the time and the connection it came through. The agent that waits goes on | Something changed since they looked, or something is open: refused, with what it is |
| 9 | **Agent:** build | `report` each step: built, then accepted after the review. They go by the contract. At the end, each line of the contract, and what nobody agreed on | The page shows which steps are accepted and what is next. The owner takes what nobody agreed on into the contract, or says what to do with it | Not as agreed: the step goes back, and it isn't taken as built again without its cause. Stuck: it waits for the owner |
| 10 | **Owner:** stop or change | Presses Stop, or writes on an approved plan, other than an answer to a stuck step | It is open again, and nobody builds until it is approved. After a mere stop it goes on with the next step. What is accepted and stayed the same stays accepted, unless the owner wrote on it | A late report is refused |
| 11 | **Agent:** go on where another one stopped | `todo`, then `take` | The plan, what is accepted, and the next step | The first window hears that it lost the plan |
| 12 | **Agent:** fix a bug | Story 3 first, then the cause and the fix, then `report` with the `bug` | The bug stays with the plan of its feature, and `search` finds it | The fix changes the contract: story 4. The feature never had an approved plan: refused, and the bug stays where the project keeps such things |
| 13 | **Agent:** leave a bug that has nothing to do with the step to another one | That one finds the feature, opens an issue where the project keeps them, and does `report` the `bug` with its `issue` | The building goes on, and the bug stands on its feature until it is fixed | The bug stops the step: it is fixed first, as a change of its own |
| 14 | **Owner:** let somebody in, or out | `blueprint allow`, `blueprint revoke` | It counts from the next ask | One connection would both write and decide in a project: refused |
| 15 | **Owner:** find out what went wrong | `blueprint trace <id>` | What each part of Blueprint did with that ask, in order, without any text of a plan | |
| 16 | **Owner:** set up what only they can | Reads in the plan what it needs and how to get it, does it, and marks it | The build begins, or goes on, once all of it is marked | They marked it and it doesn't work: the step is stuck, and they hear |

## What must always hold
1. Nobody builds from a plan that wasn't approved, and an approval holds for exactly what was on the screen.
2. Only a connection that may answer answers, and only one that may approve approves. Neither may write in that project. When, and through which connection, is kept.
3. What the owner said, and an approval, is never lost: not in a crash, and not in a closed window.
4. What the owner pressed on a decision doesn't count for one that was written anew, and they see that. An approval keeps which decisions they didn't look at.
5. Everything the owner says is handled, or they see that it wasn't. A sentence that they wrote into the contract is never changed in that plan without telling them. A later plan shows it beside the new one, like every line.
6. The same ask twice, or the same event twice, changes nothing more.
7. An approved plan never changes. When something has to change, the plan is opened again, and nobody builds until the new one is approved.
8. One window builds a plan at a time. Nothing is built while something is missing that only the owner can set up. A step isn't built on one that isn't accepted, and a feature is done only when all steps are accepted, every line of the contract is kept, and the owner saw what nobody agreed on.
9. What is planned is never shown as if it were there, and no plan changes a contract before the owner saw the old text beside the new one.
10. No text of a plan or an answer, and no key, is in the telemetry.
11. A second press never does something else than the first: no button takes the place of one that was just pressed, and where one has to, it ignores that press.

**How it is checked:** from outside, through the CLI and the page, on a real Dolt, a real NATS and a real browser. The core is also checked on the smallest real store, without Docker. No tests of the code itself. Random games look that no rule breaks: a short sample with the same seeds in `scripts/check.sh`, and a long run with new ones after a change to the rules in the core and before a release. `scripts/check.sh` runs on each pull request, and `scripts/up.sh` runs everything for real after a merge. Before a release the owner goes through all three loops with a real Claude Code.

| It should be | How we find out |
| --- | --- |
| Easy to change | Run without NATS, and the loop still works. Run the checks of the core on another store, and no file of the core changes |
| Durable | Kill it many times in the middle of saving. Nothing that was confirmed is gone |
| Easy to find a bug in | Plant a bug in one part. An agent that has only the telemetry names the part |
| Steady under load | Many agents and answers at once, on a real Dolt |

## The page
[ui/index.html](ui/index.html) shows what the page has on it and how it behaves, with a made-up shop. Open it in a browser, because the file is large and mostly code for the example. The owner chose another look since: it is in [style.css](../app/page/src/style.css), with its colors, letters and sizes in one place at the top. The page is written in React, and the code of the design isn't copied. Its fonts come with the page, so that nothing is loaded from elsewhere.

**The first version shows:**
- **A plan,** fast to go through: one decision on a screen, with what the agent decided, why, and the other way. **Next** leaves it and goes on. After the last one the whole contract, and one **Approve**. The owner can also approve at once. How many decisions they are led through is a setting, and one that can't be undone is always among them. The others stand by name before Approve, and not only as a number.
- **The contract,** with the old text beside a line that changes, and what else holds for these things. What a person notices comes first. API, events, stored data and how it is built inside open with a press. Words go on any place, and the owner can write a line anew. A setting is always shown, and so is what only the owner can set up, with a mark for each. Then the agent's words, and what nobody agreed on.
- **Building:** where each step stands, with the link to its change, and what is next. For a step that came back, what was wrong and its cause. One press stops it.
- **The project:** one card on top says where it stands and what waits for the owner. Under it Features, Entities and Infrastructure, each with its contract, what it uses, what uses it, whether it is there or planned, its open bugs and its plans. Then the contract of the whole project. A plan that can't be read stands there by its name.

**The design shows more than the first version needs.** Leave out: the style guide, the research and the packages of a project, troubleshooting, its questions about the project itself, the drawings of how a feature runs, and choosing agents, effort or a model.

**Where the design and [the messages](../contract/messages.md) differ, the messages are right:**
- **Words on a plan that is done** open it again, also when they change nothing. The design leaves it done until something changes.
- **While something isn't set up,** only the building waits. A step that is built still gets its review.
- **Five seconds to undo an approval** are the page's own: it sends `approve` after them.
- **"Being built"** is known only when the agent said `started`, and is right only while that agent is there. The page knows which lines were kept, and not which one is tried now.
- **Two decisions that don't fit together** are for the agent to see. Blueprint doesn't look for them.
- **A decision has** `decided`, `why` and `instead` with `means`. The design splits these into a name, what speaks for it and against it, and an example.

**The design doesn't show yet:** dropping a plan, the cause of a step that came back, an open bug with its issue, what else holds for the same things, a line with a `setting`, `extensions`, a plan that the agent still writes, and one that can't be read.

## The order
1. **The first loop,** thin and whole. The owner says one sentence to Claude Code, a plan opens in the browser, they go through it, what they want otherwise comes back into the contract, they approve, and the agent builds from it.
2. **The rest of the first version is planned in Blueprint itself:** building step by step with a review, bugs, what is known about the project, and what must hold under load and after a crash. So Blueprint is the first real project that uses it.
3. **Evaluate on real projects,** first on that one, and keep, change or take out each part by what comes out.

What comes after that is in the issues with the label `epic`. They have the label `parked` until their turn comes.

## Settled for the first version
- **Who merges Blueprint's own changes:** the agent, only into `dev`, once the reviewer finds nothing to change.
- **Who decides:** only the owner approves, in a browser that they let in, without a login. The CLI has no command for it. There is no urgent way around an approval.
- **Replacing a part:** every technology can be replaced. A second one is written when somebody needs it.
- **The way to the core:** `POST /ask` on `127.0.0.1`, with the key as a bearer token and the window's name in `blueprint-window`.
- **Other pages stay out:** every route, also `/health` and the files of the page, looks at `Host` and `Origin`, and no other page may show ours in a frame.
- **Three keys,** for the owner, the page and the CLI. `blueprint up` makes them at the first start, each in a file under `~/.blueprint/keys` that only the owner's account can read. The core has only their hashes.
- **How the page gets its key:** `blueprint up` writes a small file that only the owner's account can read, and opens it in the browser. The file sends the browser on to the page with a code after the `#`. The code works once, for a minute. The page gives it to `POST /enter`, keeps the key it gets, and takes the code out of the address. A wrong code doesn't replace a key that is there. The key itself is never in an address, in a list of programs, or printed.
- **Settings, keys and telemetry** are in `~/.blueprint`, or all together where `BLUEPRINT_HOME` says. They are never read from the folder somebody stands in, because a project could send the key elsewhere.
- **Dolt and NATS** have a password each, which `scripts/setup.sh` makes. Whoever can write to Dolt can write an approval.
- **The plugin** puts the sentence of [hello.txt](../contract/hello.txt) into each session, with a SessionStart hook that runs `blueprint hello`, and under it what is so only in Claude Code, such as how to wait in the background. Outside a project it prints nothing. The skill `/blueprint` is only for a person who types it.
- **A known limit:** a program that listens on the port of Blueprint, Dolt or NATS while that one is stopped may get a key or a password. Only a program that is already on this computer and means harm can do that.

## To be found out on real projects
Nobody knows yet whether these help. They are built in the simplest way, or not at all, until the evaluation says.
- **The parts** that can be turned off: [the architecture](architecture.md) has the table.
- **A short page for one step,** in place of the whole plan, for whoever builds it. In one small trial with six builds it made no difference, so it isn't there.
- **How much a decision needs:** `today`, `why` and `instead` may be too much to read, or too little. And how many decisions somebody looks at before they approve: `not_looked_at` tells.
- **How the agent works by the guide:** that it decides alone, builds to the end alone, and leaves another bug to an agent in the background. [The architecture](architecture.md) says how each is exchanged.
- **Rules on locks and on data that several services share.** Without them builds broke only seldom.

## Open
Ask the owner before you build on one of these.
1. **How the plugin listens** when Claude Code sits idle for long. The owner tries it with [try/wake](../try/wake/README.md). Until then the agent waits with `todo`.
2. **A licence.** There is none, so nobody else may use the code yet.
3. **The name of the command.** `blueprint` is taken on npm and on crates.io. It has to be settled before the first release.
