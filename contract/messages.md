# The messages, draft 0.9

What the page, the CLI and any other client can ask Blueprint, and the rules. The shapes are in [asks.schema.json](asks.schema.json) and [plan.schema.json](plan.schema.json). [examples.json](examples.json) has a real ask and answer of each kind, in the order in which one plan goes through Planning and Building.

    ask     { v: "0.9", id, do, project, plan, args }
    answer  { id, ok: true, ... }  or  { id, ok: false, why: { code, field, says, instead, details? } }
    bell    "look again"

- **A window** is one session of an agent, such as one open Claude Code. A connection can have many.
- **`id`** is random and new for each ask. An ask that changes something is done once for each `id` of a window: the same one again gets its first answer, also after a restart, and with other content it is refused.
- **A refusal** has the `code` of the error, names the field, and says what is wrong and what to do. See "Errors". A refused ask changed nothing. Only with `maybe_saved` nobody knows that.
- **The bell** only says that something changed. If it is lost or comes twice, it does no harm: `wait` hears by itself what changes, and a client that listens to the bell also asks by itself once a minute, and when it connects again.

## Who may do what
One table says it: connection, project, capabilities. A connection is a way in, such as the page, the CLI or later an MCP server. A capability is one thing that it may do. There are no roles.

| Capability | Asks |
| --- | --- |
| none | `guide`, for every connection that Blueprint knows |
| `read` | `things`, `list`, `read`, `todo` |
| `search` | `search` |
| `write` | `write`, `send`, `take`, `report` |
| `answer` | `say` |
| `approve` | `approve`, `drop` |
| `grant` | `grant`, `revoke`, `connections`. Only the owner's own key has it, in every project. That key opens nothing else, apart from `list` without a project and `guide` |

- **A key for each connection.** Blueprint knows a connection by its key, and not by what it says of itself. Whoever makes a connection makes its key. `grant` gets only the hash of the key: `sha256:` and its SHA-256 in hex. So no key is ever in an ask, an answer, the store or the telemetry.
- **Strict from the start.** What isn't in the table is refused. A change counts from the next ask.
- **What a connection may not see doesn't exist for it.** An ask about such a project gets the same refusal as one about a project that isn't there. An open `wait` ends with it once `read` was taken back.
- **A project is there once something is granted in it.** It has the name of its folder. If that is taken, the owner is asked for another one.
- **Whoever writes doesn't decide.** In one project no connection has `write` together with `answer` or `approve`.
- **The owner's key** is given once, at the first start, to whoever runs Blueprint. If it is lost they ask for a new one there, and the old one stops. Nothing else is touched.
- **The first two connections** are the page, with `read`, `search`, `answer` and `approve`, and the CLI, with `read`, `search` and `write`.
- **A connection is one person and one way in, for good.** Its name is in every answer and approval that came through it, so a name is never given to somebody else.
- **Whoever has `write` also names its window,** for everything that changes a plan and for `todo`. The CLI takes `CLAUDE_CODE_SESSION_ID`, which Claude Code sets.
- **The limit:** this stops mistakes, and not an agent that tries to get round it. An agent that can read all of the owner's files can read the keys, and all agents share the key of the CLI. That is why the command that grants asks a person at a terminal.

Below, **the agent** is whoever has `write`, and **the owner** whoever has `answer` or `approve`.

