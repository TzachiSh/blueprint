# The messages, draft 0.6

Five drafts ran, and each time a clean agent looked for where they break (`trial/`). `examples.json` holds a real ask and answer of each kind, in the order of one loop.

    ask     { v: "0.6", id, do, project, plan, args }
    answer  { id, ok: true, ... }  or  { id, ok: false, why: { field, says, instead } }
    bell    { project, plan }      "look again". No content. Lost or twice, it does no harm: `wait` hears every change by itself

**Who asks** comes from the way in, never from the ask. In the first version there is no login: the page holds a key that is made when the user runs `blueprint up`, and an ask with it is the owner's. Everything else is the agent. That stops a mistake, not an agent with a terminal that sets out to get round it. The CLI names the agent's window by `CLAUDE_CODE_SESSION_ID`, which Claude Code sets, and refuses to write without a name. **`id`** is random, made anew for each ask. The same one with the same content is done once, and gets its first answer also after a restart. With other content it is refused. A refused ask changed nothing and isn't remembered. An ask of a wrong shape is refused with the field, and never crashes anything.

| do | Who | args | What it does |
| --- | --- | --- | --- |
| `list` | all | | A line for each plan: its place, and which window has it |
| `read` | all | | All there is on the plan, with `view`, the mark of the whole screen, `marks`: one for each question, by its place, and one for `small`, and `changed`: the places that aren't as in the last approved one |
| `todo` | all | `{ wait?, mark? }` | What waits for me, the place of each plan, and a `mark`. With `wait` it comes back once any plan of the project changed since `mark`, or when the seconds are over. So look at `result`, and wait again when nothing there is new to you |
| `write` | the window that has it | `{ rev, set, remove }` | The agent's part, by place: `why`, `build` and the like whole, and one by one `contract/<key>`, `decisions/<key>`, `small/<key>`, `steps/<key>`, `promises/<key>`. `rev` is the newest, 0 for a new plan. Gives the new `rev` |
| `send` | the window that has it | `{ rev, handled: [{ n, did: done or not, how }] }` | To the owner. It needs `title`, `about`, `why`, `today`, `build`, a `contract`, a step, a promise, and `small` or `nothing_small`. Refused with a list of what is missing |
| `say` | owner | `{ on, choose, saw }`, `{ on: small, taken, saw }`, `{ on, words }`, `{ on: line/<n>, taken }`, `{ drop }` | One of these forms. `saw` is the mark of that place in `read`. Words get a number `n` |
| `approve` | owner | `{ saw }` | Of exactly what is on the screen: `saw` is the `view`. Gives a new `rev`, the approved one |
| `take` | agent | | This window has the plan now |
| `report` | the window that has it | `{ rev, step, state: built, stuck or otherwise, text }`, `{ rev, promise, state: kept or not, text }` | On the approved plan, with its `rev`. Also when it is done: then it isn't any more |

A plan stands in one place at a time: **writing, with the owner, approved, done, dropped.**

## What `read` gives
`plan` is the agent's part. The rest is the brain's: `rev`, `has` (the window), `place`, `lines` (words of both sides, with `did` and `how`), `chosen` (the owner's choices), `gone` (what the agent took out), `approved` (`rev`, `by`, the plan and the answers as they were approved), `reports` (what holds now) and `told` (every report), and `view`, `marks`, `changed`. Go by `place`. `state` and `small_taken` are the trial's own and will go.

## Rules
1. **One window has a plan,** from the first `write`. Another one gets it only by `take`, when the user asks for that. No clock decides it. To every other window `todo` says that the plan is with another one, so the old one hears that it lost it, and a new one after a restart hears that there is something to take.
2. **`pick` says which answer the plan is written for.** The agent sets it. While the owner's choice is another one, the agent has work: write the plan for it and set `pick`, or ask anew. Until then `send` and `approve` are refused.
3. **A choice counts only for the question and answers that the owner saw.** While the text is another one, or after it was taken out, the question is asked again. A new `pick`, `because` or `unless` doesn't ask again. The same choice twice changes nothing.
4. **Words are numbered lines,** the owner's and the agent's in one list, and never change. A line of the owner is open until the agent handled exactly that number in `send`. `how` is the agent's answer: it is shown at the line, and `todo` names the new ones beside `approve`. A line of the agent (it didn't do what was asked, it is stuck, it did otherwise, a promise isn't kept) is open until the owner took it or answered on it with words.
5. **The owner's words are never refused** because a place was written anew or taken out.
6. **Approval needs:** a choice for every decision, and the plan written for it; the small things taken; no open line on either side; nothing missing.
7. **A choice, words or `write` on a plan that is approved or done opens it again.** Then nobody builds until it is approved again. So "stop" is only words. The approved one is kept.
8. **What the agent takes out,** a question with the owner's choice, a small thing or a promise, is shown with the small things until these are taken again. "Nothing small" is said in words.
9. **Every approval starts the reports anew.** What is already built the agent looks at against the new text and reports again. So a late report on the one before is refused. A step that is reported again takes off all promises. A promise that isn't kept takes off its step. `otherwise` is built, but not as written, and waits for the owner.
10. **Done** is: every step built, then every promise kept, and no open line. When all is built, the agent is told to have a clean agent compare the code with the promises. Blueprint shows who said what. It can't prove it.
11. **Dropping** is final and closes all. `list` and `todo` show the place, and whatever comes after is refused with "the owner dropped it".

The store: `add` (all or nothing, on top of the newest, with the id of the ask and its answer), `get`, `list`, `find` by the id of an ask. It keeps every version.

## What `todo` can say
Each item is one act, and doing it at once is never refused.

| To | Item | The act |
| --- | --- | --- |
| Owner | `{ choose: key }` | `say` with `choose` |
| Owner | `{ take: small }` | `say` with `taken` |
| Owner | `{ line, on, words }`, from the agent | `say { on: line/<n>, taken }`, or words on it |
| Owner | `{ approve: rev, answers: [n] }` | Read the answers at these lines, and `approve` |
| Agent | `{ line, on, words }`, from the owner | Name it in `send` |
| Agent | `{ write it for, decision, now }` | `write` the plan for that answer, with `pick` |
| Agent | `{ write and send: rev }` | `write`, `send` |
| Agent | `{ rev, build: [key], waits for the owner: [key] }` | Build, and `report` with this `rev`. A step waits when the owner has a line of it open, and then so does what depends on it |
| Agent | `{ rev, have a clean agent compare the code with: [key] }` | `report` on each promise, with this `rev` |
| Agent | `{ with another window: name }` | Nothing, or `take` when the user asks |

## Limits
An ask of more than 1 MB, one that is too deep, and a store that is busy, are refused like any other ask. `wait` is at most 3600 seconds.

## Known, and left until two real plans show that it matters
- A step or a part of `contract` that was taken out, and a promise that was written weaker, are seen only in `changed`, after a first approval.
- Every approval has the agent say again of each step that it is built.
- After `/clear` Claude Code has a new session id, so the window has to `take` its plan again.
