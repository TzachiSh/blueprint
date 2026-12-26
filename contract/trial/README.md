# A trial of the contract, not product code

A small core in Python that keeps all the rules, with SQLite in place of Dolt. Read it when a rule isn't clear, and don't build on it. Its stories are the first list of what the real core has to pass. When `checks/` tells them all, this folder goes.

With Python and `jsonschema`:

- `python3 story.py` runs the stories.
- `python3 fuzz.py 0 40` plays random games on one plan, and `python3 games.py 0 40` with three plans on one contract. They look that no rule breaks.
- `python3 examples.py` writes `../examples.json` from a real run.