## The asks
| do | args | What it does |
| --- | --- | --- |
| `guide` | | Without `project`. How to write a plan, as `text`: [guide.md](guide.md), and under it the form of a plan, made from the schema |
| `things` | `{ thing? }` | What is known about the project, or one thing with its contract. See "The blueprint" |
| `list` | `{ done?, page_size?, page_token? }` | A line for each plan that isn't done or dropped, in pages: its stage, which window has it and as `agent` whether that one is there, how many `steps` it has and how many are `accepted`, how many `bugs` are open on it, and as `waits` what waits there for the owner. `can`, what this connection may do here. And `parts`, how the parts to try are set. Without `project`: the lines of all projects that it may `read`, each with its `project`, and as `projects` all that it sees, with `can` for each. See "The list" |
| `read` | | All there is on a plan, as `result`. See "What `read` gives". And `agent`, as in `list` |
| `todo` | `{ wait?, mark? }` | What this connection can do now, the `stages` of the plans, and a `mark` that is another one after every change. With `wait`, in seconds, it comes back at once when a plan of the project changed since `mark`. Else it comes back when one changes, or when the seconds are over. With `write` it hears only what is for its window: it can do something else than before, or can no longer do what it could, or a plan that it has is done or dropped. Whatever else changes doesn't end its wait. If nothing in `result` is new to you, wait again |
| `search` | `{ words }` | The places in this project whose texts hold all the words, in the newest plans, the lines and the bugs: `plan`, `title`, `stage`, `at` (the place in the plan) and the start of the `text`. 50 at most, and `more` says that there are others |
| `write` | `{ rev, set, remove }` | The agent's part, by place. A place that is named is written whole, and the others stay: `why`, `build` and the like, and one by one `decisions/<key>`, `things/<key>`, `contract/<thing>/<line>`, `steps/<key>`, `setup/<key>`, `extensions/<client>`. `rev` is the newest, 0 for a new plan. Gives the new `rev`, and `words`, how long the plan is. A refusal about the form names up to 20 faults at once |
| `send` | `{ rev, handled: [{ n, did: done or not, how }] }` | To the owner. What a plan needs for it, also its short texts, is `x-to-send` in the schema. What is missing is refused with a list. A `done` to a way that they took makes a new `rev`, so that a `write` begun before it is refused. Gives the `stage`, the new `rev` when there is one, and which lines are `new`, `changes` and `ends` |
| `take` | | This window has the plan now |
| `report` | One of the forms under "Reports" | What was done on the approved plan |
| `say` | One of: `{ on: decisions/<key>, seen, saw }`, `{ on: decisions/<key>, choose, saw }`, `{ on, words }`, `{ on, words, back }`, `{ on: line/<n>, taken }`, `{ on: contract/<thing>/<line>, says, saw }`, `{ on: setup/<key>, ready: true or false, saw }`, `{ on: plan, stop }` | They looked at a decision (`seen`), which changes nothing that they chose. Or they choose a way: its `decided`, or the `says` of one of its `instead`. That counts as looked at too, and takes back an earlier choice there that is still open. Words go on any place. With `back` they want back what they approved there, the way that they took, or what was taken out, or want a line to stay that the plan ends, and `done` is held against that: rule 9. Where nothing was, `back` is refused, and the same words go without it. With `says` they write a line of the contract themselves, with `ready` they say that something is set up, and with `stop` they stop the build. `saw` is the mark of that place in `read`. Another way, words and a sentence of their own get a number `n`. `decided` gets none, even when one of `instead` says the same: there is nothing to do for it, and an approved plan stays approved. When it takes back another way that is still open, it gets one too if the agent or they wrote something since. If nobody did, the plan gets a new `rev`, so that a `write` begun for the other way is refused. The same way again, while it is open, changes nothing. A sentence of their own also gives the new `rev` |
| `approve` | `{ saw }` | Of exactly what is on the screen: `saw` is the `view` in `read`. Gives a new `rev`, the approved one |
| `drop` | | The plan is over, for good |
| `grant` | `{ to, can, key? }` | Adds these capabilities to a connection in this project, and gives back all that it has here. A new connection needs `key`, the hash of its key. For one that is there, `key` replaces the old one |
| `revoke` | `{ from, can? }` | Takes these back in this project, or all of them |
| `connections` | | Without `project`. Who is connected, what each may do and where, and who changed it last and when |

`write`, `send` and `report` are only for the window that has the plan, except for a `bug` and what was `found`.

A plan is in one stage at a time: **writing, with the owner, approved, done, dropped.** Times are in milliseconds since 1970, and no two are the same, so they also give the order.

### Reports
| args | What it says |
| --- | --- |
| `{ rev, step, state, text, cause?, change? }`, with `state` built, stuck, accepted or back | How a step stands. `rev` is the approved one. `cause` is for a step that came back: rule 10. `change` says where the change can be found, in the project's own words, such as an address or a commit. Blueprint doesn't open it |
| `{ rev, tried: { <line>: { state: kept or not, text } } }` | Which lines of the contract are kept, once all steps are accepted. A line without an example is tried by reading the code, and `text` says so |
| `{ rev, noticed: { <thing>/<line>: { says, check or no_check } } }` | What somebody would notice and nobody agreed on, looked for once all steps are accepted. The owner takes each one, and then it is a line of the contract, or answers. `{}` says that there is nothing |
| `{ bug: { seen, cause, fix, issue? }, change? }` | A bug that was fixed. It stays with the plan of its feature |
| `{ bug: { seen, harm, issue } }` | A bug that an agent saw on the way and that is still open. `issue` says where the project keeps it. It is open until one with the same `issue` and a `fix` comes |
| `{ found: { <key>: { name, label, about, state, uses } } }`, with `state` there or goes | What an agent saw in the code and `things` has wrong or misses |

