#!/bin/sh
# Content sums of every file under <dist>/static/chunks and <dist>/static/css. Two things in a build depend on the run,
# not on the content, and are normalised: the hash in a file NAME (and where it is mentioned), and the ORDER of the
# chunk ids in the first list of a chunk file. Usage: sums.sh <dist dir>
cd "$1/static" && find chunks css -type f | while read f; do
  printf '%s  %s\n' \
    "$(sed -E 's/-[0-9a-f]{16}\./\./g' "$f" | perl -0pe 's/push\(\[\[([\d,]+)\]/"push([[".join(",",sort{$a<=>$b}split(",",$1))."]"/e' | shasum -a 256 | cut -d' ' -f1)" \
    "$(echo "$f" | sed -E 's/-[0-9a-f]{16}\././')"
done | LC_ALL=C sort -k2,2 -k1,1
