#!/bin/sh
# The same for <dist>/server/**/*.js (the build id, the dist folder name and the chunk id order are normalised).
cd "$1/server" && find . -name '*.js' -type f | while read f; do
  printf '%s  %s\n' \
    "$(sed -E 's/-[0-9a-f]{16}\./\./g; s/\.next-[a-z-]+/.next-X/g' "$f" | perl -0pe 's/push\(\[\[([\d,]+)\]/"push([[".join(",",sort{$a<=>$b}split(",",$1))."]"/e; s/\[(\d+(?:,\d+){3,})\]/"[".join(",",sort{$a<=>$b}split(",",$1))."]"/ge' | shasum -a 256 | cut -d' ' -f1)" "$f"
done | LC_ALL=C sort -k2,2