Any window may report a bug and what it found once the plan was approved at some time, also after it was opened again, but not after it was dropped. They change nothing else on it.

## The contract of a feature
What the owner approves is the contract: how a feature will work, line by line. It is built from, reviewed against, and stays afterwards.

    plan      contract/<thing>/<line>: { says, step, check: { does, gives }, ... }
    things    { <line>: { says, check, plan, state: there or planned, open: [id] } }

- **A line** is one sentence that somebody can see from outside, with one example. Its key is the thing it is about and a name. `project/<line>` holds for the whole project.
- **The decisions go into it.** `settles` names the lines that say what was decided. When the owner takes another way, one of these lines has to change before the agent can say `done`, or the decision itself when the owner wrote such a line themselves. And `decided` has to be that way, word for word. When they went back to `decided`, the contract may be for it already. The decisions, with the reasons and the other ways, stay in the plan, for whoever wants to know why.
- **`says` is what a person notices.** `detail` has what other code relies on: the API, the event, the stored data. A change in either changes the contract. How it is built inside, with the names of files and functions, is only a guess in a step.
- **Each thing has one contract,** and a line has one key for good. A plan that has a line with other words changes it, once the plan is done. `ends: true` takes a line out. Leaving a line out of a plan changes nothing: it holds as before.
- **Blueprint compares, and not the agent.** `read` gives under `today` what each line of the plan says today, or nothing when it is new, and under `holds` what else is agreed on the things that the plan touches. The owner sees the old text beside the new one before they can approve. `send` tells the agent the same: which lines are `new`, which are `changes`, and which are `ends`. It also compares with what the owner approved last: rule 9.
- **`already: true`** is for what is so today and nobody wrote down. It counts from the approval. Everything else counts once the plan is done.
- **An approval holds only while the contract it was given on is the same.** When another plan changed one of its lines or took one of its things out, the plan is in writing again, and `todo` says `because`. Nobody builds until the owner has seen it and approved again. A plan that is done stays done.
- **A thing goes** only in a plan that also ends each line of its contract.

## The blueprint
`things` gives what is known about the project: its features, entities and infrastructure by key, and what holds for the whole of it. With `thing` it gives one, with its contract.

    result     { <key>: { name, label, about, state: there or planned or changing, uses: [key], used_by: [key], plans: [id], open: [id] } }
    project    the contract of the whole project

- **It is made from the plans.** Each plan lists under `things/<key>` what it needs and what it touches: `there` stays as it is, and `changes`, `new` and `goes` are what the plan does with it. Nobody writes it a second time.
- **So a project that already has code fills up part by part,** as plans touch it. Nobody scans it first. A key in `uses` without an entry of its own was never looked at.
- **`there`** counts from the approval, where nobody told of it before. **What the plan does** counts once the plan is done. Until then a new thing is `planned`, one that nobody told of before and that changes is `changing`, and everything else stays as it was.
- **The newest counts.** When a plan is done once more, only a thing that is written differently in it counts again. So an old plan never wins over a newer one.
- **`plans`** are the plans that made or changed it or its contract, or on which it was `found`: the reasons and the bugs are there. **`open`** are those that were approved and are neither done nor dropped.
- **What an agent `found`** counts at once, without the owner, and it is kept who said it. It changes no contract, and a thing that has a contract or an open plan goes only by a plan.
- What is built stays known when its plan is opened again or dropped. What only a dropped plan had planned is gone.
- **Use the key that is there.** Two keys for one thing show it twice.

