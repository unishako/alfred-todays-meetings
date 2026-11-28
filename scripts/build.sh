#!/bin/sh
# src/*.ts を型チェックして .alfredui/scripts/ に出力する
set -eu
cd "$(dirname "$0")/.."
out=workflow/meetings.alfredui/scripts
rm -rf "$out"   # 古い出力を配布物に混ぜない
tsc -p tsconfig.json
mv "$out/meetings.js" "$out/meetings"
chmod +x "$out/meetings"
