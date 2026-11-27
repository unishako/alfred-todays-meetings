// 抽出と変換の処理 (仕様: contracts/README.md)。
// macOS の API に依存しない。JXA (meetings.ts) と Node (テスト) の両方で読み込む。
// JXA には URL クラスが無いため、URL は正規表現で解析する。
// import / export は使わない (JXA では eval で読み込むため)。

// ---- 境界A の型 (contracts/meetings-result.schema.json)

type Provider = 'zoom' | 'google_meet' | 'microsoft_teams' | 'webex' | 'other'
type URLSource = 'url' | 'location' | 'notes'
type Timing = 'upcoming' | 'ongoing' | 'ended'
type ErrorCode =
  | 'calendar_access_denied'
  | 'calendar_access_restricted'
  | 'calendar_fetch_failed'
  | 'invalid_arguments'

interface MeetingsError {
  code: ErrorCode
  /** 開発者向けの説明 (英語)。ユーザー向け文言は code から決める */
  message: string
}

interface DateRange {
  start: Date
  end: Date
}

interface CalendarInfo {
  id: string
  title: string
  /** "#RRGGBB" */
  color: string | null
}

interface MeetingURL {
  url: string
  provider: Provider
  source: URLSource
}

/** EventKit から取り出した予定 (EventKit の型に依存しない入力) */
interface CalendarEvent {
  identifier: string
  title: string | null
  start: Date
  end: Date
  isAllDay: boolean
  isDeclined: boolean
  url: string | null
  location: string | null
  notes: string | null
  calendar: CalendarInfo
}

interface Meeting {
  id: string
  title: string
  start: string
  end: string
  timing: Timing
  calendar: CalendarInfo
  location: string | null
  meetingUrl: MeetingURL
}

/** status と meetings / error の組み合わせを型で排他にする */
type MeetingsResult = {
  schemaVersion: '1.0'
  generatedAt: string
  range: { start: string; end: string }
} & (
  | { status: 'ok'; meetings: Meeting[]; error: null }
  | { status: 'error'; meetings: []; error: MeetingsError }
)

type CalendarSource = (range: DateRange) =>
  | { events: CalendarEvent[]; error?: undefined }
  | { error: MeetingsError; events?: undefined }

// ---- 境界B の型 (contracts/alfredui-meetings-actions.schema.json)

type RowImage = { type: 'symbol'; src: 'video.fill' }
type Badge =
  | { 'badge.text': '' }
  | { 'badge.text': '進行中'; 'badge.colour': 'systemGreenColor' }
  | { 'badge.text': '終了'; 'badge.colour': 'secondaryLabelColor' }

/** dataview の 1 行。キーは "<セル内コンポーネントid>.<プロパティ>" */
type MeetingRow = Badge & {
  uid: string
  'icon.image': RowImage
  'title.text': string
  'time.text': string
  'meta.text': string
  'joinurl.text': string
}

interface UpdateMeetings {
  update: {
    relayout: false
    ids: {
      meetingsView: { placeholder: string; select?: string; data: { type: 'basic'; src: MeetingRow[] } }
    }
  }
}

type OpenURLActions =
  | { open: { type: 'url'; src: string }; finish: Record<string, never> }
  | { finish: Record<string, never> }

