#!/bin/sh
# src/ を型チェックし、1 ファイルにまとめて .alfredui/scripts/meetings を作る
set -eu
cd "$(dirname "$0")/.."
out=workflow/meetings.alfredui/scripts
rm -rf "$out"   # 古い出力を配布物に混ぜない
tsc -p tsconfig.json
# osascript はグローバルの run を呼ぶので、footer で公開する
esbuild src/main.ts --bundle --format=iife --global-name=app --target=es2022 --charset=utf8 \
  --banner:js='#!/usr/bin/osascript -l JavaScript' \
  --footer:js='function run(argv) { return app.run(argv) }' \
  --outfile="$out/meetings" --log-level=warning
chmod +x "$out/meetings"
