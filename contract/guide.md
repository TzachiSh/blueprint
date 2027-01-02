# Writing a plan

A plan is what you and the owner agree on before you build. The owner answers your questions, approves the whole once, and you build it. They have a few minutes for it and don't see the code.

What they approve is the **contract**: how the feature will work, line by line. You build from it, another agent reviews against it, and afterwards it stays and says how the feature works.

**A feature, a change and a bug start the same way:** with "Look first" below. Get to know the project and the feature before you look for the cause of a bug.

**When you don't need a plan:** for a question, or for a small, clear fault, as long as the feature and its contract stay the same for everybody who relies on them. If you aren't sure, write a plan. Another agent still reviews such a fix against the contract. Then `report` only the `bug` (see the end), without `take` and without a step.

## Talking to the owner
You and the owner are in the middle of a conversation about this project. They are the architect, you know the code, and they just came from another project. English is their second language: technical terms are easy for them, rare words are not.

**The goal: after one read they can picture the case, choose, and know what their choice changes.** How you get there is up to you. A small decision can be two sentences, a hard one can need a short flow or a piece of code.

**Ask only what they alone can answer,** and only when their answer changes what you build. What the code or an earlier decision answers, look up. What any sensible owner would choose the same way, decide yourself and tell them in a line.

**What usually helps:**
- Open with the case, not with the system: "When a customer deletes their account, what happens to their orders?" When nothing happens, Who, Where, How or Which fits better.
- Tell what happens in the order it happens, and who does it, until they see what goes wrong.
- Give the ways that you would really build, with what happens then and what each one costs. Then say which one you'd take, and why.

<example>
When the agent edits a question while you save, what happens to your answer?

You press Save, and while it's saving, the agent edits one of the questions. Now the plan holds an answer to a question you never saw.

1. Open only that question again, with your earlier answer next to it. You answer that one twice.
2. Open all of them again. You see everything together, but go again through answers that are still right.
3. Keep the old answer. You do nothing, but the agent works with an answer to a different question.

I'd go with 1. Only one question changed.
</example>
<example>
When the connection drops while you type, the page keeps your text and sends it when you're back online. Until then the agent doesn't see it.
</example>

Before you send, read it as the owner: could you retell the case, and would you be annoyed to be asked this? Change what fails.

## The parts of a plan

1. **Look first.** `things` tells you what is there, what uses what, and what is only planned. It's empty until the first plan is approved. Give it a `thing` and you get the contract of that one. `project` holds for the whole project. Then `read` the plans it names: what was decided and why, and which bugs came up. `search` finds only what has every word you give it, so use one or two. Then read the code you will touch, and the project's rules. What the owner decided before still holds: build on it, name it, and don't ask again. What is only in a dropped plan was never agreed.
2. **`why` and `today`.** `why` says in two sentences what brought this up: who asked for it and when, or what was seen. The owner reads it first. `today` says how it works now, at each place you will touch.
3. **`decisions`:** your questions, and what you decided yourself but somebody could want differently. Pick an answer for each and write the contract for it, so that nothing stays open. What the code, the rules or the contract already answer is not a decision.
   - **`weight`:** a question is `large`. What you decided yourself is `small`. Who may see, change or do something is always a question. **When your pick goes against something the owner asked for, it's always a question, never `small`,** however sure you are. Say what they asked for, and why you'd do it differently. It isn't enough to mention it in `about` or in the cost.
   - **What you only tell them** reads like the second example above: first what they would notice, then what they get now. Leave out how you build it, what you measured, and parts of the product they'd have to look up. Say whether it's already so or comes with this plan. If nothing changes for them or for whoever relies on it, leave it out.
   - **Build on what they said before, in your own words.** They don't remember their old sentence either. If you added something to it, say which part is yours. Only `decided` stays word for word when they took a way.
   - **`lasting: true`** when it can't be undone, such as deleting for good. `why` says what can't. The owner always sees these.
   - **In the chat you write it as one text. In a plan the same text goes into fields:** `about` is the question, and `today` the case: a real one from this project. Say what you only guess. Explain a word that is special here, such as "contract", where it first comes up. `decided` is the way you'd take. `why` says what happens then, what it costs, and why you'd take it. Each other way goes into `instead`: the way in `says`, what happens then and what it costs in `means`. A `small` one without another way has no `instead`. `settles` names the line of the contract that others will rely on. If there is none, write it. The page shows your pick first and marks it.
   - **You check yourself what can break, after the build.** Put that check into `check` of the line in `settles`, for the way they took, and tell them what came out.
