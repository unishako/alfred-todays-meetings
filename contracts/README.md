# 契約: Alfred 6 Meeting 一覧ワークフロー

macOS のカレンダーから Web会議URL を含む予定 (meeting) を抽出し、Alfred UI に一覧表示する。
このディレクトリの JSON Schema が **唯一の正 (source of truth)**。実装・モック・ドキュメントは Schema に従う。

## 決定事項 (2026-11-21)

| 項目 | 決定 |
|---|---|
| 実装言語 | TypeScript → JavaScript (JXA、`osascript` で実行)。UI の見た目は `ui.json` (2026-11-27 変更: 以前は Swift。未公証のバイナリは配布先の macOS にブロックされるため) |
| 検証 | Node 標準の `node:test` (`make test`)。Schema の検証には `ajv` を使う (2026-11-27 変更: 以前は検証しておらず、壊れた Schema に気付けなかった) |
| 起動方法 | キーワード `mtg` のみ (ホットキーは使わない) |
| 抽出条件 | Web会議URL を含む予定のみ |
| 表示範囲 | 今日 1 日 (`--days` で最大 14 日) |
| 除外 | 終日予定、自分が辞退した予定 |
| 終了済みの予定 | 除外せず「終了」バッジ付きで表示 |
| 開いた直後の自動表示 | Alfred の仕様上不可 (公式ドキュメントに手段なし) のため対象外。2026-11-21 に Alfred 6.0.2 で再確認: 起動時のトリガーなし、空クエリで出るのは Query History (入力文字の再表示) のみ。代替はホットキーで一覧を直接開く (キーは未定) |

## 全体構成と境界

```
[Keyword Input "mtg"]
        │
        ▼
[Alfred UI object: meetings.alfredui]  ── launched イベント ──▶ scripts/meetings ui-actions
        │                                                         │
        │◀──────── 境界B: JSON Actions (stdout) ──────────────────┤
        │                                                         │ 内部で
        │                                                         ▼
        │                                         meetings fetch (EventKit)
        │                                         境界A: MeetingsResult (stdout)
        ▼
  ↩ / ダブルクリックで script action `scripts/meetings open-url {value:meetingsView.selected.joinurl.text}`
        → stdout: JSON Actions `open` (type:url) + `finish`
```

| 境界 | 提供側 (provider) | 利用側 (consumer) | 正となる成果物 |
|---|---|---|---|
| A | カレンダー取得層 `meetings fetch` (JXA / EventKit) | UI 変換層 | `meetings-result.schema.json` |
| B | UI 変換層 `meetings ui-actions` | Alfred UI (`ui.json` の `meetingsView`) | `alfredui-meetings-actions.schema.json` + 下記「UI コンポーネント id」 |

- 契約変更の承認者: リポジトリオーナー (1 名)
- 取得層と変換層は同じコマンドのサブコマンドとして実装してよい。ただし、変換層 (`src/core.ts`) は `MeetingsResult` 型だけに依存し、EventKit を参照しない。EventKit を扱うのは `src/meetings.ts` のみ。

## 境界A: `meetings fetch`

### CLI

```
meetings fetch [--from <YYYY-MM-DD>] [--days <1..14>]
```

| 引数 | 既定値 | 説明 |
|---|---|---|
| `--from` | 今日 (ローカル) | 範囲開始日の 00:00 (ローカル時刻) |
| `--days` | `1` | 日数。`range.end = from + days 日` |

- stdout: `MeetingsResult` (JSON 1 オブジェクト、UTF-8、末尾改行 1 つ)
- 終了コード: `status: ok` → `0` / `status: error` → `1`。**エラー時も stdout には Schema に適合する JSON を必ず出す**
- 引数エラーは `error.code = invalid_arguments`
- stderr: デバッグログのみ。利用側は stderr を解釈しない

### 抽出ルール (意味上の制約)

1. 範囲 `[range.start, range.end)` と時間が重なる予定を対象とする
2. **終日予定は除外する**
3. **Web会議URL を検出できない予定は除外する** (`meetingUrl` は必須で、null にならない)
4. 対象カレンダーはすべて (将来、絞り込みを追加する場合はマイナー変更)
5. 自分が「辞退」した予定は除外する
6. 並び順: `start` 昇順、同時刻は `title` 昇順

### Web会議URL検出ルール

1. `url` → `location` → `notes` の順に、下表の **既知のプロバイダ** (zoom / google_meet / microsoft_teams / webex) の URL を探し、最初に見つかったものを採用する
2. どのフィールドにも見つからなければ、`url` フィールドの https URL を `other` として採用する

(`url` フィールドに資料のリンク等が入っていても、`notes` の Zoom URL などが優先される)

