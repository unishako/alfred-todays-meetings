# Today's Meetings

[![CI](https://github.com/unishako/alfred-todays-meetings/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/unishako/alfred-todays-meetings/actions/workflows/ci.yml)
[![CodeQL](https://github.com/unishako/alfred-todays-meetings/actions/workflows/github-code-scanning/codeql/badge.svg?branch=main)](https://github.com/unishako/alfred-todays-meetings/actions/workflows/github-code-scanning/codeql)
[![最新リリース](https://img.shields.io/github/v/release/unishako/alfred-todays-meetings)](https://github.com/unishako/alfred-todays-meetings/releases/latest)
[![ダウンロード数](https://img.shields.io/github/downloads/unishako/alfred-todays-meetings/total)](https://github.com/unishako/alfred-todays-meetings/releases)
[![ライセンス](https://img.shields.io/github/license/unishako/alfred-todays-meetings)](LICENSE)
[![macOS 14 以降](https://img.shields.io/badge/macOS-14%2B-lightgrey?logo=apple)](#必要な環境)
[![Alfred 6](https://img.shields.io/badge/Alfred-6-5C1F87?logo=alfred)](#必要な環境)

macOS のカレンダーから今日の Web会議 (Zoom / Google Meet / Microsoft Teams / Webex など) を抽出し、Alfred に一覧表示するワークフローです。`↩` で会議に参加できます。

![今日の Web会議の一覧。タイトル、時刻、サービス名、カレンダー名と「進行中」の表示](images/screenshot.png)

## 必要な環境

- macOS 14 以降
- Alfred 6 と Powerpack
- macOS の「カレンダー」アプリに表示される予定 (Google カレンダーなどは、macOS にアカウントを追加すると表示されます)

動作を確認したのは macOS 27.2 と Alfred 6.0.3 です。ほかのバージョンでは未確認です。

## 導入

1. [Releases](https://github.com/unishako/alfred-todays-meetings/releases) から `Todays-Meetings.alfredworkflow` をダウンロードする
2. ダブルクリックして、Alfred の取り込み画面で Import する
3. Alfred で `mtg` を実行する
4. 初回はカレンダーへのアクセス許可を求められるので、「フルアクセスを許可」を選ぶ

## 使い方

| 操作 | 動き |
|---|---|
| `mtg` | 今日の Web会議を一覧表示 |
| `↑` / `↓` | 選択 |
| `↩` またはダブルクリック | 会議 URL を開く |

- 開催中の予定には「進行中」、終わった予定には「終了」が付きます
- 終日の予定と、辞退した予定は表示しません
- 予定の URL、場所、メモの順に会議 URL を探します

## 困ったとき

| 症状 | 確認すること |
|---|---|
| 「カレンダーへのアクセスが許可されていません」 | システム設定 › プライバシーとセキュリティ › カレンダー で Alfred を許可する |
| 予定が表示されない | 予定が「カレンダー」アプリに表示されるか、会議 URL が含まれているかを確認する |

解決しない場合や、別の環境で動いた場合は [Issue](https://github.com/unishako/alfred-todays-meetings/issues/new/choose) で教えてください。

## プライバシー

予定は手元の Mac で読み取るだけで、外部には送信しません。

## 開発

必要なもの: Node.js 26 以降 (`.nvmrc`)。

```sh
npm ci              # 依存をインストール
npm run build       # src/*.ts を型チェックして workflow/meetings.alfredui/scripts/ に出力
npm run lint        # Biome で整形と静的解析を確認
npm run format      # 整形と安全な自動修正を適用
npm test            # lint、型、ビルドを確認してテスト (カバレッジが 80% 未満なら失敗)
npm run package     # テストして dist/Todays-Meetings.alfredworkflow を作る (CI でも実行)
npm run clean       # 生成物と node_modules を削除
```

実体は `osascript` で動く JavaScript (JXA) です。`workflow/meetings.alfredui/scripts/` はビルドの出力なので直接編集しません。仕様は [`contracts/README.md`](contracts/README.md) にあります。

| パス | 役割 |
|---|---|
| `src/core/` | URL 検出、抽出、UI 用への変換 (EventKit 非依存) |
| `src/main.ts` | CLI の入口 |
| `src/jxa/` | EventKit からの取得と、macOS の API の型宣言 |
| `src/generated/` | `contracts/` の Schema から生成した型 (`npm run generate`、直接編集しない) |
| `scripts/` | ビルド、梱包、型の生成 |
| `tests/` | テスト (`node:test`、TypeScript) |
| `workflow/` | ワークフロー定義、アイコン、Alfred UI の画面定義 |
| `contracts/` | 契約 (JSON Schema と fixture) |

CLI は `workflow/meetings.alfredui/scripts/meetings` です。ターミナルから実行すると、カレンダーの権限はターミナルアプリに対して求められます。

```sh
meetings fetch [--from YYYY-MM-DD] [--days 1..14]       # 予定の JSON
meetings ui-actions [--from YYYY-MM-DD] [--days 1..14]  # Alfred UI 用の JSON Actions
meetings open-url <url>                                 # URL を開く JSON Actions
```

## ライセンス

[MIT](LICENSE)

Zoom、Google Meet、Microsoft Teams、Webex は各社の商標です。このワークフローは各社と関係のない非公式のものです。