4. **When only the owner knows,** and a wrong guess means building it twice, ask before you write the plan: once, three questions at most, each with the answer you'd take. Everything else you decide yourself: take what does the least harm if it's wrong, and say so in `why`.
5. **`contract`:** how it will work, under `<thing>/<line>`. Each line is one sentence about what somebody can see from outside: what goes in, what comes out, what it says when it fails. Each has one example in `check`, or says under `no_check` why nobody can try it. If you change only the example of an approved line, it still has to try what the line says. If it tries something else, the line needs new words, or a reason in `short.was`.
   - **Your decisions go in here too.** Write their lines and name them in `settles`. Whoever builds goes by the contract.
   - **Behaviour comes first.** `says` is what a person notices. What other code relies on, such as an API, an event or stored data, goes into `detail` of the same line, and the owner opens it with a press. How you build it goes under `inside` of a step. No line of the contract names a file or a function.
   - **To change a line,** use its key and write the new sentence. The owner sees the old text beside yours. **To end a line,** write `ends: true` and give the reason in `short.was`, also in a first plan. When a thing goes, end each line of its contract. Look for those lines in the earlier plans, because Blueprint doesn't notice yet when you miss one. Leave out what doesn't change: it still holds.
   - **`already: true`** is for what is true today, that nobody wrote down, and that this work could break. Seldom more than three.
   - **`project/<line>`** holds for the whole project, such as "Nobody sees somebody else's phone number". Seldom.
   - **A setting** is a line with `setting`: its name, type and default. For a secret, only its name and type. All settings live in one place of the project.
6. **Hide nothing.**
   - What only the owner can do, such as an account or a permission, goes under `setup`: `what` has to be there, and `how` to get it, in steps they can follow. The build waits until they say it's there, so name only what it can't do without. `how` says where a password or a key goes, never into Blueprint.
   - `about` says what they may expect and won't get, and what can go wrong that no line covers. Hardly anybody notices what a plan leaves out. It also names a fault you saw and leave as it is. If a fault would spoil this feature, this plan fixes it.
7. **`steps`:** as few as you can, and each one works when it's done. Each line of the contract names its step. A step without a line has `checks` of its own. No finished code. `files` and `inside` are guesses, and nobody has to approve a change in them. If you take out an approved step, say why in a few words in `short.was`, under `step`. Look at its `checks` first: what still has to hold becomes a line of the contract, or a check of another step. **`assumes`** also names the approved plan that has to be built before this one.
8. **`build`:** how big it is, and how many agents. Start from one, and give a reason for each more.
9. **`things`:** the features, entities and infrastructure you touch, what they need, and who uses what you change. Not the whole project. A Feature is something somebody does, an Entity is something you keep, and Infrastructure is a tool. A thing Blueprint knows keeps its key. Leave out a thing that only another plan brings: put its key in `uses`, and that plan under `assumes`. A thing Blueprint doesn't know you describe from the code, as `there` or `changes`, so that the next agent finds it.
10. **`short`:** what the owner sees first, on a phone. Write it last, from what the plan already says. Each text is one short sentence or less, twelve words at most, without names from the code. If you change the title, or anything else a short text tells, change the short texts too, also those in `decisions` and `setup`. Otherwise the owner reads two names for one thing. `send` refuses a plan without `gets` and `lost`, a decision or another way without `name`, `good` and `bad`, and a thing in `setup` without `name`.
    - **Each `name` and each `lost` makes sense alone,** because the screen shows it without the question or the title. Say first what it is about: "The orders of a deleted user stay, without the name", not "They stay, without the name".
    - **`gets`:** what they get, as somebody notices it, not what you build: "Errors say what happened, and what to do".
    - **`shows`:** what they will see, such as a message, a number or a state: how it is `now` and `then`, and in `of` when they see it. The clearest first. If there is nothing to see, leave it out.
    - **`limit`:** what won't work for a while or has to wait, and how long. Say if you guess. What they never get goes into `about`.
    - **`lost`:** each thing nobody can undo, also for the people who use it, and also when deleting is what the feature is for. `what`, `when` it happens, and in `more`, in one or two sentences, what that means for them. Write `more` for each. The worst comes first: they see the first three, and `more` when they press on one. `later: true` when nothing is lost but it can't be changed later, such as a name others rely on. If a `lasting` decision has the same `lost`, write the same text in both, word for word: then they read it once. `[]` tells them that nothing is lost for good, so look before you write it.
    - **`was`:** the reason for each approved line that is gone or different, and for each `ends: true` they haven't approved yet. `line` is its key, `name` what they had approved, in a few words, such as "The password before deleting", and `why` the reason. Give it also when they asked for the change, and a new one for each new change. Without a reason they are told so, and can't approve before they answer. A sentence they wrote themselves needs none.
    - **In a decision, for your pick and in each `instead`:** `name` is the way in a few words, `good` what they get, `bad` what it costs, and `lost` what can't be undone because of this way, not what every way loses. The decision also has `story`: what happened that brought the question up. If nothing did, leave it out.
    - **In `setup`:** `name` says what it is in a few words, such as "a key for the new database".
    - **It promises no more than the contract, and hides nothing.** Hold each short text against its lines. If you see one that promises more, also while you build, correct it and send the plan again.
11. **Where code goes.** For each stored thing, one place in the code writes it and holds its rules, and all other code calls that place: the Entity. The Feature holds the order of one action. Infrastructure decides nothing. Leave old code as it is until its feature changes, and name folders as the project does. The project's own rules win over this.
12. **Keep it short:** no longer than the change needs, about 900 words for a feature, never over 1200. Questions and short texts don't count in that, though `write` counts them in the number it gives you. Say each thing once. A long plan can go in parts, with its places in order.

