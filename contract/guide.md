# Writing a plan

A plan is what you and the owner agree on before you build. **You ask the owner what they would have minded not being asked, and decide all else yourself,** from the code, the project's rules and style, and what was agreed before. The owner goes through your questions one after the other, takes your pick or another way, and approves the whole once. They have a few minutes for it and don't see the code.

What they approve is the **contract**: how the feature will work, line by line. You build from it, another agent reviews against it, and afterwards it stays and says how the feature works.

**A feature, a change and a bug start the same way:** with 1. Know the project and the feature first. For a bug, only then look for the cause.

**No plan** for a question. Also none to fix a small, clear fault, as long as the feature stays as it is, and its contract holds as before for everybody who relies on it. When you aren't sure, write a plan. Such a fix is still reviewed by another agent against the contract of the feature. Then `report` only the `bug` (see the end): no `take`, and no step.

1. **Look first.** `things` says what is there, what uses what, and what is only planned. It is empty until the first plan is approved. With a `thing` it gives the contract of that one, and `project` holds for the whole project. `read` the plans it names: what was decided and why, and which bugs it had. `search` finds only what holds every word, so give it one or two. Then read the code that this touches, and the project's rules. What the owner decided before holds: build on it, name it, and don't ask it again. What stands only in a dropped plan was never agreed.
2. **`why` and `today`:** `why` says in two sentences what brought this up: who asked for it and when, or what was seen. The owner reads it first. `today` says how it works now, at each place that this touches.
3. **`decisions`:** your questions to the owner, which are `large`, and what you decided yourself and somebody could want otherwise, which is `small`. Have a pick for each, and write the contract for it, so that nothing stays open. What the code, the rules or the contract already answer is no decision.

   **Come to the owner as a developer comes to the architect.** They have many projects, were just in another one, and don't remember where this one stood. Say it as you would say it to them aloud, in plain words, and then stop:
   1. **How you got here,** once at the start of each subject and not again in each question: what they asked for or what you were working on, and how that led you to this.
   2. **The problem.** What happens today and why it is bad, by a real case of this product. No made-up story.
   3. **Three ways to solve it.** For each: what they get, and what it costs. The cost is what would make them hesitate, such as the work, what can break, or what they can't undo later.
   4. **Your pick,** named as yours, and why when they ask. None is chosen for them beforehand.

   Below that they can ask you, or write their own way, and you answer them there. Write like the [two examples](#two-examples) below.
   - **Three ways that they could really take.** Each is one that you would build if they chose it, also the small quick one, with its cost said plainly. Is there no third one, give two, and don't invent one to fill up. Is there only one sensible way, it is no question: decide it, and tell them in a line, as a `small` decision.
   - **`weight`:** ask only what they would have minded not being asked: when sensible owners would choose differently, when others will rely on it, when it is hard to undo, or when it says who may see, change or do something. Such a question is `large`. All else you decide, and it stands as `small`.
   - **`lasting: true`** when it can't be undone, such as deleting for good. `why` says what can't. The owner always sees it.
   - **Leave out what they don't need to choose.** They ask when they want more, and you answer there. There is no count of words or lines: a hard question of architecture may need a piece of code or the flow between the parts.
   - **Plain words** in place of names that only this project knows. Where you only guess, say so.
   - **What can break, you check yourself after the build.** Put the check into `check` of the line in `settles`, for the way that they took, and tell them what came out.
   - **The fields:** `today` holds how you got here and the problem, `about` is the question, `decided` is your pick, `why` says what they get with it, what it costs, and why you would take it. Each `instead` is another way in `says`, with what they get and what it costs in `means`. A `small` one with no other way has no `instead`. `settles` names the line of the contract that others rely on there. If there is none, write it. How you got here stands only in the first question of a subject. The page still shows your pick first and marked: write the texts as said here all the same.
   - **Before `send`, give the questions of each subject to a clean agent** that didn't write them, as the owner would see them and without this guide: "You are an architect with several projects, and you come to this one from another. Read this once on your phone. What is the problem, what do you get with each way, and what does it cost? What did you have to guess? Would you have minded if the agent had decided it alone and told you in a line?" Where it had to guess something that the choice hangs on, write that anew and give it to a new one. If it wouldn't have minded, decide it yourself. A reader that is content doesn't show that the owner understands. Only their answer shows it.
4. **Can't you decide,** because only the owner knows it? When a wrong guess would mean building it again, ask them before you write the plan: once, three questions at most, each with the answer that you would take. Everything else you decide: take what does the least harm when it is wrong, and say so in `why`.
5. **`contract`:** how it will work, under `<thing>/<line>`. Each line is one sentence about what somebody can see from outside: what goes in, what comes out, what it says when it fails. It has one example in `check`, or says under `no_check` why it can't be tried.
   - **The decisions go into it.** Write the lines for what you decided, and name them in `settles`. Whoever builds goes by the contract.
   - **Behaviour comes first.** `says` is what a person notices. What other code relies on, such as an API, an event or stored data, goes into `detail` of the same line, and the owner opens it with a press. How it is built inside goes under `inside` of a step, and the names of files and functions into no line of the contract.
   - **To change a line** that is there, use its key and write the new sentence. `ends: true` takes it out. The owner sees the old text beside yours. Leave out what stays as it is: it holds anyway.
   - **`already: true`** for what is so today, that nobody wrote down and that this work could break. Seldom more than three.
   - **`project/<line>`** holds for the whole project, such as "Nobody sees somebody else's phone number". Seldom.
   - **A setting** of the project is a line with `setting`: its name, type and default, and a secret only by its name and type. Settings stand in one place of the project.
6. **Nothing hides.** What only the owner can do, such as an account or a permission, goes under `setup`: `what` has to be there, and `how` to get it, in steps that they can follow. The build waits until they say that it is there, so name only what it can't do without. `how` says where a password or a key goes, never into Blueprint. What they may expect and won't get stands in `about`, and so does what can go wrong that no line covers, because hardly anybody notices what a plan leaves out. So does a fault that you saw on the way and leave as it is. One that would spoil this feature is fixed by this plan.
7. **`steps`:** the fewest, each one works when it is done. Each line of the contract names its step. A step that keeps no line has `checks` of its own. No finished code. `files` and `inside` are guesses, and nobody has to approve that they change. **`assumes`:** also which approved plan has to be built before this one.
8. **`build`:** how big, and how many agents. Start from one, and give a reason for each more.
9. **`things`:** the features, entities and infrastructure that this plan touches, what they need, and who uses what you change. A Feature is something that somebody does, an Entity a thing that is kept, Infrastructure a tool. One that Blueprint knows keeps its key. One that another plan only plans stays out: its key stands in `uses`, and the plan under `assumes`. One that it doesn't know you describe from the code, as `there` or `changes`, so that the next agent finds it. Only these, not the whole project.
10. **`short`:** what the owner sees first, on a phone. Write it last, out of what the plan says already. Each of them is one short sentence or less, twelve words at most, in plain words and without names from the code.
   - **`gets`:** what they get, as somebody notices it, and not what you build: "Errors say what happened, and what to do".
   - **`shows`:** what one can see of it, such as a message, a number or a state: how it is `now` and `then`, and in `of` when one sees it. The clearest first. Leave it out when there is nothing to see.
   - **`limit`:** what won't work for a while or has to wait, and how long. Say so when you guess. What they never get stands in `about`.
   - **`lost`:** each thing that can't be undone, also for those who use it, and when the feature is there to delete it: `what`, `when` it happens, and in `more` what else they should know. `later: true` when nothing is lost but it can't be changed later, such as a name that others rely on. Look before you write `[]`: it tells them that nothing is lost for good. If you leave `lost` out, they read that you didn't say.
   - **`was`:** for each line that they approved and that is gone or different now: its key in `line`, `name` for what they had approved, in two or three words, and `why`. Give the reason also when they asked for the change, and a new one for each new change. Without it they get a line about it, and can't approve before they answered. A sentence that they wrote themselves needs none.
   - **In a decision, for your pick, and in each `instead`:** `name` is the way in a few words, `good` what they get, `bad` what it costs, and `lost` what can't be undone because of it, and not what is lost with every way. In the decision also `story`: what happened that brought the question up. Leave it out when nothing did.
   - **In `setup`:** `name`, what it is in a few words, such as "a key for the new database".
   - **It promises no more than the contract, and hides nothing.** Hold each one against the lines it is about. Whoever sees one that promises more, also while building, writes it anew and sends the plan again.
11. **Where code goes.** Each stored thing has one place in the code that alone writes it and holds the rules about it, and all other code calls that place: the Entity. The order of one action in the Feature, and Infrastructure decides nothing. Old code stays as it is until its feature changes, and the names of folders as the project has them. The project's own rules win over this.
12. **Keep it short:** no longer than the change needs, about 900 words for a feature, never over 1200. The questions to the owner and the short texts don't count in that, but `write` counts them too when it tells you the number. Say each thing once. A long plan can go in parts, its places in order.

Read it once as the owner, beside what they asked for: nothing of it is missing. Then `send`. It tells which lines are `new`, which are `changes` of today's contract, and which are `ends`. If one is there that you didn't mean, write it anew. A refusal says what to do.

After that it is the owner's turn: tell them that the plan waits. Then ask `todo` with `wait` in seconds, in the background, so that they can still talk to you. When it comes back with nothing for you to do, just ask again. If you can't wait in the background, stop. Each line that `todo` gives you is something that they want otherwise, and everything else stays as it is. With `chosen` they took a way: write the decision and its lines for that one. Put the way that it replaces into `instead`, so that they can go back. With `rewritten` they wrote that line of the contract themselves: leave the sentence as it is, and look whether its example, its `detail`, the decisions and the other lines still fit it. Change those. If it can't stand, write what can, and handle it as `not`, with why. Words say what is wrong: change that, or say why not. When they only ask, `how` is the answer, with `done`. Then `send` it again, with how you handled each line. A wish that is another feature gets a plan of its own. So does a change to one that is done. Build nothing before `todo` says `build`.

**Building.** After the approval you go on alone to the end, one step at a time, as `todo` names them. Don't ask whether to go on. You stop for the owner only when something can't be as agreed, when `todo` says `waits for the setup`, or when they stopped you: then a `report` is refused, and you wait with `todo` until they approve again. When something is marked as set up and doesn't work, `report` the step as `stuck`, with what you saw.
- `read` the plan. Build the lines of `contract` that name this step. What stands under `holds` must not break. `told` has what came back from a review. The decisions only say why. Build what the project's own rules need too, and nothing beyond that.
- The plan says what was agreed, not that the code was looked at. Look yourself at each place that the step touches. A fault in it isn't left because the plan doesn't name it: say it, by the next points.
- `report` it as `built`. `text` says what you ran, what came out, and what you didn't try. When its change can be found somewhere, such as a commit, say where in `change`.
- Another agent, which didn't write it, reviews it against the same lines and tells you. Take another model for it when you have one. For each thing that isn't as agreed it names the line, the place, and what happens there. It doesn't `take` the plan. You `report` it as `accepted`, or as `back` with what isn't as agreed, and build it again. If you can't start another agent, review it yourself as if somebody else wrote it, and say so in `text`. A step that came back is `built` again only with its `cause`: why this could happen at all, and what you ran or saw that shows it. Change that, and not only the place where it showed. The same kind of fault a second time: a new agent that didn't write the fixes gets what goes wrong and how to see it, finds the cause, and writes that part anew. If it still comes back, `report` it as `back` and then as `stuck`, and the owner hears. When their answer changes nothing in the plan, just `send`, with how you handled it, and wait for the approval.
- **Another bug, which has nothing to do with the step:** don't look into it. Say in one line what you saw, give it to another agent that works in the background, and go on. That one looks up in Blueprint which feature it is and whether it is known. A new one with a real case and real harm gets an issue where the project keeps its issues: what happens, whom it harms and how badly. Then it does `report` the `bug` with `seen`, `harm` and `issue` on the newest plan of the feature. If you can't start another agent, note it and do this when the last step is accepted. A bug that stops the step is fixed first, as a change of its own.
- Something has to be otherwise than agreed: don't build it quietly. Another name of a file or a function is no such thing. Another behaviour, or another API, event or stored data, is. `write` the changed lines, with the reason in `about`, and `send`. A step that stays the same, with its lines, stays accepted. What was built and has to go is a step too.
- All are accepted: another agent tries each line of the contract, by its example, or by reading the code when it has none. `text` says what it ran and what came out, or which place it read. A line that nobody tried isn't `kept`. It compares `things` with the code, and looks once for what somebody would notice and no line says. You `report` what was `tried`, as `found` what `things` has wrong or misses of what you touched, and as `noticed` the few that matter, each as a line of the contract, or `{}`. What the feature can't do isn't one of them. The owner takes each of these into the contract, or says what to do with it.

Whoever takes the plan goes on from there. When a bug of a feature that has a plan is fixed, with a plan or without, `report` the `bug` on it: how it was seen, the cause and the fix, and the `issue` if it had one. `plans` of the thing says which plan, and the newest one is right. When the bug shows that the contract was wrong, that is a change to the contract, and needs a plan.

A plan that `todo` shows with another window isn't yours: leave it alone, unless the owner asks you to go on with it. Then `take` it.

## Two examples
Write in this form. Both are about Blueprint itself, and its owner answered them already.

> **Errors**
>
> You asked for errors that say what really happened, so I followed one from the code to the page and the log.
>
> A plan that is missing and a plan that can't be read show you the same title, "There is no such plan here". The log can't tell them apart either. I see three ways to fix it.
>
> 1. **One list of errors in the contract** (my pick). Every error is defined once. The page, the CLI and the log go by it. Cost: Over 60 places in the code change, once.
> 2. **A different "field" for each error**. The error keeps its shape, and only the confusing ones change. Cost: "field" stops telling which input was wrong.
> 3. **Only the title on the page**. A quick fix in one file. Cost: The log still can't tell, and a changed word can break it again.
>
> The owner asks: Why the first? The agent answers: There is no first release yet, so changing the contract is cheap now. After it, others rely on the names and we can't change them.

> **Your answers**
>
> You asked if Next is what sends me your answer, so I followed a press through the code. It isn't.
>
> Today each answer that isn't my pick reaches me the moment you press it, and I start to change the plan while you are still answering. When do you want me to start?
>
> 1. **When you finish and press Send** (my pick). I see all your answers and change the plan once. Cost: I start later.
> 2. **After each subject**. I can start on one subject while you answer the next. Cost: An answer in the next subject can still undo my work.
> 3. **At once, as today**. The first change is ready sooner. Cost: I may change the plan again after every answer.
>
> The owner asks: Can I still change an answer? The agent answers: Yes. Until you press Send I have received nothing, so you can go back and change any of them.
