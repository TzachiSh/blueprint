# Blueprint

Blueprint is a shared place where you and your coding agents plan, build and keep track of a project.

<p>
  <img src="images/decision.png" width="640" alt="A question in Blueprint: when a user is deleted, do their orders stay, stop the delete, or go too? Each answer shows what happens, its pros and cons, and what it affects.">
</p>

> [!NOTE]
> Blueprint is in early development. There is no release yet, but you can [start it from this repository](docs/README.md#start-it). The pictures show the design, and not all of it is built. Claude Code is the first agent it works with.

## Features

- **It knows the project.** You and your agents see what exists, what depends on what, and what is only planned.
- **You decide before anything is built.** The agent writes a short plan and asks you about the things it can't know. It starts building when you approve.
- **The result is checked against the plan.** A second agent reviews every step and sends it back if it isn't what you approved.
- **It remembers why.** Every feature keeps the decisions behind it and the bugs that were fixed.
- **Anyone can continue.** Another agent or a teammate can pick up the work at the next open step.
- **It stays on your computer.** Blueprint works with the agent you already use, and the data is kept locally.

## Example

> **You:** Let an admin delete a user.
>
> **Agent:** Four features use *User*, and orders and sessions point at it. The plan has six steps, and I have one question: when a user is deleted, what happens to their orders?
>
> **You:** Keep the orders, without the person. The rest looks good, go ahead.
>
> **Agent:** All six steps are built and reviewed. The feature is done, and your decision about the orders is saved with it.

## How it works

You and your agents both work through Blueprint, so you don't have to sit and watch them.

<p>
  <img src="images/two-loops.svg" width="560" alt="You: ask for something, read a short plan, decide and approve, see what was done and why. Your agents: learn the project, write the plan, build a step, and another agent reviews it. Blueprint is in the middle.">
</p>

Planning, building and fixing a bug are separate loops. Each one starts from what Blueprint knows about the project, and updates it when it's done.

<p>
  <img src="images/loops.svg" width="560" alt="Planning: learn what is there, write the plan, you decide. Building: next open step, build, review. A bug: find the cause, fix, review. Each starts in the blueprint and goes back into it.">
</p>

A small, clear fix doesn't need a plan, but anything that changes what a feature does goes through planning first.

## Documentation

- [How to start Blueprint, and how it is built](docs/README.md)
- [What an agent can send to Blueprint](contract/messages.md)
- [Guide for agents that work on this repository](AGENTS.md)

## Licence

There is none yet, so nobody else may use the code.
