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
# The CLI is a part too, in a package of its own.
while read -r file; do
  perl -0777 -ne 's{//[^\n]*}{}g; exit !/\bblueprint_cli\b/' "$file" && say "$file uses: blueprint_cli"
done < <(find app/src -name '*.rs' -not -path app/src/main.rs)

# Each setting stands once, in app/config. Checks may start programs and make folders.
grep -rnE "env::|env!\(|process\.env|import\.meta\.env" --include=*.rs --include=*.ts --include=*.tsx core contract sdk app \
  --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=config --exclude-dir=checks && say "a setting is read outside app/src/config"

# What stands in several files that can't read each other is the same in all of them.
# After the name: a file, and a pattern that finds every place in it. A file where it finds none is wrong too.
same() {
  local found most
  found=$(while read -r file pattern; do
    echo "$file $(PATTERN="$pattern" perl -ne 'while (/$ENV{PATTERN}/g) { print join(":", grep { defined } $1, $2), "\n" }' "$file" | sort -u | paste -sd,)"
  done)
  most=$(cut -d" " -f2 <<<"$found" | sort | uniq -c | sort -rn | awk 'NR == 1 { print $2 }')
  while read -r file value; do
    if [ -z "$value" ]; then say "$file: $1 isn't found. If it is written another way now, change the pattern here"
    elif [ "$value" != "$most" ]; then say "$file: $1 is $value, and $most in the other files"; fi
  done <<<"$found"
}
same "the start of the ports" <<'FILES'
compose.yaml (?:PORTS:-|127\.0\.0\.1:)(\d+)
scripts/setup.sh (?:^default=|:-|127\.0\.0\.1:)(\d+)
app/page/vite.config.ts (?:\?\?\s*"|127\.0\.0\.1:|port:\s*)(\d+)
app/src/config/mod.rs (?:PORTS:\s*u16\s*=\s*|127\.0\.0\.1:|127, 0, 0, 1\],\s*)(\d+)
FILES
same "the subject of the bell" <<'FILES'
contract/src/lib.rs BELL: &str = "([^"]+)"
app/src/events/nats.conf subscribe: "([^"]+)"
sdk/ts/src/index.ts subscribe\("([^"]+)"
FILES
same "the server's list of paths" <<'FILES'
contract/src/lib.rs _PATH: &str = "([^"]+)"
sdk/ts/src/index.ts #address\}([^`]+)`
app/page/vite.config.ts "([^"]+)": server\b
FILES
same "the page's login at NATS" <<'FILES'
app/src/events/nats.conf user: (\w+), password: (\w+)
app/src/config/mod.rs ws://([^@"]+)@
scripts/setup.sh ws://([^@"]+)@
scripts/up.sh ws://([^@"]+)@
FILES
same "Blueprint's name at NATS" <<'FILES'
app/src/events/nats.conf user: (\w+), password: \$
scripts/setup.sh nats://(\w+):
scripts/up.sh nats://(\w+):
FILES

# A capability is the type that the contract makes, and not its name in quotes. Some asks have the same name:
# where a feature names its asks, and after `do` in the app, it is the ask. `grant` can't be given, so it has no type.
schema=contract/asks.schema.json
capabilities=$(perl -MJSON::PP -0777 -ne 'print join "|", @{ decode_json($_)->{q($defs)}{Capability}{enum} // [] }' "$schema")
needs=$(perl -0777 -ne 'my %n; $n{$1} = 1 while /"x-needs":\s*"(\w+)"/g; print join "|", sort keys %n' "$schema")
if [ -z "$capabilities" ] || [ -z "$needs" ]; then say "$schema: no capabilities are found"
else
  while read -r file; do
    found=$(FILE="$file" NAMES="$capabilities|$needs" perl -0777 -ne '
      s{(^|\s)//[^\n]*}{$1}g;
      if ($ENV{FILE} =~ m{^core/src/features/\w+/mod\.rs$}) { s/(\bname:\s*|\(\s*)"\w+"(?=\s*,)/$1/g }
      if ($ENV{FILE} eq "core/src/entities/access/mod.rs") { s/"grant"//g }
      if ($ENV{FILE} =~ m{^app/}) { s/\bdo"?\s*:\s*(["\x27`])\w+\1//g }
      # In the page also: block comments, `do` compared with a name, and the type of an input.
      if ($ENV{FILE} =~ m{^app/page/}) {
        s{("(?:\\.|[^"\\\n])*"|\x27(?:\\.|[^\x27\\\n])*\x27)|/\*.*?\*/}{$1 // " "}gse;
        s/\.do\s*[!=]==?\s*(["\x27`])\w+\1//g; s/<input\b[^<>]*?\btype="search"/<input/g;
      }
      my %found; $found{$2} = 1 while /(["\x27`])($ENV{NAMES})\1/g; print join " ", sort keys %found' "$file")
    [ -z "$found" ] || say "$file writes a capability as text: $found. Use blueprint_contract::asks::Capability"
  done < <(find core/src app -type f \( -name '*.rs' -o -name '*.ts' -o -name '*.tsx' \) -not -path '*/node_modules/*' -not -path '*/dist/*')
fi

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
