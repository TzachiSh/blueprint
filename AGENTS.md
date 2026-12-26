# Working in this repo

Read [README.md](README.md) first. It says what to read for what.

- **The contract is the source.** Change `contract/` first, then what follows from it. Nothing in it is final before two real plans went through it.
- **The brain names no technology.** Dolt, NATS, the CLI and the page are outside it, and reach it only through the contract.
- **Build only what the current step needs** (docs/plan.md, section 9). For the rest there is only the place where it goes in.
- **What must always hold** is a list of ten in docs/plan.md, section 7. A change that touches one of them has a check for it.
- **Checks are from outside,** through the CLI and the page, with a real Dolt and a real browser. No stand-ins. Code tests only for approvals and for what may not get lost.
- **Something is wrong:** reproduce it, find the cause, then fix. After a round of fixes a clean agent looks again.
- **What the owner decided** is changed only by the owner. What is marked open or recommended is asked before it is built on.
- Everything here is in English, short, and said once.
