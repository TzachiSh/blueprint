# A trial of the contract, not product code

`brain.py` is a throwaway brain with SQLite in place of Dolt. Its checks speak only the contract, and hold every place where an earlier draft broke. They are the first list of what the real brain has to pass.

With Python and `jsonschema`:

- `python3 story.py`: one loop, and each earlier break once.
- `python3 fuzz.py 0 40`: random games. The test keeps its own record of who saw and said what.
- `python3 examples.py`: writes `../examples.json` from a real run.

Not tried here: Dolt, NATS, a browser, a real Claude Code.