## What `read` gives
| Field | What it is |
| --- | --- |
| `plan` | The agent's part |
| `rev`, `has`, `stage` | The newest version, the window that has it, and where the plan stands |
| `view`, `marks` | The mark of the whole screen, and one for each decision, line of the contract and thing to set up. A mark is a short hash: another one means that something changed. The order of fields changes no mark |
| `lines` | The words of both sides, with who and when, and with `did`, `how` and `handled_rev` once the agent handled them. Each line of the owner has the `id` of the ask it came with. A line of the agent that says why it didn't do what a line of the owner asked has `answers`, the number of that line. A line about a change of what they approved, wrote or took, or about a line that the plan ends (rules 6 and 9) has `change`, the mark of all that changed. No line has both. A client goes by these two, and never by the words. `chosen` is on a way that they took, and `back` on words that want back what they approved or what was taken out |
| `seen`, `ready`, `wrote` | Which decisions the owner looked at, what they said is set up, and which lines of the contract they wrote themselves, each with who and when. `mark` in `wrote` is the mark of the line as their sentence left it. While `marks` has the same one, nobody changed the line since |
| `not_looked_at`, `not_ready`, `next` | The decisions that the owner didn't look at as they are now. What only they can set up and the build waits for: nothing when that part is off. The steps that can be built now: none unless the plan is approved and everything is set up |
| `stopped`, `dropped` | That they stopped the build, until the plan is approved or sent again, or dropped the plan, with who and when |
| `gone` | What the agent took out since the last approval and isn't in the plan now, each once, with its newest text |
| `today` | What each line of the plan says in the contract today, or nothing when it isn't there |
| `holds` | What else is agreed on the things that this plan touches, and for the whole project |
| `outdated` | Only when another plan changed the contract since: what |
| `approved` | `rev`, `by`, `at`, the plan as it was approved, and `not_looked_at`: the decisions that the owner approved without looking at them |
| `changed` | The places that aren't as in the last approved one |
| `reports`, `told` | Where each step and line stands, and every report and bug, with who and when |
| `bugs` | The open ones |

## Whether the agent is there
Blueprint hears from an agent only when it asks something. `agent` says what it knows of the window that has the plan now, and never guesses. After `take` it is about the new one at once.

| `is` | What it means | The time |
| --- | --- | --- |
| `listening` | It waits right now, with `wait`. As soon as there is something for it to do, it hears | `at`: when it asked last |
| `seen` | It asked something in this project and doesn't wait. It may work, or be gone | `at`: when it asked last, or its wait ended |
| `not heard` | It asked nothing since Blueprint started | `since`: when Blueprint started |

- **An agent is a window of a connection that may `write` in the project.** What the owner's page asks never counts, and neither does another window or another project.
- **An approval ends the wait of an agent,** because it is the news that it waited for. So right after it the agent is `seen`. While the build still waits for the setup, there is no such news, and it stays `listening`. When `at` isn't before `approved.at`, it was waiting when the owner approved, or asked since. When `at` is before, it did neither. That the agent has the approval, nobody can say before it asks again.
- **A wait ends with its connection.** When a client hangs up, that is at once. When its computer sleeps or lost its network, it is after about half a minute.
- **It is only in memory,** changes no mark, ends no `wait` and rings no bell. Whoever shows it hears of it with the next look: when something is saved, such as an approval, and at least once a minute.

## The list
`list` gives a summary, never a whole plan. Whoever opens one asks `read`.

- **What waits comes first,** over all projects that were asked for, and then the others by project and name. `waiting` is how many wait in all, also those on later pages, and it comes with every page. Both count only what this connection may answer, approve or set up. For whoever has `write` nothing waits here: `todo` tells it.
- **`waits`** is missing when nothing waits. Else `for` says what is wanted: `answer`, `approve` or `setup`. `count` is how many lines or things that are, `words` the first line, of a longer one the first 200 signs and "…", and `handled` how many of the owner's lines the agent worked on.
- **It comes in pages.** `page_size` is how many lines you want, 100 when you don't say, and never more than 500. When there are more, the answer has `next_page_token`. The same ask with it as `page_token` gives the next ones. What stands in a token is nobody's business and may change. One that belongs to another ask is refused.
- **Between two pages plans can change.** None that stays as it was is left out. One that begins to wait goes to the front, where the pages were given already. So a later page says `start_again: true` as soon as other plans wait than at the first page, also when `waiting` is the same: ask for the first page again. Among those that are done nothing waits, so their pages never say it. One that waits no more can come a second time, so keep the lines by `project` and `plan`.
- **Plans that are done or dropped** come only with `done: true`, by project and name, in pages too. One on which something still waits for the owner is with the others.
- **A project without a line** still stands in `projects`. That comes with the first page only.
- **A plan that can't be read** has a line with `unreadable: true` in place of its title and stage. It hides no other. The list knows that from when the line was made: at each save, and for all plans at a start when the code that makes lines is another one. What breaks in the store after that, the list doesn't know. `read` and `todo` find it, because they read the whole plan.
- **The stage is the one that `read` gives.** What is worked out when you ask: `agent`, what waits for this connection by its rights and the parts that are on, and, once another plan can put an approved one back into writing, that too.
- **A project that can't be given** has `{ why }` in its place in `projects`, and the others come as always. Whoever shows it marks it, and it alone. What they still have of it from before may only stand there as old. No case of it is known today, because the list reads no whole plan. It stands here so that a client never takes a project that is missing for one without plans.

