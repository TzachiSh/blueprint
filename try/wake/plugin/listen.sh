#!/usr/bin/env bash
# Runs as long as the session. Prints one line for each approved plan that nobody answered yet, once in a session.
# The approvals themselves come after 1, 40 and 90 minutes, counted from the first start in this folder.
[ -f mark.sh ] || exit 0
touch approved.txt answered.txt listened.txt
[ -f started.txt ] || date +%s > started.txt
echo "$(date '+%F %T') the listener started" >> listened.txt
trap 'echo "$(date "+%F %T") the listener ended" >> listened.txt; exit 0' TERM INT HUP
told=" "
while true; do
  now=$(( $(date +%s) - $(cat started.txt) ))
  for n in 1:60 2:2400 3:5400; do
    [ "$now" -ge $(( ${n#*:} / ${FASTER:-1} )) ] && ! grep -q "^${n%:*} " approved.txt && echo "${n%:*} $(date '+%F %T')" >> approved.txt
  done
  while read -r n at; do
    case "$told" in *" $n "*) continue;; esac
    grep -q "^$n " answered.txt || echo "Plan $n was approved at $at."
    told="$told$n "
  done < approved.txt
  sleep 2
done
