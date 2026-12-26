# Does a waiting Claude Code go on by itself?

For Linux, macOS or WSL. Uses about five very short turns.

1. In a terminal: `cd try/wake/app && claude --plugin-dir ../plugin`
2. Paste the text of `PROMPT.txt`. It answers "waiting".
3. Don't touch that window for 90 minutes. Approvals come after 1, 40 and 90 minutes.
4. Close Claude Code. Then run `bash approve.sh`, and open it again: `claude --continue --plugin-dir ../plugin`. Don't type anything for a minute.
5. `bash result.sh`, and put what it prints into the issue about the plugin.

What it says: "NO" at plan 2 or 3 means that an idle window isn't woken after a long time, and then the plugin has to do it another way. "NO" at plan 4 means that a window that was opened again hears only once something is typed.
