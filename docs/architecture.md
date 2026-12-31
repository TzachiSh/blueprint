# The architecture

This describes the first version. What is there today is much less: [see here](README.md).

One core that decides, and an app that runs it and brings the technology.

```
blueprint/
  contract/        what can be asked: the messages, the schemas, the list of errors, examples, the guide, and the types made from them
  core/            decides. A library that runs nothing by itself
    gateway/         the one way in: who asks, may they, is it well formed. Then load, hand to a feature, save, tell
    features/        what it can do, one folder each
      things/          things
      read/            list, read, todo, guide
      search/          search
      write/           write, send, take
      answer/          say
      approve/         approve, drop
      report/          report
      grant/           grant, revoke, connections
    entities/        what it knows, with one owner each
      plan/            what a plan is, what is open on it, where it stands
      project/         what is known: the things and their contracts. One record for each project
      access/          who is connected, with which key, and what each may do where
    ports            what it needs from outside: store, events
    parts            what can be turned off or replaced alone
  sdk/             for whoever connects: `ask`, and waiting. rust/, and ts/, which also hears the bell
  checks/          the stories, the random games, and what every store has to pass
  app/             runs the core, and brings the technology
    main             starts, and puts the parts together
    config/          every setting, once
    keys/            a file for each key, and the one that brings the page its key
    server/          listens on this computer, hands each ask to the core, gives the page its key, serves the page
    store/           Dolt, and its backup. sql/ has its SQL
    events/          NATS
    telemetry/       notes what the core did in a file on this computer, and what the store waits for when that takes long. `blueprint trace <id>` reads them
    cli/             what the agent and the owner type
    page/            React
    plugin/          for Claude Code: a hook and a skill. .claude-plugin/ at the root says where it is
  scripts/         the short check, the rules, and starting everything for real
  try/             trials on the owner's computer, not a part of the product
```
`app/mcp/` comes later.

**Six packages in one Cargo workspace.** They are the fewest with which the build itself holds who may use whom:

| Package | Uses | What the build stops |
| --- | --- | --- |
| `contract/` | nothing | |
| `core/` | contract | A core that knows Dolt, NATS or the app |
| `sdk/rust` | contract | A client that draws the core in |
| `app/cli` | sdk | A CLI that goes round the gateway |
| `checks/` | contract, core | Checks inside what ships |
| `app/` | contract, core, cli, and checks for its tests | It is the one program |

The page is a TypeScript package and uses `sdk/ts`. MCP will be the seventh. Another project can use `core/` straight from the repository. Nothing is published before `contract/` is stable.

**Every part has the same shape.** `mod.rs` has what goes in and what comes out, and names the check that goes through the part from outside. In a feature and in the gateway, `run.rs` has what it does. More files come beside it when it grows. A feature also says what it loads (this plan, all plans, what is known about the project, or the table of connections), what of it it changes, and which function gets it. The gateway reads that, and knows no ask by name.

## The rules
| Rule | Who holds it |
| --- | --- |
| Decisions are only in the core | A reviewer. The build helps, because the CLI and the page can't reach it |
| In the app no part uses another. Only `main` puts them together, and hands each its settings | `scripts/rules.sh` |
| `store` and `events` fill the core's ports. `cli`, `page` and `mcp` speak only through the sdk | The build |
| Each ask, with the capability that it needs, is defined once, in `contract/` | The build makes the types from it. A reviewer looks that nobody writes a second one |
| Each error is defined once, in `contract/errors.json`. The code names only its code, the field and the facts | The build: `code!` takes no code that isn't there. A reviewer looks that nobody writes a sentence beside it |
| Each setting is written once, in `app/config` | `scripts/rules.sh`: nobody else reads the environment |
| Every part has a check | `scripts/rules.sh` looks that the check is there. A reviewer looks that it checks something |

## Parts to try
We find out on real projects what helps. So each of these can be turned off or replaced alone, under `[parts]` in `~/.blueprint/config.toml`, and nothing else depends on it. At the start the telemetry notes which ones ran.

