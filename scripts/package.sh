#!/bin/sh
# Alfred に取り込める .alfredworkflow を作る (ビルド済みであること)
set -eu
cd "$(dirname "$0")/.."
package=dist/Todays-Meetings.alfredworkflow
plutil -lint workflow/info.plist
mkdir -p dist
rm -f "$package"
cp LICENSE workflow/LICENSE
trap 'rm -f workflow/LICENSE' EXIT
(cd workflow && zip -qr -X "../$package" . -x '*.DS_Store' '*.log')
echo "作成: $package"