| provider | ホストの判定 (サフィックス一致) | パスの条件 |
|---|---|---|
| `zoom` | `zoom.us`, `zoomgov.com` | `/j/`, `/my/`, `/w/` で始まる |
| `google_meet` | `meet.google.com` | なし |
| `microsoft_teams` | `teams.microsoft.com`, `teams.live.com` | `/l/meetup-join/` または `/meet/` で始まる |
| `webex` | `webex.com` | なし |
| `other` | 上記以外で、`url` フィールドに設定された https URL のみ | — |

- `location` と `notes` からは、表の上 4 種のみを検出する (一般的な URL を誤検出しないため)
- URL の正規化: 前後の空白、`<` `>`、末尾の `.` `,` `)` を除去する

### エラー

| code | 発生条件 | UI での扱い |
|---|---|---|
| `calendar_access_denied` | `EKAuthorizationStatus.denied` | システム設定への誘導を表示 |
| `calendar_access_restricted` | `.restricted` | 「管理者により制限されています」を表示 |
| `calendar_fetch_failed` | その他の取得失敗 | 「取得に失敗しました」を表示 |
| `invalid_arguments` | CLI 引数が不正 | 開発時のみ発生する想定 |

`.notDetermined` の場合は、権限をリクエストした結果に応じて処理を続けるか、上記のいずれかのエラーにする。

## 境界B: `meetings ui-actions`

### CLI

```
meetings ui-actions [--from <YYYY-MM-DD>] [--days <1..14>]
```

内部で `fetch` 相当の処理を実行し、その `MeetingsResult` を変換した JSON Actions (`UpdateMeetings`) を stdout に出す。**終了コードは常に `0`** (エラーは placeholder で表示する)。

```
meetings open-url <url>
```

- `<url>` が `https://` で始まり URL として妥当 → `OpenMeeting` (`open` + `finish`)
- それ以外 (空、未置換のプレースホルダ、http 等) → `CloseUI` (何も開かずに UI を閉じる)。行の URL は常に https なので、実質「一覧が空 (予定なし・エラー) のときに ↩」の場合 (2026-11-22 変更: 以前は閉じずに placeholder を変えていた)
- 終了コードは常に `0`
- 理由: json action の `src` 内のプレースホルダは Alfred UI が置換しない (スパイクで確認)。置換されるのは action の `args` だけなので、URL は script の引数で受け取る

### UI コンポーネント id (ui.json との契約)

| id | type | 役割 |
|---|---|---|
| `rootView` | view | ルート。キー操作 (`shortcuts`) を受け持つ |
| `meetingsView` | dataview | 一覧。絞り込みはせず、全件を表示する (filter なし) |
| `icon` | imageview (セル内, 左 32×32) | サービスのアイコン (`icon.image`) |
| `title` | label (セル内) | タイトル |
| `time` | label (セル内) | 時刻 |
| `meta` | label (セル内) | プロバイダ · カレンダー名 |
| `badge` | label (セル内) | 進行中 / 終了 |
| `joinurl` | label (セル内, `hidden: true`) | 参加 URL を保持 |

### 振る舞い

- ルートビューの `launched` イベントで `scripts/meetings ui-actions` を `async: true` で実行し、stdout を JSON Actions として反映する
- 初期状態の `meetingsView.placeholder` は「読み込み中…」
- 検索欄は置かない (2026-11-21 変更: 絞り込みは不要、一覧に全件を出す)
- `rootView.shortcuts` で次のキーを割り当てる:
  - `↑` / `↓` → `meetingsView` の `selectprevious` / `selectnext` (端で折り返す: `behaviour.selection.wrap: vertical`)
  - `↩` → script action `{"type": "script", "src": "scripts/meetings", "args": ["open-url", "{value:meetingsView.selected.joinurl.text}"]}`
- `meetingsView` の行をダブルクリック (`doubleclicked`) しても、↩ と同じ script action を実行する
- 開いたときの初期選択: 最初の `ongoing` 行 → なければ最初の `upcoming` 行 → なければ先頭行 (`meetingsView.select` に uid を指定する)

### ui.json の実装上の注意 (スパイクで判明)

- ラベルの自動の高さは日本語 (ヒラギノへのフォールバック) で不足し、文字の下が切れる。**セル内のラベルには `constraints.size.height: 20` を明示**し、セルの高さは `56` にする
- 横並びには `inline` (`horizontal`) ではなく `border` レイアウトを使う (`inline` では中央寄せになり、高さも不足した)
- 選択行の見た目は `cell.selected` で `cellRoot.background: alfredSelectedResultBackgroundColor` を指定し、`cell.init` で `null` に戻す
- `.alfredui` のパスは絶対パスでも読み込める。スクリプトの作業ディレクトリは `.alfredui` のルート
- 配布用 (`.alfredworkflow`) では、ワークフローのフォルダに `.alfredui` を同梱し、`path` を相対パス (`meetings.alfredui`) にする (公式の Mobile Web Tester と同じ形)
- Alfred UI のログ (`log.path` が相対パスの場合) は `~/Library/Application Support/Alfred/AlfredUI/Logs/` に出る

