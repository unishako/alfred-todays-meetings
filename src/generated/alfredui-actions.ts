// contracts/alfredui-meetings-actions.schema.json から生成。直接編集せず npm run generate を使う。

/**
 * 境界B: UI 変換層の stdout。Alfred UI が JSON Actions として解釈する。`meetings ui-actions` は UpdateMeetings、`meetings open-url` は OpenMeeting / CloseUI を出す。対象コンポーネント id は ui.json と一致させること (README の「UI コンポーネント id」参照)。
 */
export type AlfredUIMeetingsActions = UpdateMeetings | OpenMeeting | CloseUI;

export interface UpdateMeetings {
  update: {
    relayout?: false;
    ids: {
      meetingsView: {
        /**
         * 行が 0 件のときに表示される文言。0件時: 「Web会議の予定はありません」、エラー時: code ごとの文言。
         */
        placeholder: string;
        /**
         * 初期選択する行の uid。最初の ongoing → 最初の upcoming → 先頭行 の順で決める。src が空のときは出力しない。(contracts/README.md「実機で確認した挙動」の 1)
         */
        select?: string;
        data: {
          type: "basic";
          /**
           * MeetingsResult.meetings と同じ順序。エラー時は空配列。
           */
          src: MeetingRow[];
        };
      };
    };
  };
}
/**
 * dataview の 1 行。キーは "<セル内コンポーネントid>.<プロパティ>" (Alfred UI basic provider の形式)。
 */
export interface MeetingRow {
  /**
   * = Meeting.id
   */
  uid: string;
  "icon.image": RowImage;
  /**
   * Meeting.title。空なら「(タイトルなし)」。
   */
  "title.text": string;
  /**
   * 例: "10:00–10:30"。日をまたぐ場合は "11/21 23:00–11/22 00:30"。開始日の翌日の 0 時ちょうどに終わる場合は日またぎとせず "23:00–00:00"。
   */
  "time.text": string;
  /**
   * 例: "Zoom · 仕事" (プロバイダ表示名 · カレンダー名)。
   */
  "meta.text": string;
  /**
   * timing: upcoming→"" / ongoing→"進行中" / ended→"終了"
   */
  "badge.text": "" | "進行中" | "終了";
  /**
   * 任意。ongoing→systemGreenColor / ended→secondaryLabelColor
   */
  "badge.colour"?: "systemGreenColor" | "secondaryLabelColor";
  /**
   * = Meeting.meetingUrl.url。セル内の hidden ラベルに保持し、↩ 時に script action の args "{value:meetingsView.selected.joinurl.text}" で `meetings open-url` に渡す。
   */
  "joinurl.text": string;
}
/**
 * 行の左に出すアイコン (Alfred UI の IMAGE 型)。全 provider 共通で SF Symbol "video.fill"。サービス名は meta.text で示す。
 */
export interface RowImage {
  type: "symbol";
  src: "video.fill";
}
/**
 * `meetings open-url <url>` で url が検証を通ったときの出力。URL を開いて UI を閉じる。
 */
export interface OpenMeeting {
  open: {
    type: "url";
    src: string;
  };
  finish: {};
}
/**
 * `meetings open-url <url>` で url が https で始まらない・空・URL として不正なときの出力。何も開かずに UI を閉じる。Row の joinurl.text は常に https なので、実質「一覧が空 (予定なし・エラー) のときに ↩」の場合。
 */
export interface CloseUI {
  finish: {};
}
