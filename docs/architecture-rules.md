# Architecture rules

Not built yet, and nothing of it belongs to the first loop.

**Decided by the owner:** a short list of rules that hold today, one line each. Not one page of text, and not a log of decisions.
**Taken as settled:** a plan asks about something undecided once, and the answer is a rule of the project; code that breaks a new rule stays until its feature is changed; removing a rule changes no code.
**When:** after the first loop works. [decisions.md](decisions.md) has it under "Later". The first loop has `always`, the list of what must always hold, and that is enough for it. In the contract `always` stands inside each plan: there is no record of a project yet, in the contract or in the store. That record is the real new work here.

It isn't in [the contract](../contract/messages.md) yet.

## What Blueprint does and doesn't do
Blueprint starts no agent, reads no code and runs no check. So:
- **It holds the rules, and says which ones a plan follows.** Nothing more.
- **No judge of its own.** A rule with a test that a plan follows becomes one of its `promises`. The contract already asks for a clean agent that compares the code with the promises at the end. It compares only those, not the checks of a step, and Blueprint can't prove that it was a clean one.
- **No scripts.** What a machine can check belongs to who runs checks, such as the project's own linter.

## The rule
| Field | What |
| --- | --- |
| `on` | The subject, one or two words: Events, Failures, Cache, Between services, or the project's own |
| `rule` | One sentence |
| `why`, `eg` | The reason, and one example |
| `test` | In words, what is tried from outside or read in the change. Empty: nobody checks, and the screen says so |
| `except` | Each place that may break it, with the reason and the plan that brought it |

Who follows it, and how many, is worked out from the plans and never written.

**What belongs here:** a choice between two sensible ways in which the parts work together, that touches more than one feature. What people outside notice is in `always`. How code in a file is written is code style. What holds in every project isn't here.

## What happens
1. **A plan is written.** The agent reads all the rules of the project with it; they are few. It names those that the plan follows, and writes a promise for each that has a test. A promise is "true from outside" today, so one that is read in the code has to be allowed as a second kind.
2. **Something undecided.** An ordinary decision, marked as one for the whole project. When the plan is approved, the answer becomes a rule. Not before: a plan that is dropped before that leaves no rule. A rule once made stays until the owner removes it, whatever happens to its plan.
3. **A plan departs from a rule.** Also a decision, never something the agent does alone. Once approved it stands in `except` of the rule, with its place and reason. A new approval of the same plan replaces the exceptions that it brought. No agent may give it as a reason for another place.
4. **The owner adds a rule** in their own words. An agent makes the line, the why, an example and how it is checked, and looks for code and approved plans that break it. The owner sees that and approves. The agent can miss some, and the screen says so.
5. **An approved plan breaks the new rule.** **Decided by the owner:** only the step that breaks it waits, with what depends on it, until the owner chooses. An exception: it goes on, and stands in `except`. A change: the plan is opened and approved again, as for every change. The contract has the waiting. New: a line on a step that comes from a look at the rules and not from a report, and an answer that writes `except`.
6. **Removing.** No code changes. From then on each plan decides and says so in `small`: a removed subject isn't asked again. A plan that is approved keeps what it says. The rule stands under "Removed", with "Bring it back", which goes the way of adding, with its old exceptions to keep or drop.
7. **Changing** is adding the new words with the same key: the same look at what breaks it. A plan holds the version of the rule that it was written for, and old exceptions are shown, to keep or drop. The earlier words are in the versions of the store.
8. **Rules change while a plan is being written or is with the owner:** the plan goes back to the agent for a look before it can be approved. Otherwise a plan that breaks the new rule goes through, or two plans settle the same thing in opposite ways. `view` covers only the plan's own record, so this is new.

## What it adds to the contract
- A record of the project, with `rules` by key, in the same store and with versions.
- An **answer** of a decision, not the decision, has two optional fields: `rule`, the rule that it makes, and `departs`, the rule it breaks with the place and the reason. Only the chosen answer counts.
- A plan has `follows`: the key and version of each rule.
- The owner can add in words, approve and remove a rule. `todo` for the agent gets two more items: make a rule of these words and look for what breaks it, and look at this plan again because the rules changed.
The names are picks.

## Open, not for now
On the page there is no Change yet, only Add and Remove. Small, later.