## How an agent learns to write a plan
Only [guide.md](guide.md) says it, and `guide` hands it out, so every client gives the same text. One sentence in each session sends the agent there: [hello.txt](hello.txt). The plugin puts it at the start of a session, and an MCP server later puts it into its instructions. An agent that nobody tells just writes code. A project without either has the sentence in its AGENTS.md.

## Extensions
A client, such as a plugin, may put its own settings into a plan: `extensions/<client>`, an object of up to 4000 characters with whatever fields it needs. For example `extensions/claude-plugin: { when_offline: continue }`.

- **Blueprint keeps them and never acts on them,** so an extension changes no rule.
- **The owner sees them** as plain text, and the approval covers them. A change after it opens the plan again.
- **A client goes by the approved ones,** in `approved.plan`, and only while the plan is approved.

## What only the owner can set up
An account, a permission, a key from somewhere else: the plan names it under `setup/<key>`, with `what` has to be there and `how` to get it.

- **The build waits** until the owner said of each one that it is `ready`. They can say it at any time, and take it back. Until then `todo` names no step to build, and `built` is refused.
- **It counts for the text that they saw.** When the agent changes it, they say it again.
- **Blueprint believes them** and looks at nothing. If it doesn't work, the step is `stuck`. A password or a key never comes to Blueprint: `how` says where in the project it goes.

## Settings of the project
A setting that a plan adds or changes is a line of the contract with `setting`, and the page always shows it: the `name` as the project writes it, the `type` and the `default`. `says` tells what it does for whoever uses it.

**A password or a key has `secret: true`, and then only `name` and `type` beside it.** The plan names it and never holds it. If something in the setting sounds like a secret (`x-sounds-like-a-secret` in the schema), `secret` has to be said, `true` or `false`. So `MAX_TOKENS` says `false`. This catches a mistake, and can't know every secret in a text. No refusal repeats what somebody wrote.

## Rules
**Planning**
1. **One window has a plan,** from the first `write`. Another one gets it only with `take`, when the owner asks for that. `todo` tells every other window that the plan is taken.
2. **The agent decides, and no question stays open.** The plan that it sends is whole. The owner leaves a decision, takes another way, or says in words what is wrong. Then only that is changed, and everything else stays as it is.
3. **What the owner pressed counts only for the text that they saw.** The way that they choose last on a decision counts, and takes back an earlier choice there that the agent didn't handle yet. Looking at a decision or leaving it never touches a choice. A decision whose text changed since wasn't looked at.
4. **Words are numbered lines** of both sides, and never change. A line of the owner, or a way that they took, is open until the agent handled exactly that number in `send`. `how` is the agent's answer: it is shown at the line, and `todo` names the new ones beside `approve`. A line of the agent, because it didn't do what was asked, is stuck, or changed a sentence of the owner, or gave no reason for a change (rule 9), is open until the owner took it or answered on it.
5. **The owner's words are never refused** because a place was changed or taken out. Only a press or a sentence with an old `saw` is, and then the page keeps what they typed and shows them the new text.
6. **A line that the owner writes stands at once.** With `says` their sentence takes the place of the one in the plan. Only a line of this plan can be written so. One that was to end, or was there `already`, is a change like any other then. A second sentence takes the place of the first.
   - It is open, like words, until the agent looked whether the example and the rest of the contract still fit, and named it in `send`.
   - `done` says that the sentence stands, and is refused when it doesn't. `not` says that something else stands there now, and why.
   - Whenever the agent changed or took out that sentence, also later in this plan and with a reason, the owner gets a line about it. They approve only after they took it or answered. Once they approved another text there, or asked for one with `back`, that one counts, and rule 9 is for it.
