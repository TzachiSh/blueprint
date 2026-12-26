#!/usr/bin/env bash
# One more approval, for example while Claude Code is closed
cd "$(dirname "$0")" && echo "$(( $(wc -l < approved.txt) + 1 )) $(date '+%F %T')" >> approved.txt && tail -1 approved.txt