var MeetingsCore = (() => {
  const MAX_DAYS = 14
  const EMPTY_PLACEHOLDER = 'Web会議の予定はありません'

  // 判定順に並べる。paths が無いプロバイダはパスを問わない
  const PROVIDERS: { id: Provider; hosts: string[]; paths?: string[] }[] = [
    { id: 'zoom', hosts: ['zoom.us', 'zoomgov.com'], paths: ['/j/', '/my/', '/w/'] },
    { id: 'google_meet', hosts: ['meet.google.com'] },
    { id: 'microsoft_teams', hosts: ['teams.microsoft.com', 'teams.live.com'], paths: ['/l/meetup-join/', '/meet/'] },
    { id: 'webex', hosts: ['webex.com'] },
  ]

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

  const BADGES: Record<Timing, Badge> = {
    upcoming: { 'badge.text': '' },
    ongoing: { 'badge.text': '進行中', 'badge.colour': 'systemGreenColor' },
    ended: { 'badge.text': '終了', 'badge.colour': 'secondaryLabelColor' },
  }

  // ---- カレンダーの権限

  /** EKAuthorizationStatus の値 */
  const AUTHORIZATION = { notDetermined: 0, restricted: 1, denied: 2, fullAccess: 3, writeOnly: 4 }

  /** フルアクセスがあれば null、無ければエラーを返す (権限を要求した後の状態を渡す) */
  function authorizationError(status: number): MeetingsError | null {
    const error = (code: ErrorCode, message: string): MeetingsError => ({ code, message })
    switch (status) {
      case AUTHORIZATION.fullAccess:
        return null
      case AUTHORIZATION.notDetermined:
        return error('calendar_access_denied', 'Full access to events was not granted.')
      case AUTHORIZATION.restricted:
        return error('calendar_access_restricted', 'EKAuthorizationStatus is restricted for events.')
      case AUTHORIZATION.denied:
        return error('calendar_access_denied', 'EKAuthorizationStatus is denied for events.')
      case AUTHORIZATION.writeOnly:
        return error('calendar_access_denied', 'EKAuthorizationStatus is writeOnly for events.')
      default:
        return error('calendar_fetch_failed', `Unknown EKAuthorizationStatus: ${status}`)
    }
  }

  // ---- URL 検出

  /** https の URL を { host, path } に分解する。不正なら null */
  function parseHTTPS(text: string | null | undefined): { host: string; path: string } | null {
    if (typeof text !== 'string' || /\s/.test(text)) return null
    const match = /^https:\/\/([^/?#]*)([^?#]*)/.exec(text)
    if (!match) return null
    const [, authority, path] = match
    // バックスラッシュはブラウザが / と解釈し、ホストの偽装に使える
    if (authority.includes('\\')) return null
    const hostPort = authority.slice(authority.lastIndexOf('@') + 1)
    const host = /^(\[[0-9a-fA-F:.]+\]|[^:<>"'[\]{}|^`]+)(:\d*)?$/.exec(hostPort)
    return host ? { host: host[1].toLowerCase(), path } : null
  }

  /** 前後の空白・山括弧、末尾の . , ) を除去する */
  function normalizeURL(text: string): string {
    return text.trim().replace(/^</, '').replace(/[.,)>]+$/, '')
  }

  function candidates(text: string | null): string[] {
    const found: string[] = text?.match(/https:\/\/[^\s<>"']+/g) ?? []
    return found.map(normalizeURL)
  }

  function knownProvider(text: string): Provider | null {
    const url = parseHTTPS(text)
    if (!url) return null
    const found = PROVIDERS.find(({ hosts, paths }) =>
      hosts.some(h => url.host === h || url.host.endsWith(`.${h}`)) &&
      (!paths || paths.some(p => url.path.startsWith(p))))
    return found?.id ?? null
  }

  /** url → location → notes の順に既知プロバイダを探し、無ければ url フィールドの https URL を other とする */
  function detectMeetingURL({ url, location, notes }: Pick<CalendarEvent, URLSource>): MeetingURL | null {
    const urlField = url ? normalizeURL(url) : null
    const fields: [URLSource, string[]][] = [
      ['url', urlField ? [urlField] : []],
      ['location', candidates(location)],
      ['notes', candidates(notes)],
    ]
    for (const [source, list] of fields) {
      for (const candidate of list) {
        const provider = knownProvider(candidate)
        if (provider) return { url: candidate, provider, source }
      }
    }
    return urlField && parseHTTPS(urlField) ? { url: urlField, provider: 'other', source: 'url' } : null
  }

  // ---- 日時

  const pad = (n: number) => String(n).padStart(2, '0')
  const dayText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const clockText = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

  /** 例: 2026-11-21T10:15:00+09:00 (ローカルのオフセット付き) */
  function iso8601(date: Date): string {
    const offset = -date.getTimezoneOffset()
    const sign = offset < 0 ? '-' : '+'
    const abs = Math.abs(offset)
    return `${dayText(date)}T${clockText(date)}:${pad(date.getSeconds())}` +
      `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  }

  function startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate())
  }

  function makeRange(start: Date, days: number): DateRange {
    const end = new Date(start.getTime())
    end.setDate(end.getDate() + days)
    return { start, end }
  }

  /** YYYY-MM-DD。2026-02-30 のような値は往復して一致しないので弾く */
  function parseDay(text: string | undefined): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? '')
    if (!match) return null
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    return dayText(date) === text ? date : null
  }

  // ---- 引数と抽出

  const invalid = (message: string) => ({ error: { code: 'invalid_arguments' as const, message } })

  /** `[--from YYYY-MM-DD] [--days 1..14]` を解釈する。{ range } か { error } を返す */
  function parseRange(args: string[], now: Date):
    { range: DateRange; error?: undefined } | { error: MeetingsError; range?: undefined } {
    let from = startOfDay(now)
    let days = 1
    for (let i = 0; i < args.length; i += 2) {
      const name = args[i]
      const value: string | undefined = args[i + 1]
      if (name === '--from') {
        const day = parseDay(value)
        if (!day) return invalid('--from requires a valid date in YYYY-MM-DD')
        from = day
      } else if (name === '--days') {
        days = /^\d+$/.test(value ?? '') ? Number(value) : 0
        if (days < 1 || days > MAX_DAYS) return invalid(`--days requires an integer between 1 and ${MAX_DAYS}`)
      } else {
        return invalid(`unknown argument: ${name}`)
      }
    }
    return { range: makeRange(from, days) }
  }

  function toMeeting(event: CalendarEvent, range: DateRange, now: Date): Meeting | null {
    if (event.isAllDay || event.isDeclined) return null
    if (!(event.start < range.end && event.end > range.start)) return null
    const meetingUrl = detectMeetingURL(event)
    if (!meetingUrl) return null

    const end = event.end > event.start ? event.end : event.start
    const timing: Timing = now < event.start ? 'upcoming' : now < end ? 'ongoing' : 'ended'
    const start = iso8601(event.start)
    return {
      // 繰り返し予定は identifier が共通なので開始時刻を付けて一意にする
      id: `${event.identifier}@${start}`,
      title: event.title ?? '',
      start,
      end: iso8601(end),
      timing,
      calendar: event.calendar,
      location: event.location?.trim() || null,
      meetingUrl,
    }
  }

  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

  /** start 昇順、同時刻は title 昇順 */
  function extractMeetings(events: CalendarEvent[], range: DateRange, now: Date): Meeting[] {
    return events
      .flatMap(event => {
        const meeting = toMeeting(event, range, now)
        return meeting ? [{ time: event.start.getTime(), meeting }] : []
      })
      .sort((a, b) => a.time - b.time || compare(a.meeting.title, b.meeting.title))
      .map(entry => entry.meeting)
  }

  /** 境界A (MeetingsResult) */
  function fetchMeetings(args: string[], now: Date, source: CalendarSource): MeetingsResult {
    const header = (range: DateRange) => ({
      schemaVersion: '1.0' as const,
      generatedAt: iso8601(now),
      range: { start: iso8601(range.start), end: iso8601(range.end) },
    })
    const failure = (range: DateRange, error: MeetingsError): MeetingsResult =>
      ({ ...header(range), status: 'error', meetings: [], error })

    const parsed = parseRange(args, now)
    if (parsed.error) return failure(makeRange(startOfDay(now), 1), parsed.error)
    const { range } = parsed
    try {
      const fetched = source(range)
      if (fetched.error) return failure(range, fetched.error)
      return { ...header(range), status: 'ok', meetings: extractMeetings(fetched.events, range, now), error: null }
    } catch (error) {
      return failure(range, { code: 'calendar_fetch_failed', message: String(error) })
    }
  }

  // ---- Alfred UI の JSON Actions (境界B)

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

  function renderActions(result: MeetingsResult): UpdateMeetings {
    const meetings = result.status === 'ok' ? result.meetings : []
    // 初期選択: 最初の ongoing → 最初の upcoming → 先頭行
    const selected = meetings.find(m => m.timing === 'ongoing') ??
      meetings.find(m => m.timing === 'upcoming') ?? meetings[0]
    const placeholder = result.status === 'ok' ? EMPTY_PLACEHOLDER : ERROR_PLACEHOLDERS[result.error.code]
    const meetingsView = {
      placeholder,
      ...(selected ? { select: selected.id } : {}),
      data: { type: 'basic' as const, src: meetings.map(toRow) },
    }
    return { update: { relayout: false, ids: { meetingsView } } }
  }

  /** https の URL なら開いて閉じる。それ以外 (一覧が空で ↩ など) は閉じるだけ */
  function openURLAction(argument: string | undefined): OpenURLActions {
    return argument && parseHTTPS(argument)
      ? { open: { type: 'url', src: argument }, finish: {} }
      : { finish: {} }
  }

  return {
    authorizationError, detectMeetingURL, extractMeetings, parseRange, fetchMeetings, renderActions, openURLAction,
  }
})()

if (typeof module !== 'undefined') module.exports = MeetingsCore
