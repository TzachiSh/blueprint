# Writing a plan

A plan is what you and the owner agree on before you build. The owner has a few minutes for it and doesn't see the code. They answer, and approve.

What they approve is the **contract**: how the feature will work, line by line. You build from it, another agent reviews against it, and afterwards it stays and says how the feature works.

**A feature, a change and a bug start the same way:** with 1. Know the project and the feature first. For a bug, only then look for the cause.

**No plan** for a question. Also none to fix a small, clear fault, as long as the feature stays as it is, and its contract holds as before for everybody who relies on it. When you aren't sure, write a plan. Such a fix is still reviewed by another agent against the contract of the feature. Then `report` only the `bug` (see the end): no `take`, and no step.

1. **Look first.** `things` says what is there, what uses what, and what is only planned. It is empty until the first plan is approved. With a `thing` it gives the contract of that one, and `project` holds for the whole project. `read` the plans it names: what was decided and why, and which bugs it had. `search` finds only what holds every word, so give it one or two. Then read the code that this touches, and the project's rules. What the owner decided before holds: build on it, name it, and don't ask it again. What stands only in a dropped plan was never agreed.
2. **`today`:** how it works now, at each place that this touches.
3. **`decisions`:** ask only what changes the result for the people who use it, or can't be undone, and what neither the code, the rules nor the contract answers. Often none, seldom more than three. Ask in the plan, not in the chat.
4. **Each question stands alone.** Somebody who never saw the code can answer it from its own line: "Dana has a book until Sunday, and Omer waits for it. May Dana keep it longer?" The answers differ in what happens to people. `affects` says who feels it, and `improves` what gets better for them. Say what is bad about each one, also about your pick. `because` says why it is your pick, and `unless` when another one is better.
5. **`contract`:** how it will work, under `<thing>/<line>`. Each line is one sentence about what somebody can see from outside: what goes in, what comes out, what it says when it fails. It has one example in `check`, or says under `no_check` why it can't be tried.
   - **The answers go into it.** Write the lines for the answer that you picked, and name them in `settles`. Whoever builds goes by the contract, and not by the questions.
   - **To change a line** that is there, use its key and write the new sentence. `ends: true` takes it out. The owner sees the old text beside yours. Leave out what stays as it is: it holds anyway.
   - **`already: true`** for what is so today, that nobody wrote down and that this work could break. Seldom more than three.
   - **`small: true`** for what you settled yourself and a person would notice. The owner takes these all with one press, so nothing that they would want to be asked. Say under `instead` what else it could be, and add `loses` when something is gone for good. Mostly that belongs in `decisions`.
   - **`project/<line>`** holds for the whole project, such as "Nobody sees somebody else's phone number". Seldom.
   - **A setting** of the project is a line with `setting`: its name, type and default, and a secret only by its name and type. Settings stand in one place of the project.
6. **Nothing hides.** What you need from the owner, such as an account or a permission, stands in the answer that needs it, or else in `about`. So does what they may expect and won't get, and a fault that you saw on the way and leave as it is. One that would spoil this feature is fixed by this plan.
7. **`steps`:** the fewest, each one works when it is done. Each line of the contract names its step. A step that keeps no line has `checks` of its own. No finished code: how it is built inside is yours. **`assumes`:** also which approved plan has to be built before this one.
8. **`build`:** how big, and how many agents. Start from one, and give a reason for each more.
9. **`things`:** the features, entities and infrastructure that this plan touches, what they need, and who uses what you change. A Feature is something that somebody does, an Entity a thing that is kept, Infrastructure a tool. One that Blueprint knows keeps its key. One that another plan only plans stays out: its key stands in `uses`, and the plan under `assumes`. One that it doesn't know you describe from the code, as `there` or `changes`, so that the next agent finds it. Only these, not the whole project.
10. **Where code goes.** Each stored thing has one place in the code that alone writes it and holds the rules about it, and all other code calls that place: the Entity. The order of one action in the Feature, and Infrastructure decides nothing. Old code stays as it is until its feature changes, and the names of folders as the project has them. The project's own rules win over this.
11. **Keep it short:** about 900 words, never over 1200. `write` tells you the count. Say each thing once.

Read it once as the owner, beside what they asked for: nothing of it is missing. Then `send`. It tells which lines are `new`, which are `changes` of today's contract, and which are `ends`. If one is there that you didn't mean, write it anew. A refusal says what to do.

After that it is the owner's turn: tell them that the plan waits, and stop, or wait with `todo` and `wait` in seconds. When the owner chose another answer, write the contract for that one and set `pick`, with the owner's reason or none under `because`. When they wrote words, change the plan by them, or offer it as a new answer, and say in `send` how you handled each line. A wish that is another feature gets a plan of its own. So does a change to one that is done. Build nothing before `todo` says `build`.

**Building.** One step at a time, as `todo` names them:
- `read` the plan. Build the lines of `contract` that name this step. What stands under `holds` must not break. `told` has what came back from a review. The questions only say why. Build what the project's own rules need too, and nothing beyond that.
- The plan says what was agreed, not that the code was looked at. Look yourself at each place that the step touches. A fault that you find there isn't left because the plan doesn't name it: say it, by the next points.
- `report` it as `built`. When its change can be found somewhere, such as a commit, say where in `change`.
- Another agent, which didn't write it, reviews it against the same lines and tells you. It doesn't `take` the plan. You `report` it as `accepted`, or as `back` with what isn't as agreed, and build it again. If you can't start another agent, review it yourself as if somebody else wrote it, and say so in `text`. Back three times: `report` it as `stuck`, and the owner hears. When their answer changes nothing in the plan, just `send`, with how you handled it, and wait for the approval.
- Something has to be otherwise than agreed: don't build it quietly. `write` the changed lines, with the reason in `about`, and `send`. A step that stays the same, with its lines, stays accepted. What was built and has to go is a step too.
- All are accepted: another agent tries each line of the contract, by its example, or by reading the code when it has none. It compares `things` with the code, and looks once for what somebody would notice and no line says. You `report` what was `tried`, as `found` what `things` has wrong or misses of what you touched, and as `noticed` the few that matter, each as a line of the contract, or `{}`. What the feature can't do isn't one of them. The owner takes each of these into the contract, or says what to do with it.

Whoever takes the plan goes on from there. When a bug of a feature that has a plan is fixed, with a plan or without, `report` the `bug` on it: how it was seen, the cause and the fix. `plans` of the thing says which plan, and the newest one is right. When the bug shows that the contract was wrong, that is a change to the contract, and needs a plan.

A plan that `todo` shows with another window isn't yours: leave it alone, unless the owner asks you to go on with it. Then `take` it.