### プロバイダの表示名

`zoom`→`Zoom`, `google_meet`→`Google Meet`, `microsoft_teams`→`Microsoft Teams`, `webex`→`Webex`, `other`→`Web会議`。未知の値は `Web会議` とする。

### プロバイダのアイコン (`icon.image`)

全 provider 共通で `{"type": "symbol", "src": "video.fill"}`。サービスは `meta.text` の表示名で区別する。

各社のロゴやアイコンは、利用に許可が必要なため同梱しない (2026-11-27 変更: 以前は各社の画像を使っていた)。

## 検証方法

- `make test` で `src/*.ts` を型チェック・ビルドし、テスト (`tests/*.test.ts`) を型チェックしてから、出力した `core.js` を `node:test` (`TZ=Asia/Tokyo`) で検証する
- Schema の制約は TypeScript の型で表現する:
  - enum (`status` / `timing` / `provider` / `source` / `error.code` / `badge.text`) → 文字列リテラルの union
  - `status` と `meetings` / `error` の組み合わせ → `MeetingsResult` を判別可能な union にして排他にする
  - `additionalProperties: false` → golden test (fixture と構造が完全一致) で余計なキーが無いことを保証する
- `^https://` は URL 検出のテストで担保する。`end >= start` は抽出処理で保証する
- Schema ファイルは仕様書として正とし、変更したら上記の型とテストを同じ変更で更新する
- Schema (`tests/contracts.test.ts`): `contracts/` の JSON の構文と、fixture と実装の出力が Schema に適合することを確認する
- 取得層: EventKit は取得関数として差し替え、スタブのイベントから生成した出力を fixture と比較する (成功 / 0 件 / 権限拒否 / 終日 / URL なし / 日またぎ)。権限の状態からエラーへの変換も `core.ts` でテストする
- 起動 (`tests/cli.test.ts`、macOS のみ): `osascript` で `scripts/meetings` を実行し、カレンダーを読まないコマンドの出力と終了コードを確認する。EventKit からの取得は自動テストの対象外で、実機で確認する
- 変換層: `fixtures/meetings-result.{ok,empty,access-denied}.json` を入力にして、出力が `alfredui-actions.{ok,empty,access-denied}.json` と一致すること (golden test)
- `open-url`: https の URL → `alfredui-actions.open.json` の形、空文字・`{value:...}`・`http://` → `alfredui-actions.close.json`
- E2E: Alfred 上で `mtg` を実行し、一覧の表示と ↩ での参加 URL オープンを確認する

## 実機で確認した挙動 (macOS 27.2、Alfred 6.0.2 / 6.0.3)

公式ドキュメントに明記がなかった点の確認結果。

| # | 確認事項 | 結果 |
|---|---|---|
| 1 | `update` で dataview の `data.src` と `select` を差し替えられるか | ✅ |
| 2 | `launched` イベントの script action の stdout が JSON Actions として反映されるか | ✅ |
| 3 | json action の `src` 内のプレースホルダが置換されるか | ❌ 置換されない。action の `args` では置換される → `meetings open-url` を追加 |
| 4 | 隔離属性 (`com.apple.quarantine`) が付いたワークフローの script を Alfred UI から実行できるか | ✅ 取り込み後も属性は残り、実行できた |
| 5 | Alfred の権限が未決定の状態から、JXA でフルアクセスを取得できるか | ✅ `tccutil reset` 後にダイアログが表示され、許可できた |
| 6 | 繰り返し予定を取得できるか | ✅ ターミナル実行で確認 |
| 7 | 実際の予定で一覧表示し、↩ で会議 URL を開けるか | ✅ Google Meet の予定で確認 |
| 8 | カレンダーの権限を拒否したときに案内文が表示されるか | ✅ システム設定で許可をオフにして確認 |
| 9 | 開発機以外の Mac で取り込んで実行できるか | ✅ 別の Mac 1 台 (macOS 27.2 / Alfred 6.0.3) で確認 |

## 未検証事項

| # | 確認事項 |
|---|---|
| U1 | macOS 27.2 以外のバージョンでの取り込みと実行 |
| U2 | 動作する最低の Alfred のバージョン |

## 変更手順

1. 変更理由と互換性への影響を記述する
2. **先に Schema と fixtures を変更する**
3. 取得層・変換層・ui.json を更新する
4. 上記「検証方法」をすべて通す
5. フィールドの追加と enum 値の追加はマイナー変更、削除と意味の変更はメジャー変更 (`schemaVersion` を上げる)