7. **One approval, at the end, for the whole.** It needs no open line on either side, nothing missing, and the contract as it was on the screen. Going through the decisions approves nothing, and one that the owner didn't look at doesn't stop them: `todo` names it beside `approve`, and the approval keeps it.
8. **A way, words, a sentence of the owner or `write` on an approved or done plan opens it again.** Then nobody builds until it is approved again. The approved one is kept. **`stop`** does the same to a plan that is being built, without a word. One approval lets it go on: what is built and accepted stays, and only the contract is tried again. If another plan changed the contract meanwhile, the agent sends it again first.
9. **What the agent takes out,** a decision or a line, is shown until the plan is approved. A line that is in the contract stays there: `holds` has it.
   - **What the owner approved doesn't change without a word.** `send` compares each line of the contract with what they said last there. The newest of three counts: what they approved, a sentence of their own, and what they want back. That is every field but its step, its example or `no_check`, and `already`. An approval that they stopped still counts for this. For one that is gone or different, `short.was` has the reason, under `line`. Where it has none, the owner gets a line of the agent that names all that changed, with both texts. When its setting is a secret, or was one, the line says that a value changed, and not which. It never refuses `send`.
   - **A way that the owner took doesn't change without a word either.** When they took a way on a decision, `send` also compares its `decided` with the way that they took last, approved or not. Another `decided`, or a decision that is gone, needs a reason in `short.was`, under `decision`. Where it has none, the owner gets a line of the agent on that decision, with both ways. Other fields of the decision count for nothing here. A decision where they took no way needs no reason. A way that the agent handled as `not` doesn't count, and the one that they took before it still does. When the agent turned from a way, they ask for it again before they heard of that, and the agent says `not`, they get two lines: why not, and what stands there now. The agent's own way counts like any other once they take it, though the agent has nothing to do for that and gets no line. Once they take or approve another way there, the earlier one doesn't count any more. A decision and a line of the contract need a reason each, also when they changed together.
   - **What holds doesn't end without a word either.** Each line with `ends: true` that they haven't approved as ending in this plan needs its reason in `short.was`, under `line`, also the first time that they see the plan. When a thing goes, that is each line of its contract, but until Blueprint knows what holds today only the ones that the plan names. Where it has none, the owner gets a line of the agent. That line has the text that holds today when Blueprint knows it, and else the text that the plan has there. With `back` they want it to stay: the agent leaves it out of the plan, because it holds then, or writes it in that text without `ends`.
   - **A step needs no reason,** and Approve never waits for one: what was agreed on is the contract. A reason that the agent gives stands in `short.was` under `step`.
   - A reason that stood in the approved plan already was for an earlier change, and doesn't count again. When the owner takes a way, what came before it counts for nothing at that decision, a reason as well as what they had heard there, unless the agent says `not`. So they hear once for each time that they take it when the agent turns from it. A change that the owner asked for needs one too. Only the sentence that they wrote themselves needs none: rule 6 tells them when it doesn't stand. When they approved that it ends and it stays after all, they hear it like any other change, unless they rewrote it.
   - They hear a change of either once for each other content, and that goes by all that changed and not by the words of the line. A new approval or a new sentence of theirs begins that anew, and a `not` with its `how` counts as heard for what stood there then. They hear it once more when the agent said `done` to their answer and it is still so. Their answer is whatever they say on that place after they had the line, also on another line about it, however many answers are between. When the agent gives the reason later, or puts the line back, the line is `taken back`.
   - **They want it back.** Words with `back` are for a line of the contract or a decision. They want what they approved there, or else the text that was taken out last, as it was when they said so. At a decision they want the way that they took last, as long as it counts, and only else one of these. When the agent says `done` and it isn't back, the owner gets a line of the agent with both texts, also when `short.was` has a reason. A new reason doesn't close it. It is `taken back` when it is back: what they approved as they approved it, a decision with the same `decided`, and what nobody approved with the same words. An agent that can't put it back says `not` and why, and then what they said before counts again.
   - **A sentence, a way that they take, and `back` say what has to stand there.** Each takes the place of a sentence or a way there that the agent didn't handle yet. It also answers what the agent said of that and is still open, a change or a `not`: such a line is `taken back`. A `not` to other words there stays open. Words with `back` stay open until the agent handled them, but what they want back counts only until they write a sentence there, choose a way, say `back` again, or approve.

**Building**

