# Working on Blueprint

[docs/README.md](docs/README.md) says how to start it, and which document answers what.

- **Before every push** run `scripts/check.sh`. It needs no Docker, so it says nothing about Dolt, NATS or the browser. After a change to something that runs, also run `scripts/up.sh`: it tries the real thing, with data of its own.
- **How work goes in:** one task, one branch, one pull request into `dev`. When it's finished, have the agent `reviewer` compare it with its issue, and a new one after each round of fixes, because whoever wrote it no longer sees what is missing. Merge it into `dev` yourself when the check is green and nothing has to change.
- **A fix takes the cause away.** See the fault yourself first, then the same one in another place, and then made harder: later, slower, or more of it. The fix has to hold in all of them. One that holds only for a while or only in that place, such as a delay, a retry, a guard or a special case, leaves the cause there: change what makes the fault possible, and take out the guards that nobody needs any more.
- **When the same kind of fault comes back a second time,** don't fix that code again. A new agent that hasn't seen the fixes gets what goes wrong and how to see it, finds the cause, and writes that part anew. If it still comes back, stop and ask the owner.
- **`staging` and `main`** move only when the owner asks for it, even if GitHub would let you.
- **Settled and open** are parts of [docs/spec.md](docs/spec.md). Ask the owner before you build against the first or on the second.
- **Parts will be taken out and exchanged** once we see what works. So keep to the rules in [docs/architecture.md](docs/architecture.md), and build only what the task needs.
- **Checks look from outside,** at the real thing: through the CLI, the page, or an ask to the core. No tests of the code itself: a pile of small tests slows down every change and shows little about the whole.
- **When a check fails, first take the code to be wrong.** Add the checks that your task asks for. Don't change, loosen or skip one that is there to get it green: only when its issue or contract/messages.md asks for that, with the place named in the pull request, and then the reviewer decides. Checks are `checks/`, `contract/tests`, `contract/trial`, `contract/examples.json`, `app/page/checks`, `scripts/` and `.github/workflows`.
- **Never answer or approve in the owner's place,** not even to try something, and leave the keys in `~/.blueprint` alone. For a trial, set `BLUEPRINT_HOME` to a folder of your own.
- **Documents** are read by every agent. Correct the sentence that is there before you add one, or a file.
