---
name: blueprint
description: Plan something with Blueprint, or go on with a plan
argument-hint: "[what you want]"
disable-model-invocation: true
allowed-tools: Bash(blueprint guide)
---
The user wants to work with Blueprint. Run `blueprint guide` and do what it says. When it fails, tell the user what it said, and don't go on without it.

What they want: $ARGUMENTS

When nothing stands there, look with `blueprint todo` whether a plan waits for you, and go on with it. Without one, ask them what they want.
