#!/bin/sh
# Sums of every file under <dist>/static/chunks and <dist>/static/css (the build id folder is left out). Usage: sums.sh <dist dir>
cd "$1/static" && find chunks css -type f | LC_ALL=C sort | while read f; do printf '%s  %s\n' "$(shasum -a 256 < "$f" | cut -d' ' -f1)" "$f"; done