| Setting | On | Off, or another one |
| --- | --- | --- |
| `guide` | The guide of the contract | A file with another text |
| `review` | Another agent reviews each step before the next one | A step that is built counts as accepted |
| `noticed` | At the end an agent looks for what nobody agreed on | A plan is done without that |
| `setup` | The build waits until the owner set up what only they can | The page only shows it, and nothing waits |
| `stop` | The owner stops a build with one press | There is no such press: they write what is wrong |
| `rewrite` | The owner writes a line of the contract themselves | They write words on the line, and the agent changes it |
| `cause` | A step that came back is built again only with a sentence on why that could happen | It is built again without one |
| `small_decisions`, off at first | The page leads the owner through every decision | It leads them through the large ones and those that can't be undone. The others stand by name before Approve |

`list` tells the page how they are set, and the page leaves out what is turned off. **What only the guide says** is changed there, or tried with another file under `guide`, and no code depends on it: what the agent asks the owner and what it decides itself, that it builds to the end alone, that another agent looks after a bug that has nothing to do with the step, and when a fix needs no plan. What isn't here, such as the contract and the approval, is what Blueprint is. A new part to try gets a line here, a field in `contract/asks.schema.json`, the same in the list of `contract/trial/core.py`, which writes `contract/examples.json`, and its default in `core/src/parts.rs`. The settings, `list` and the telemetry take it from there. Beside that, only the code that acts on it names it, in the core or on the page.

## What goes in and what comes out
| Part | In | Out | When it fails | Used by |
| --- | --- | --- | --- | --- |
| sdk | An ask. It adds `v`, and an `id` if there is none | The answer | The connection is lost: the same `id` again. No answer in time: it ends, and the ask may have been saved. The time is 30 seconds, or what `longest` says. Whoever only looks can end it sooner with `ends` | page, cli, mcp |
| app/server | An ask and a key, from this computer only | The core's answer, as it is | It comes from elsewhere: refused before the core | sdk |
| core/gateway | An ask, a key, a window | An answer with the same `id` | A refusal, and nothing is saved | app/server |
| a feature | What it loads, the args, and who asks | The answer, and the changed record | A refusal, and the change is thrown away | gateway |
| entities/plan | A plan | What is open and for whom, where it stands, its marks | It can't be read: it is named, and hides no other | features, gateway |
| entities/project | A plan that was approved, finished or dropped, or what an agent found | What is there, what is planned, the contract of each thing | It can't be read: `things` says so, and everything else goes on | features/things, read, write, answer, approve, report |
| entities/access | A key, a project, a capability | Who it is, and that they may | A refusal | gateway, features/grant |
| app/store | Records on top of version n, with the id of the ask | All of them are saved, or none | Somebody was first: load again. A known id: the first answer | gateway, by its port |
| app/keys | Whose key | The key, from a file that only the owner's account can read | It isn't there: how to get one | main, which hands it on |
| app/events | "Something changed" | "Look again" to whoever listens | It is lost: whoever waits hears it by `todo` | gateway, by its port |

**How an ask goes through them:**
1. The sdk sends it to the server, which hands it to the gateway.
2. The gateway puts asks that change the same record in line, in the order in which they came, and one waits there for 15 seconds at most. It asks `access` who it is and whether they may, and once more when an ask had to wait there. It loads what the feature names and hands it over.
3. The feature gives back the answer and the changed record, or a refusal.
4. The gateway saves the record, the `id` and the answer together. Only then it tells the events.
5. NATS says "look again", and the page asks again. An agent hears it in its open `todo`, or the next time it asks.

One `id` goes the whole way, and every line in the telemetry about an ask has it. A line about slow steps has it at each step.

