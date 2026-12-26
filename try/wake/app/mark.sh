#!/usr/bin/env bash
# bash mark.sh <number>: writes down that Claude went on for this plan
cd "$(dirname "$0")" && echo "$1 $(date '+%F %T')" >> answered.txt && echo written