10. **A step is built, then reviewed, then accepted.** `built` is refused while a step in its `depends_on` isn't accepted, and `accepted` while it isn't built. `back`, with what isn't as agreed, sends it to be built again, also one that was accepted and turns out wrong. A step that came back, or that has a line that isn't kept, is `built` again only with its `cause`, one sentence on why that could happen at all. Without it the report is refused, until the lines of the contract or the `checks` of that step change. In any other report a `cause` is kept, and changes nothing. The owner sees the cause beside what came back. `stuck` waits for the owner's answer. When something has to be otherwise than agreed, the plan is changed and approved again.
11. **A plan is done** when every step is accepted, everything is set up, then every line of its contract is kept, somebody looked for what nobody agreed on, and no words of the agent are open. A line that isn't kept sends its step back, and any new report on a step means that all of that is done again.
12. **A new approval keeps what is accepted.** A step stays built or accepted while it and its lines of the contract are the same. A changed one is built again, and one that the owner wrote on since, or on one of its lines, is reviewed again. The contract is always tried again. A late report on the approval before is refused.
13. **Dropping** is final. Whatever comes after is refused with "the owner dropped it".

**When Blueprint can't be reached,** the client decides what its agent does. Blueprint promises that an approval isn't lost, and that a report sent again with the same `id` from the same window counts once. A client that kept reports sends them first, in their order and with their first `id`. If the owner opened the plan meanwhile, they are refused and it says so.

## What `todo` can say
Each item is one act. A connection gets only the items that its capabilities allow. When `result` is empty and a plan isn't done or dropped, it is the other side's turn.

| Needs | Item | The act |
| --- | --- | --- |
| `answer` | `{ line, on, words }`, from the agent | `say { on: line/<n>, taken }`, or words on it |
| `answer` | `{ set up: [key] }`, once the plan is approved | Set it up, and `say { on: setup/<key>, ready: true, saw }` |
| `approve` | `{ approve: rev, handled: [n], not looked at: [key] }` | Go through these decisions, read how the agent handled these lines, and `approve` |
| `write` | `{ line, on, words, about?, chosen?, rewritten?, back? }`, from the owner. `about` is the place, when they answered on a line, however many lines are between. With `chosen` the words are the way that they took, and with `rewritten` the sentence that they wrote into the contract, where it stands already. With `back` they want back what stood there | `write` what it changes, and name it in `send` |
| `write` | `{ write and send: rev, because? }`. `because` is there when another plan changed the contract | `write`, `send` |
| `write` | `{ rev, have another agent review, build, waits for the setup, waits for the owner, accepted }`, each a list of steps, or of keys of `setup`, and only those that have one | Review what is built, build what can be built now, and `report` with this `rev`. The two that wait are no work, and `accepted` is there to know |
| `write` | `{ rev, have another agent try: [line], and look for what nobody agreed on }`, only what is left of it | `report` what was `tried` and what was `noticed`, with this `rev` |
| `write` | `{ with another window: name }` | Nothing, or `take` when the owner asks |

## Errors
[errors.json](errors.json) is the list of all that Blueprint refuses with. It says for each `code` when it comes, what it says, what to do, and what stands in its `details`. A change to an error is made there, and only there. In its texts `{name}` is a fact of the error, and `{open.line}` the `line` of each one in `open`.

- **A program goes by `code`,** and never by a sentence. `report`, `things` and `search` have no codes of their own yet beside `cause_missing`: they come with those asks.
- **`field`** says which part of the ask was wrong, by its place. One that is missing or that nobody knows is named itself: `steps/s3/title`.
- **`details`** are the facts, by their names, such as `{ newest: 7 }`. It isn't there when there are none. It never holds a secret, and never repeats what somebody wrote into the refused ask. One name has one kind of value: `line` is the number of a line, and `requirement` the key of a line of the contract.
- **With several faults** `code`, `field`, `details` and `copy` are those of the first, and `says` names up to 20.
- **`owner`** in the list is what the owner reads instead of what a program reads. Blueprint gives these words to the key of the page, because they say what to press there. The owner's own key is used at a terminal, and gets the words for a program. Without a key, or with one that nobody knows, it can't tell and gives the words for a program.
- **`copy: true`** under `owner` marks an error that the owner can't mend alone. It goes out in `why` to the key of the page and to nobody else, and is missing with every other error. The page has a button with it that copies the `code`, the time, the `do`, the `id`, the project and the plan for their agent, and never `field`, `says`, `instead` or `details`.
- **No key, code or password comes back.** Blueprint hides those that it knows, in the whole refusal and in the telemetry: its keys, the code of the link, and the passwords in its settings, from 8 characters on. An `id` with one in it is refused. Whatever else somebody wrote comes back only when it has the form of a version, a field's name or a key of the contract, which has at most 64 characters, and two such parts for a line of the contract. So another password can come back only when it is written like such a one, or stands in the `id`, in the name of the window or in the plan itself.
- **There can be more in `why`** than a client knows. It ignores such a field. An error with a `code` that it doesn't know it shows by `says` and `instead`.
- **The telemetry** has the `code` and the first part of `field`, and never `says`, `instead` or `details`. The `id` of the answer leads to it, and so every answer has one. When the ask had none that could be read, or a wrong one, Blueprint makes a random one. It belongs to that answer: asking again with it repeats nothing.