## Settled
- **Saved first, told after.** A crash between the two loses the bell, and not the approval. The other way round, an agent could build on an approval that isn't there.
- **Each ask runs to its end** in a task of its own, also when the client went away. Otherwise something could be saved and nobody told.
- **The core and its ports are async** (tokio). `wait` sleeps until the core's next save, and doesn't look at the store again and again. When Blueprint stops, open waits end.
- **A refusal names the error and the field.** The generated types can't say what was wrong, so the gateway checks an ask against the part of the schema that its `do` names (`jsonschema`), and `core/src/fault.rs` gives each fault its code. What somebody wrote isn't in it.
- **A plan is kept as it came,** with the fields that nobody knows. A type written by hand would lose them.
- **The owner's key** is made by the core at the first start and given once. `main` writes it into a file that only the owner's account can read, and the store has only its hash. If it is lost, `up --new-owner-key` makes a new one.
- **`blueprint add`, `allow`, `revoke` and `connections`** use the owner's key. The first three ask at a terminal, and refuse where nobody sits at one or where Claude Code started them.
- **Which folder is which project** is in the settings, so two folders of one name don't end up in one project.
- **A plan and the project are saved together,** in one `add`, so what is known never disagrees with what was approved. A finished plan counts once for each approval.
- **A plan is always looked at together with the contract as it is now.** Whether it still stands on it is worked out each time and never saved. So one plan that changes the contract doesn't have to write to the others.
- **Times only go up.** After a restart they go on from the newest in the store, also when the clock was set back.
- **One core for each store.** A second start on the same address says that one is running. On another one nothing stops it, and then a `wait` in one core doesn't hear what the other saves.
- **The page is served from a folder.** If it isn't built, the server says how to build it.
- **Only the page listens to NATS.** The CLI waits with `todo`, so nothing stops without NATS.
- **The core says what it does through `tracing`** and doesn't know where that goes. The app writes them into a file. A step at the store that takes over a second is told there while it hangs and when it ended, with all that hangs beside it and how long programs waited for the disk. A thread of its own writes that, and not the ask. Sending the lines on with OpenTelemetry comes later, as a setting that is off.
- **The backup is the store's:** `dolt backup`. The settings and the keys aren't in it.
- **Dolt keeps the versions.** A record is one row, and each save is one Dolt commit that names the connection and the `id` of the ask. An old version comes from Dolt's history. The core knows only the number of a version, so a simpler store can keep them its own way.
- **No branches and no tags.** A plan and the project are saved in one commit, and the approved plan stands in its record.
- **The connections and the done asks have tables of their own,** which are in no commit, because a push sends every table that a commit has. Only the plans and the project may ever be pushed to somebody else. A save writes all of them at once.
- **The SQL of the store** is in `app/src/store/sql/`, one statement in each file, and built into the program. Every start makes what isn't there yet. A database from before the commits is filled over once: its old tables stay as they are, and Dolt refuses an older Blueprint that writes into them.

## What a store has to pass
`checks/` has this list as one function, and the smallest real store, in one file, that passes it. So the core is checked without Dolt. `scripts/up.sh` runs the same on a Dolt of its own.

- All records of a save are there, or none.
- Of two saves on the same version only one gets in.
- The same `id` gives the first answer, also after a restart.
- What was confirmed is there after a kill, many times.
- Texts, depth and numbers come back exactly.
- Every version stays.
- `list` gives one project only, and `numbers` the same records with their numbers. `lines` gives the summaries that were saved with the plans, from one moment and never a whole plan: all that aren't done, or a page of those that are.
- A record that can't be read doesn't hide the others.

## What a change touches
| Change | Places |
| --- | --- |
| A new ask | `contract/`, one folder in `features/`, one line that turns it on, and a button or a command. If an agent has to hear of it, also `entities/plan` |
| An error says something else | `contract/errors.json` |
| A new error | The same, and the place that refuses with it |
| A new field in the plan | `contract/`, and its place on the page. The form in the guide follows by itself. If it needs a rule, `guide.md` |
| A field gets another name | `contract/`, and every place that has the old name. What is saved moves to the new one in one step, with what the owner said. This is the hardest change |
| Another store | One folder in `app/`, and one line in `main` |
| Without NATS | One line in `main` |
| Login, and several people | The server gives each person a key. A second owner also needs `contract/`, `access` and the gateway |
| MCP | One package in `app/`, and a grant |
| Another program that uses the core | Nothing here. It opens the core with its own store and events |
| Taking a feature out | One folder and one line, for `things` and `search`. Nothing works without the others |

Two cores on one store, for example on two computers, would be hard. A team shares one core instead.
