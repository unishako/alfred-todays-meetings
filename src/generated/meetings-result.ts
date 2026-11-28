// contracts/meetings-result.schema.json から生成。直接編集せず npm run generate を使う。

/**
 * 境界A: カレンダー取得層 (JXA/EventKit CLI `meetings fetch`) の stdout。UI 変換層はこの形だけに依存する。
 */
export type MeetingsResult = OkResult | ErrorResult;

/**
 * 取得に成功した結果
 */
export interface OkResult {
  /**
   * 互換性のない変更時のみメジャーを上げる。フィールド追加はマイナー。
   */
  schemaVersion: "1.0";
  /**
   * 取得時刻。RFC 3339、ローカルタイムゾーンのオフセット付き (例: 2026-11-21T09:00:00+09:00)。timing の判定基準時刻。
   */
  generatedAt: string;
  range: ISORange;
  status: "ok";
  /**
   * start 昇順、同時刻は title 昇順。0 件は空配列 (null ではない)。
   */
  meetings: Meeting[];
  error?: null;
}
export interface ISORange {
  /**
   * 検索範囲の開始 (含む)
   */
  start: string;
  /**
   * 検索範囲の終了 (含まない)
   */
  end: string;
}
export interface Meeting {
  /**
   * 不透明な識別子。繰り返し予定の各回で一意 (calendarItemIdentifier + 開始時刻から生成)。パースしないこと。
   */
  id: string;
  /**
   * 予定のタイトル。空文字の場合がある。表示時の代替文言は UI 変換層の責務。
   */
  title: string;
  start: string;
  /**
   * start 以上であること。
   */
  end: string;
  /**
   * generatedAt 時点での状態。upcoming: generatedAt < start / ongoing: start <= generatedAt < end / ended: end <= generatedAt
   */
  timing: "upcoming" | "ongoing" | "ended";
  calendar: CalendarInfo;
  /**
   * 場所フィールドの生の値。未設定・空文字は null に正規化する。
   */
  location: string | null;
  meetingUrl: MeetingURL;
}
export interface CalendarInfo {
  id: string;
  title: string;
  /**
   * カレンダー色。取得できなければ null。
   */
  color: string | null;
}
/**
 * 必須。Web会議URLを検出できなかった予定は meetings に含めない (抽出条件)。
 */
export interface MeetingURL {
  /**
   * https のみ。前後の空白・山括弧・末尾の句読点は除去済み。
   */
  url: string;
  /**
   * 検出ルールは contracts/README.md の「Web会議URL検出ルール」を参照。enum の追加はマイナー変更。UI 側は未知の値を other として扱うこと。
   */
  provider: "zoom" | "google_meet" | "microsoft_teams" | "webex" | "other";
  /**
   * URL を見つけたフィールド。優先順位 url > location > notes。
   */
  source: "url" | "location" | "notes";
}
/**
 * 取得に失敗した結果。meetings は空
 */
export interface ErrorResult {
  /**
   * 互換性のない変更時のみメジャーを上げる。フィールド追加はマイナー。
   */
  schemaVersion: "1.0";
  /**
   * 取得時刻。RFC 3339、ローカルタイムゾーンのオフセット付き (例: 2026-11-21T09:00:00+09:00)。timing の判定基準時刻。
   */
  generatedAt: string;
  range: ISORange;
  status: "error";
  /**
   * @maxItems 0
   */
  meetings?: [];
  error: MeetingsError;
}
export interface MeetingsError {
  /**
   * UI の振る舞いを分ける単位。calendar_access_denied / restricted はシステム設定への誘導を表示する。
   */
  code: "calendar_access_denied" | "calendar_access_restricted" | "calendar_fetch_failed" | "invalid_arguments";
  /**
   * 開発者向けの説明 (英語)。ユーザー向け文言は UI 変換層が code から決める。
   */
  message: string;
}
