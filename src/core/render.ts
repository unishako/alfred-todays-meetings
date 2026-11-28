// Alfred UI の JSON Actions (境界B)
import { clockText, dayText, makeRange, startOfDay } from './date.ts'
import type {
  CloseUI,
  ErrorCode,
  Meeting,
  MeetingRow,
  MeetingsResult,
  OpenMeeting,
  Provider,
  RowImage,
  Timing,
  UpdateMeetings,
} from './types.ts'
import { parseHTTPS } from './url.ts'

const EMPTY_PLACEHOLDER = 'Web会議の予定はありません'

// 各社のロゴは許可なく同梱しない。アイコンは標準シンボルで共通にし、サービス名で区別する
const ICON: RowImage = { type: 'symbol', src: 'video.fill' }

const DISPLAY_NAMES: Record<Provider, string> = {
  zoom: 'Zoom',
  google_meet: 'Google Meet',
  microsoft_teams: 'Microsoft Teams',
  webex: 'Webex',
  other: 'Web会議',
}

const ERROR_PLACEHOLDERS: Record<ErrorCode, string> = {
  calendar_access_denied:
    'カレンダーへのアクセスが許可されていません。システム設定 › プライバシーとセキュリティ › カレンダー で Alfred を許可してください',
  calendar_access_restricted: 'カレンダーへのアクセスが管理者により制限されています',
  calendar_fetch_failed: '予定の取得に失敗しました',
  invalid_arguments: '引数が不正です',
}

const BADGES: Record<Timing, Pick<MeetingRow, 'badge.text' | 'badge.colour'>> = {
  upcoming: { 'badge.text': '' },
  ongoing: { 'badge.text': '進行中', 'badge.colour': 'systemGreenColor' },
  ended: { 'badge.text': '終了', 'badge.colour': 'secondaryLabelColor' },
}

/** 同日 (翌日の 0 時ちょうど終了を含む): "23:00–00:00" / 日またぎ: "11/21 23:00–11/22 00:30" */
function timeText(start: Date, end: Date): string {
  const nextMidnight = makeRange(startOfDay(start), 1).end
  const withDay = dayText(start) !== dayText(end) && end.getTime() !== nextMidnight.getTime()
  const text = (d: Date) => (withDay ? `${d.getMonth() + 1}/${d.getDate()} ` : '') + clockText(d)
  return `${text(start)}–${text(end)}`
}

function toRow(meeting: Meeting): MeetingRow {
  // 未知の provider は「Web会議」とする
  const name = DISPLAY_NAMES[meeting.meetingUrl.provider] ?? DISPLAY_NAMES.other
  return {
    uid: meeting.id,
    'icon.image': ICON,
    'title.text': meeting.title || '(タイトルなし)',
    'time.text': timeText(new Date(meeting.start), new Date(meeting.end)),
    'meta.text': `${name} · ${meeting.calendar.title}`,
    ...BADGES[meeting.timing],
    'joinurl.text': meeting.meetingUrl.url,
  }
}

export function renderActions(result: MeetingsResult): UpdateMeetings {
  const meetings = result.status === 'ok' ? result.meetings : []
  // 初期選択: 最初の ongoing → 最初の upcoming → 先頭行
  const selected =
    meetings.find((m) => m.timing === 'ongoing') ?? meetings.find((m) => m.timing === 'upcoming') ?? meetings[0]
  const placeholder = result.status === 'ok' ? EMPTY_PLACEHOLDER : ERROR_PLACEHOLDERS[result.error.code]
  const meetingsView = {
    placeholder,
    ...(selected ? { select: selected.id } : {}),
    data: { type: 'basic' as const, src: meetings.map(toRow) },
  }
  return { update: { relayout: false, ids: { meetingsView } } }
}

/** https の URL なら開いて閉じる。それ以外 (一覧が空で ↩ など) は閉じるだけ */
export function openURLAction(argument: string | undefined): OpenMeeting | CloseUI {
  return argument && parseHTTPS(argument) ? { open: { type: 'url', src: argument }, finish: {} } : { finish: {} }
}
