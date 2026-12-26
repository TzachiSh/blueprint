#!/usr/bin/env bash
cd "$(dirname "$0")"; echo "plan | approved | Claude went on"
while read -r n at; do echo "$n | $at | $(sed -n "s/^$n //p" answered.txt | head -1 | grep . || echo NO)"; done < approved.txt
echo; cat listened.txt