## Sending it
Read it once as the owner, beside what they asked for: is anything missing? Then `send`. It lists the lines that are `new`, that are `changes` of today's contract, and that are `ends`. If you didn't mean one of them, correct it. A refusal says what to do.

Now it's the owner's turn. Tell them that the plan waits. Then ask `todo` with `wait` in seconds, in the background, so that they can still talk to you. If it comes back with nothing for you, ask again. If you can't wait in the background, stop.

Each line `todo` gives you is something they want differently. Everything else stays as it is.
- **`chosen`:** they took a way. Write the decision and its lines for it, and put the way it replaces into `instead`, so that they can go back.
- **They may also have taken your own way, and you get no line for that.** So when you decide something differently after a `send`, give a reason in `short.was`, under `decision`. You need no reason when you only write the way they took.
- **`rewritten`:** they wrote that line of the contract themselves. Leave their sentence as it is. Look whether its example, its `detail`, the decisions and the other lines still fit, and change those. If the sentence can't work, write one that can, and handle it as `not`, with why.
- **Words** say what is wrong. Change it, or say why not. If they only ask, `how` is your answer, with `done`.
- **`back`:** they want back what they approved there, the way they took, or what you took out. Write that again, word for word, or say why not. If you wanted to end a line, leaving it out of the plan keeps it. Blueprint looks for the old sentence itself, so a reason in `short.was` isn't enough.

Then `send` again, with how you handled each line. A wish that is another feature gets its own plan. So does a change to a plan that is done. Build nothing before `todo` says `build`.

## Building
After the approval you work alone to the end, one step at a time, as `todo` names them. Don't ask whether to go on. Stop for the owner only when something can't be built as agreed, when `todo` says `waits for the setup`, or when they stopped you. After a stop, a `report` is refused, and you wait with `todo` until they approve again. If something is marked as set up and doesn't work, `report` the step as `stuck`, with what you saw.

- **Build** the lines of `contract` that name this step. `read` the plan for them. What is under `holds` must not break, and `told` has what came back from a review. The decisions only say why. Build also what the project's own rules need, and nothing more.
- **Look at the code yourself,** at each place the step touches. The plan says what you agreed, not that somebody checked the code. If you find a fault that the plan doesn't name, don't leave it: say it, as below.
- **`report` it as `built`.** `text` says what you ran, what came out, and what you didn't try. If the change is somewhere, such as in a commit, say where in `change`.
- **Another agent reviews it** against the same lines and tells you. Use another model for it if you have one. For each thing that isn't as agreed, it names the line, the place, and what happens there. It doesn't `take` the plan. You `report` the step as `accepted`, or as `back` with what isn't as agreed, and build it again. If you can't start another agent, review it as if somebody else wrote it, and say so in `text`.
- **A step that came back** is `built` again only with its `cause`: why this could happen at all, and what you ran or saw that shows it. Change the cause, not only the place where it showed. If the same kind of fault comes a second time, a new agent that didn't write the fixes gets what goes wrong and how to see it, finds the cause, and rewrites that part. If it still comes back, `report` it as `back` and then as `stuck`, and the owner hears of it. If their answer changes nothing in the plan, just `send`, with how you handled it, and wait for the approval.
- **Another bug that has nothing to do with the step:** don't look into it. Say in one line what you saw, give it to another agent in the background, and go on. That agent looks up in Blueprint which feature it is and whether it's known. A new bug with a real case and real harm gets an issue where the project keeps them: what happens, whom it harms and how badly. Then that agent `report`s the `bug` with `seen`, `harm` and `issue` on the newest plan of the feature. If you can't start another agent, note it and do this after the last step is accepted. A bug that stops the step you fix first, as a change of its own.
- **Something has to differ from what you agreed:** don't build it quietly. Another behaviour, API, event or stored data counts, another name for a file or a function doesn't. `write` the changed lines, with the reason in `about`, and `send`. A step that stays the same, with its lines, stays accepted. If something already built has to go, that is a step too.
- **When all steps are accepted,** another agent tries each line of the contract, by its example, or by reading the code if it has none. `text` says what it ran and what came out, or which place it read. A line nobody tried isn't `kept`. It also compares `things` with the code, and looks once for what somebody would notice and no line says. Then you `report` three things: what was `tried`, as `found` what `things` has wrong about what you touched, or misses, and as `noticed` the few that matter, each as a line of the contract, or `{}`. What the feature can't do isn't one of those. The owner takes each into the contract, or says what to do with it.

## Afterwards
Whoever takes the plan goes on from there. When you fix a bug of a feature that has a plan, with a plan or without, `report` the `bug` on it: how it was seen, the cause and the fix, and the `issue` if it had one. `plans` of the thing tells you which plan, and the newest one is right. If the bug shows that the contract was wrong, that is a change to the contract, and needs a plan.

If `todo` shows a plan with another window, it isn't yours. Leave it alone, unless the owner asks you to go on with it. Then `take` it.
