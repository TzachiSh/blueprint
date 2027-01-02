# Working on Blueprint

[docs/README.md](docs/README.md) says how to start it, and which document answers what.

- **Before every push** run `scripts/check.sh`. It needs no Docker, so it says nothing about Dolt, NATS or the browser. After a change to something that runs, also run `scripts/up.sh`: it tries the real thing, with data of its own.
- **How work goes in:** one task, one branch, one pull request into `dev`. When it's finished, have the agent `reviewer` compare it with its issue, and a new one after each round of fixes, because whoever wrote it no longer sees what is missing. Merge it into `dev` yourself when the check is green and nothing has to change.
- **Work in one of the five worktrees,** `wt-1` to `wt-5` in `../blueprint-wt`. Take a free one, fetch, and switch it to a new branch from `origin/dev`. Its `target` stays, so only what changed is built again. When none is free, wait, or read and write code without building.
- **A worktree is free** only when its work is merged or pushed, `git status` is clean, and nobody works in it. Never reset, clean or force anything to make one free. When unsaved work is in the way, tell the owner.
- **Each worktree has its own `target`.** Never share one through `CARGO_TARGET_DIR` or `build-dir`: Cargo can take what another branch built of our own crates, and checks pass on the wrong code.
- **A fix takes the cause away.** See the fault yourself first, then the same one in another place, and then made harder: later, slower, or more of it. The fix has to hold in all of them. One that holds only for a while or only in that place, such as a delay, a retry, a guard or a special case, leaves the cause there: change what makes the fault possible, and take out the guards that nobody needs any more.
- **When the same kind of fault comes back a second time,** don't fix that code again. A new agent that hasn't seen the fixes gets what goes wrong and how to see it, finds the cause, and writes that part anew. If it still comes back, stop and ask the owner.
- **`staging` and `main`** move only when the owner asks for it, even if GitHub would let you.
- **Settled and open** are parts of [docs/spec.md](docs/spec.md). Ask the owner before you build against the first or on the second.
- **Parts will be taken out and exchanged** once we see what works. So keep to the rules in [docs/architecture.md](docs/architecture.md), and build only what the task needs.
- **Checks look from outside,** at the real thing: through the CLI, the page, or an ask to the core. No tests of the code itself: a pile of small tests slows down every change and shows little about the whole.
- **When a check fails, first take the code to be wrong.** Add the checks that your task asks for. Don't change, loosen or skip one that is there to get it green: only when its issue or contract/messages.md asks for that, with the place named in the pull request, and then the reviewer decides. Checks are `checks/`, `contract/tests`, `contract/trial`, `contract/examples.json`, `app/page/checks`, `scripts/` and `.github/workflows`.
- **Never answer or approve in the owner's place,** not even to try something, and leave the keys in `~/.blueprint` alone. For a trial, set `BLUEPRINT_HOME` to a folder of your own.
- **Documents** are read by every agent. Correct the sentence that is there before you add one, or a file.

## Keep one way to do each thing

No backward compatibility. When a name, ask, field, format or behaviour changes, the PR removes the old one completely: its code, checks, docs and comments. No alias, shim, fallback or branch that reads an older format. The contract, the guide, the CLI and the page change together.

No rollbacks. A merged change is never reverted and no branch is force-pushed. Get it right before the merge: a small PR, a reviewer's verdict at the exact head, and green checks on a merge into the current dev. If dev goes red, merges stop until the next PR fixes it. Once a commit is pushed, fix it with a new commit, never an amend or rebase.

The builder looks for old code that the change breaks. The reviewer checks each PR against this list and names each failed point by its number:

1. One purpose. The title names one change, and every file in the diff is needed for it. A rename or refactor is its own PR.
2. The old way is gone. git grep for the old name, field or format finds nothing.
3. No new fallback. When the first way to get a value fails, the code says so. No second path quietly takes over, unless the issue allows that exact path.
4. One flow, one place. A rule lives in one function, and the PR calls it.
5. No dead code. Everything that the PR leaves behind is used, and no code is commented out.
6. Small. The reviewer can read the whole diff in one sitting.

What I saved is not old code. When the format of the database changes, the plans, answers and approvals in it move to the new one in one step that either finishes or changes nothing. The code that moves them goes in the next PR, after my live Blueprint has moved.