## Limits
These are refused like any other ask: one of more than 1 MB (1,000,000 bytes as they come, with their spaces), one that isn't all there 20 seconds after its headers, one more than 32 levels deep, a whole number above 2^53 (write it as text), a project name over 100 characters, a window name or an `id` over 200, another `v` than Blueprint's own, and any ask while the store is busy. An ask of a wrong shape never crashes anything. Blueprint reads every ask to its end before it answers, also one that it refuses, so that the answer and the next ask on that connection arrive. What is over 1 MB it throws away. Whoever sends over 100 MB more, or is still sending after these 20 seconds, is cut off and can lose the answer.

When something broke after the saving, the answer says that it may have been saved. The same ask with the same `id` tells. A refusal of a later try speaks of that try alone: with `ask_too_slow`, `store_busy`, `store_away`, `too_many` or `broke` it doesn't tell whether an earlier one with this `id` was saved. A plan that can't be read doesn't hide the others: `todo` and `search` name it under `unreadable`, and `list` in its line. The whole record is looked at, not only the plan in it. `wait` is at most 3600 seconds. `list` is answered or refused within 10 seconds after it arrived, with all waiting in it.

## Versions
- **A new field in a plan, which may be missing, needs no new `v`.** Whoever doesn't know it keeps it and passes it on. A new field in an ask needs one, because an ask with a field that nobody knows is refused. A new field in an answer needs no new `v` either. Whoever doesn't know it leaves it. Until the first release this is a draft, and 0.9 stays 0.9.
- **Taking out, renaming or a new meaning is a new `v`.**
- **A plan of another form can't be read.** Blueprint names it as `unreadable` and leaves it alone.
- A client with another `v` is refused with `other_version`, and a program reads both numbers.

## Known limits
They stay until two real plans show that they matter.

- `read` gives an approved plan twice in full.
- That one plan needs another one first is only words, in `assumes`.
- Search is in one project at a time.
- An agent whose program is frozen keeps its connection, and is `listening` until its `wait` is over.
- After a hard kill of an agent, or `claude stop` of a session in the background, it stays `listening` up to the end of its `wait`.
- When `write` is taken from a connection in the middle of a plan, its window hears that only at its next ask. The approval stays, and another window takes the plan.
- With `answer` and `approve` on two connections, the agent's answers to words are named only beside `approve`.
- Whoever has `answer` can stop a build, or open an approved plan again with words. That only ever stops a build. With `ready` it lets an approved one begin.
- Blueprint can't prove that the agent that reviewed was another one, and can't tell whether a `cause` is the real one, or whether a step under another key is one that came back. The review and the owner can.
- A line that was made weaker before its first approval is seen only in `changed`.
- Two plans that change the same thing: what the later one says of its `uses` stays.
- When the owner answers a `noticed` line with "take that out" and the agent changes no line, no step is built again. The agent has to change the plan.
- When a plan is dropped on which another one relied, that one can stay open with nothing in `todo`. Words of the owner bring it back.
- Two plans may plan the same line at once. `things` shows both under `open`, and the later one is stopped only when the first is done.
- A plan becomes done with a `report` or a `say`. When the last thing that it waited for goes away in another manner, such as turning a part off, it stays approved with nothing in `todo`, until the owner writes a word.
- What changed in the code and nobody told isn't in `things`.
- A bug is kept with a plan. For a feature that never had one, it stays where the project keeps such things.
- After `/clear` Claude Code has a new session id, so the window has to `take` its plan again.
