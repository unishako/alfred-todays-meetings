UI_DIR := workflow/meetings.alfredui

PACKAGE := dist/Todays-Meetings.alfredworkflow

.PHONY: build test package clean

node_modules: package.json package-lock.json
	npm ci
	@touch node_modules

## src/*.ts を型チェックして .alfredui/scripts/ に出力する
build: node_modules
	npx tsc
	mv $(UI_DIR)/scripts/meetings.js $(UI_DIR)/scripts/meetings
	chmod +x $(UI_DIR)/scripts/meetings

## ビルドしてテストする
test: build
	TZ=Asia/Tokyo node --test "js-tests/**/*.test.js"

## Alfred に取り込める .alfredworkflow を作る (ダブルクリックでインポート)
package: test
	plutil -lint workflow/info.plist
	mkdir -p dist
	rm -f "$(PACKAGE)"
	cp LICENSE workflow/LICENSE
	cd workflow && zip -qr -X "../$(PACKAGE)" . -x '*.DS_Store' '*.log'
	rm -f workflow/LICENSE
	@echo "作成: $(PACKAGE)"

clean:
	rm -rf node_modules dist $(UI_DIR)/scripts
