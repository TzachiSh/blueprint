# What holds, and what comes later

What the owner decided or agreed to before the first line of code. The contract and the plan rest on it.

## The plan
- From the outside in: what is seen from outside is closed first, and the inside can change later without breaking anybody.
- A plan is short, holds no finished code, and says how things work today.
- It starts from a sentence. Nothing is built before it is full and approved.
- Decisions come one at a time, on a screen apart from the plan: what happens today, why it matters, the question, and the answers with pros, cons, whom each affects and what it improves. Nothing is chosen in advance.
- Own words are a full answer beside the others. The agent makes an answer of them, and the owner chooses.
- What the agent decided alone and a person would notice is one list of small things, taken with one press.
- Only the owner approves. The CLI has no command for it.
- Each plan says how it is built: its size, how many agents and why. Blueprint shows it and doesn't enforce it.
- Each plan has promises, what is true from outside once it is built, and a clean agent that didn't build compares the code with them.
- What must always hold in the project is a plain list of sentences in the plan. In trials it was what visibly kept the code right.
- There is no urgent way around any of this.

## The system
- Every technology and every leg can be replaced. A second one is written when somebody needs it.
- Each action is defined once, in the contract, for the page, the CLI and the MCP. Payloads are JSON Schema, and types are generated and not kept in Git.
- Capabilities, not roles, for each connection and each project, strict by default. Whoever writes doesn't decide.
- Only this computer for now. Who approved is written by name from the first day, so that more people can come later.
- One id for each action, in and out at each crossing, from the first day. Never the text of a plan or of an answer.
- Few documents, short, in English. A shared value is written once.

## Checks and finding bugs
- From outside, on the real thing: a real Dolt, a real browser, and NATS once it is in. No stand-ins.
- No code that tests code, apart from a few critical ones: who may approve, and that nothing said is lost.
- A short check on each PR, only on what changed. Heavy ones after the merge. Load and use at the same time are tried.
- Reproduce first, then the cause, then the fix. A clean agent looks again after every round of fixes.

## Later, when its turn comes
More information on a decision, only on a press. An adviser that didn't write the plan. Approval part by part. Editing by hand and undo. A breaker for risky plans: a clean agent that tries to refute the plan before the owner reads it. The project level. Flow views. [Architecture rules](architecture-rules.md). A style guide.

## Open
Shared things in a plan (`uses`): one owner for each, look first, one place on the second use. The words are still being worked on. And everything in [plan.md](plan.md), section 10.
