#!/usr/bin/env bash
# The rules of docs/architecture.md that neither the build nor a reviewer has to hold.
set -euo pipefail
cd "$(dirname "$0")/.."
bad=0
say() { echo "rules: $1"; bad=1; }

# In the app no part uses another. Only main puts them together.
parts=$(find app/src -mindepth 1 -maxdepth 1 -type d -exec basename {} \;)
all=$(echo $parts | tr ' ' '|')
while read -r file; do
  part=$(echo "$file" | cut -d/ -f3)
  # A path may go over several lines and hold a list, so the file is read as one.
  found=$(PART="$part" ALL="$all" perl -0777 -ne '
    s{//[^\n]*}{}g;
    while (/\b(?:crate|super)\s*(?:::\s*(\{(?:[^{}]|\{[^{}]*\})*\}|\w+)|as\s+\w+)/g) {
      my $path = $1; print("another name for the app\n"), next unless defined $path;
      for ($path =~ /\b($ENV{ALL})\b/g) { print "$_\n" if $_ ne $ENV{PART} }
    }' "$file" | sort -u | tr '\n' ' ')
  [ -z "$found" ] || say "$file uses: $found"
done < <(find app/src -mindepth 2 -name '*.rs')

# Each setting stands once, in app/config. Checks may start programs and make folders.
grep -rnE "env::|env!\(|process\.env|import\.meta\.env" --include=*.rs --include=*.ts --include=*.tsx core contract sdk app \
  --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=config --exclude-dir=checks && say "a setting is read outside app/src/config"

# No part without a check: a line in it names a file that is there.
while read -r folder; do
  file=
  for name in mod.rs lib.rs page.tsx; do [ -f "$folder/$name" ] && file="$folder/$name"; done
  [ -n "$file" ] || { say "$folder has no mod.rs"; continue; }
  name=$(sed -nE 's#^//!? Check: ##p' "$file" | head -1)
  { [ -n "$name" ] && [ -e "$name" ]; } || say "$file names no check that is there"
done < <(find app/src core/src/entities core/src/features -mindepth 1 -maxdepth 1 -type d; printf '%s\n' core/src/gateway app/cli/src app/page/src)

[ "$bad" = 0 ] && echo "rules: held"
exit "$bad"
