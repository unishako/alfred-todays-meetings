// 抽出と変換の処理 (仕様: contracts/README.md)。macOS の API に依存しない。

export { authorizationError } from './authorization.ts'
export { extractMeetings, fetchMeetings, parseRange } from './fetch.ts'
export { openURLAction, renderActions } from './render.ts'
export type * from './types.ts'
export { detectMeetingURL } from './url.ts'
