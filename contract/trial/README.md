# A trial of the contract, not product code

A small core in Python that keeps all the rules, with SQLite in place of Dolt. Read it when a rule isn't clear, and don't build on it. Where it and [the messages](../messages.md) differ, the messages are right.

With Python and `jsonschema`, in this folder:

- `python3 story.py` runs the stories. They are the first list of what the real core has to pass.
- `python3 fuzz.py 0 40` plays random games on one plan, two for each number, and as many that go through the whole life of one line, and three on one decision. And `python3 games.py 0 40` with three plans on one contract. They look that no rule breaks.
- `python3 ways.py 0 40` plays the orders in which both sides change their mind about one decision, and random ones with a careful, a careless and a slow agent. It looks that nobody approves the contract of a way that the owner didn't choose last.
- `python3 both.py 0 40 <command>` plays the same games on this core and on another one, and stops at the first answer that differs. It doesn't play everything, so the stories are needed too. The top of the file says what the command has to speak. For the real core: `cargo build -p blueprint-checks --example serve`, then `python3 both.py 0 40 --without report,things,search ../../target/debug/examples/serve`. `--without` names what that one can't do yet. Take a name out when it can.
- `python3 examples.py` writes `../examples.json` from a real run.

**It goes when it isn't needed any more:** `checks/` tells all its stories, the random games are there in Rust, 1000 games of `both.py` gave the same answers, and `examples.json` comes from the real core.
