// 実行: npm test (TZ=Asia/Tokyo)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import type {
  CalendarEvent,
  DateRange,
  ErrorCode,
  Meeting,
  MeetingsError,
  MeetingsResult,
  Provider,
  Timing,
} from '../src/core/index.ts'
import * as core from '../src/core/index.ts'

const root = path.join(import.meta.dirname, '..')

const fixture = (name: string) => JSON.parse(fs.readFileSync(path.join(root, 'contracts/fixtures', name), 'utf8'))
const date = (iso: string) => new Date(iso)
const plain = (value: unknown) => JSON.parse(JSON.stringify(value))

const now = date('2026-11-21T10:15:00+09:00')
const todayRange = { start: date('2026-11-21T00:00:00+09:00'), end: date('2026-11-22T00:00:00+09:00') }
const workCalendar = { id: 'CAL-WORK', title: '仕事', color: '#1BADF8' }

type EventOverrides = Partial<Omit<CalendarEvent, 'start' | 'end'>> & { start?: string; end?: string }

function event({
  start = '2026-11-21T10:00:00+09:00',
  end = '2026-11-21T11:00:00+09:00',
  ...rest
}: EventOverrides = {}): CalendarEvent {
  return {
    identifier: 'E1',
    title: '定例',
    isAllDay: false,
    isDeclined: false,
    url: null,
    location: 'https://example.zoom.us/j/123',
    notes: null,
    calendar: workCalendar,
    ...rest,
    start: date(start),
    end: date(end),
  }
}

type URLFields = Partial<Pick<CalendarEvent, 'url' | 'location' | 'notes'>>
const detect = ({ url = null, location = null, notes = null }: URLFields = {}) =>
  core.detectMeetingURL({ url, location, notes })
const extract = (events: CalendarEvent[]) => core.extractMeetings(events, todayRange, now)
const parse = (args: string[]) => core.parseRange(args, now)

// ---- URL 検出

test('テストは Asia/Tokyo で実行する', () => {
  assert.equal(now.getTimezoneOffset(), -540)
})

test('各プロバイダを判定できる', () => {
  assert.equal(detect({ location: 'https://zoom.us/j/123' })?.provider, 'zoom')
  assert.equal(detect({ location: 'https://example.zoom.us/my/room' })?.provider, 'zoom')
  assert.equal(detect({ location: 'https://zoomgov.com/w/9' })?.provider, 'zoom')
  assert.equal(detect({ url: 'https://meet.google.com/abc-defg-hij' })?.provider, 'google_meet')
  assert.equal(
    detect({ notes: '参加: https://teams.microsoft.com/l/meetup-join/19%3ameeting_x' })?.provider,
    'microsoft_teams',
  )
  assert.equal(detect({ notes: 'https://teams.live.com/meet/9876' })?.provider, 'microsoft_teams')
  assert.equal(detect({ location: 'https://acme.webex.com/acme/j.php?MTID=1' })?.provider, 'webex')
  assert.equal(detect({ location: 'https://user@ZOOM.US:443/j/1' })?.provider, 'zoom')
})

test('検出したフィールドを source に記録する', () => {
  for (const source of ['url', 'location', 'notes']) {
    assert.equal(detect({ [source]: 'https://meet.google.com/a' })?.source, source)
  }
})

test('優先順位は url > location > notes', () => {
  const m = detect({ url: 'https://meet.google.com/a', location: 'https://zoom.us/j/1', notes: 'https://webex.com/x' })
  assert.equal(m?.provider, 'google_meet')
  assert.equal(detect({ location: 'https://zoom.us/j/1', notes: 'https://meet.google.com/a' })?.provider, 'zoom')
})

test('既知のプロバイダは、url フィールドの不明な URL (other) より優先する', () => {
  assert.deepEqual(detect({ url: 'https://docs.example.com/agenda', notes: 'https://zoom.us/j/1' }), {
    url: 'https://zoom.us/j/1',
    provider: 'zoom',
    source: 'notes',
  })
})

test('other は url フィールドの https URL のみ', () => {
  assert.deepEqual(detect({ url: 'https://whereby.com/room' }), {
    url: 'https://whereby.com/room',
    provider: 'other',
    source: 'url',
  })
  assert.equal(detect({ location: 'https://whereby.com/room' }), null)
  assert.equal(detect({ notes: '資料 https://docs.example.com/x' }), null)
})

test('検出しないケース', () => {
  const cases = [
    { location: 'http://zoom.us/j/1' },
    { location: 'https://zoom.us/pricing' },
    { location: 'https://teams.microsoft.com/v2/' },
    { location: 'https://zoom.us.evil.com/j/1' },
    { location: 'https://notzoom.us/j/1' },
    { location: 'https://evil.com\\@zoom.us/j/1' },
    { location: 'https://zoom.us@evil.com/j/1' },
    { location: 'https://evil.com?x=.zoom.us/j/1' },
    { url: 'http://example.com' },
    {},
    { location: '会議室A', notes: '' },
  ]
  for (const c of cases) assert.equal(detect(c), null, JSON.stringify(c))
})

test('URL を正規化する', () => {
  assert.equal(detect({ notes: '<https://zoom.us/j/123>.' })?.url, 'https://zoom.us/j/123')
  assert.equal(detect({ notes: '(https://zoom.us/j/123),' })?.url, 'https://zoom.us/j/123')
  assert.equal(detect({ location: '  https://meet.google.com/abc  ' })?.url, 'https://meet.google.com/abc')
  assert.equal(detect({ notes: 'https://zoom.us/j/123?pwd=AbC' })?.url, 'https://zoom.us/j/123?pwd=AbC')
})

test('notes 内の複数 URL から既知のプロバイダを探す', () => {
  const notes = '資料: https://docs.example.com/x\n参加: https://zoom.us/j/42'
  assert.equal(detect({ notes })?.url, 'https://zoom.us/j/42')
})

// ---- 抽出

test('Web会議URL のある予定を Meeting に変換する', () => {
  const meetings = extract([event({ title: '設計レビュー' })])
  assert.deepEqual(meetings, [
    {
      id: 'E1@2026-11-21T10:00:00+09:00',
      title: '設計レビュー',
      start: '2026-11-21T10:00:00+09:00',
      end: '2026-11-21T11:00:00+09:00',
      timing: 'ongoing',
      calendar: workCalendar,
      location: 'https://example.zoom.us/j/123',
      meetingUrl: { url: 'https://example.zoom.us/j/123', provider: 'zoom', source: 'location' },
    },
  ])
})

test('終日予定・辞退した予定・URL なしは除外する', () => {
  const meetings = extract([
    event({ identifier: 'allday', isAllDay: true }),
    event({ identifier: 'declined', isDeclined: true }),
    event({ identifier: 'nourl', location: '会議室A' }),
    event({ identifier: 'keep' }),
  ])
  assert.deepEqual(
    meetings.map((m) => m.id),
    ['keep@2026-11-21T10:00:00+09:00'],
  )
})

test('範囲と重なる予定だけを対象にする', () => {
  const meetings = extract([
    event({ identifier: 'before', start: '2026-11-20T22:00:00+09:00', end: '2026-11-21T00:00:00+09:00' }),
    event({ identifier: 'overlap', start: '2026-11-20T23:30:00+09:00', end: '2026-11-21T00:30:00+09:00' }),
    event({ identifier: 'after', start: '2026-11-22T00:00:00+09:00', end: '2026-11-22T01:00:00+09:00' }),
  ])
  assert.deepEqual(
    meetings.map((m) => m.id),
    ['overlap@2026-11-20T23:30:00+09:00'],
  )
})

test('timing を now から判定する', () => {
  const meetings = extract([
    event({ identifier: 'ended', start: '2026-11-21T09:00:00+09:00', end: '2026-11-21T10:15:00+09:00' }),
    event({ identifier: 'ongoing', start: '2026-11-21T10:15:00+09:00' }),
    event({ identifier: 'upcoming', start: '2026-11-21T10:16:00+09:00' }),
  ])
  assert.deepEqual(
    meetings.map((m) => m.timing),
    ['ended', 'ongoing', 'upcoming'],
  )
})

test('start 昇順、同時刻は title 昇順に並べる', () => {
  const meetings = extract([
    event({ identifier: 'c', title: 'B', start: '2026-11-21T11:00:00+09:00', end: '2026-11-21T12:00:00+09:00' }),
    event({ identifier: 'b', title: 'B' }),
    event({ identifier: 'a', title: 'A' }),
  ])
  assert.deepEqual(
    meetings.map((m) => m.title),
    ['A', 'B', 'B'],
  )
  assert.equal(meetings.at(-1)?.id, 'c@2026-11-21T11:00:00+09:00')
})

test('title が null なら空文字、location が空白なら null', () => {
  const [m] = extract([event({ title: null, url: 'https://meet.google.com/x', location: '   ' })])
  assert.equal(m.title, '')
  assert.equal(m.location, null)
})

// ---- 引数と fetch

test('引数なしは今日 1 日', () => {
  assert.deepEqual(parse([]), { range: todayRange })
})

test('--from と --days', () => {
  assert.deepEqual(parse(['--from', '2026-11-25', '--days', '3']).range, {
    start: date('2026-11-25T00:00:00+09:00'),
    end: date('2026-11-28T00:00:00+09:00'),
  })
  assert.deepEqual(parse(['--days', '14']).range?.end, date('2026-12-05T00:00:00+09:00'))
})

test('不正な引数は invalid_arguments', () => {
  const cases = [
    ['--days', '0'],
    ['--days', '15'],
    ['--days', 'abc'],
    ['--days', '1.5'],
    ['--days'],
    ['--from', '2026-02-30'],
    ['--from', '2026/11/21'],
    ['--from'],
    ['--verbose'],
  ]
  for (const args of cases) assert.equal(parse(args).error?.code, 'invalid_arguments', args.join(' '))
})

test('fetch: 予定を抽出して ok を返す', () => {
  const requested: DateRange[] = []
  const result = core.fetchMeetings([], now, (range) => {
    requested.push(range)
    return { events: [event(), event({ identifier: 'E2', isAllDay: true })] }
  })
  assert.equal(result.status, 'ok')
  assert.equal(result.error, null)
  assert.deepEqual(
    result.meetings.map((m) => m.id),
    ['E1@2026-11-21T10:00:00+09:00'],
  )
  assert.deepEqual(requested, [todayRange])
})

test('fetch: 取得側のエラーをそのまま返す', () => {
  const error: MeetingsError = {
    code: 'calendar_access_denied',
    message: 'EKAuthorizationStatus is denied for events.',
  }
  const result = core.fetchMeetings([], now, () => ({ error }))
  assert.deepEqual(plain(result), fixture('meetings-result.access-denied.json'))
})

test('fetch: 取得中の例外は calendar_fetch_failed にする', () => {
  const result = core.fetchMeetings([], now, () => {
    throw new Error('boom')
  })
  assert.equal(result.status, 'error')
  assert.equal(result.error.code, 'calendar_fetch_failed')
  assert.match(result.error.message, /boom/)
})

test('fetch: 引数エラーなら取得せずに invalid_arguments を返す (range は今日)', () => {
  const result = core.fetchMeetings(['--days', '99'], now, () => assert.fail('取得してはいけない'))
  assert.equal(result.error?.code, 'invalid_arguments')
  assert.deepEqual(result.range, { start: '2026-11-21T00:00:00+09:00', end: '2026-11-22T00:00:00+09:00' })
})

// ---- 境界A / B の golden test

test('境界A: fixture の予定を入力にすると meetings-result.ok.json と一致する', () => {
  const expected = fixture('meetings-result.ok.json')
  const events = expected.meetings.map((m: Meeting) => {
    const { url, source } = m.meetingUrl
    return {
      identifier: m.id.split('@')[0],
      title: m.title,
      start: date(m.start),
      end: date(m.end),
      isAllDay: false,
      isDeclined: false,
      calendar: m.calendar,
      url: source === 'url' ? url : null,
      location: m.location,
      notes: source === 'notes' ? url : null,
    }
  })
  assert.deepEqual(plain(core.fetchMeetings([], now, () => ({ events }))), expected)
})

test('境界A: 0 件は meetings-result.empty.json と一致する', () => {
  assert.deepEqual(plain(core.fetchMeetings([], now, () => ({ events: [] }))), fixture('meetings-result.empty.json'))
})

for (const name of ['ok', 'empty', 'access-denied']) {
  test(`境界B: meetings-result.${name}.json → alfredui-actions.${name}.json`, () => {
    assert.deepEqual(
      plain(core.renderActions(fixture(`meetings-result.${name}.json`))),
      fixture(`alfredui-actions.${name}.json`),
    )
  })
}

test('open-url: https の URL は open + finish', () => {
  assert.deepEqual(
    core.openURLAction('https://example.zoom.us/j/1234567890?pwd=xxxx'),
    fixture('alfredui-actions.open.json'),
  )
})

test('open-url: 不正な値は開かない', () => {
  for (const bad of [
    '',
    '{value:meetingsView.selected.joinurl.text}',
    'http://example.com/j/1',
    'https://',
    'https://exa mple.com',
    'javascript:alert(1)',
    undefined,
  ]) {
    assert.deepEqual(core.openURLAction(bad), fixture('alfredui-actions.close.json'), String(bad))
  }
})

// ---- カレンダーの権限

test('権限: フルアクセスだけがエラーなし', () => {
  assert.equal(core.authorizationError(3), null)
})

test('権限: 状態ごとのエラーコード', () => {
  const cases: [number, ErrorCode, RegExp][] = [
    [0, 'calendar_access_denied', /not granted/],
    [1, 'calendar_access_restricted', /restricted/],
    [2, 'calendar_access_denied', /denied/],
    [4, 'calendar_access_denied', /writeOnly/],
    [99, 'calendar_fetch_failed', /99/],
  ]
  for (const [status, code, message] of cases) {
    const error = core.authorizationError(status)
    assert.equal(error?.code, code, `status ${status}`)
    assert.match(error?.message ?? '', message)
  }
})

// ---- 表示の細かいルール

const meeting = (id: string, timing: Timing, extra: Partial<Meeting> = {}): Meeting => ({
  id,
  title: id,
  timing,
  start: '2026-11-21T10:00:00+09:00',
  end: '2026-11-21T11:00:00+09:00',
  calendar: workCalendar,
  location: null,
  meetingUrl: { url: 'https://zoom.us/j/1', provider: 'zoom', source: 'location' },
  ...extra,
})
const header = {
  schemaVersion: '1.0' as const,
  generatedAt: '2026-11-21T10:15:00+09:00',
  range: { start: '2026-11-21T00:00:00+09:00', end: '2026-11-22T00:00:00+09:00' },
}
const view = (result: MeetingsResult) => core.renderActions(result).update.ids.meetingsView
const ok = (meetings: Meeting[]) => view({ ...header, status: 'ok', meetings, error: null })

test('初期選択: ongoing → upcoming → 先頭行 → なし', () => {
  assert.equal(
    ok([meeting('e', 'ended'), meeting('o1', 'ongoing'), meeting('o2', 'ongoing'), meeting('u', 'upcoming')]).select,
    'o1',
  )
  assert.equal(ok([meeting('e', 'ended'), meeting('u1', 'upcoming'), meeting('u2', 'upcoming')]).select, 'u1')
  assert.equal(ok([meeting('e1', 'ended'), meeting('e2', 'ended')]).select, 'e1')
  assert.equal('select' in ok([]), false)
})

test('日をまたぐ予定は日付付きで表示する', () => {
  const rows = ok([meeting('x', 'upcoming', { start: '2026-11-21T23:00:00+09:00', end: '2026-11-22T00:30:00+09:00' })])
    .data.src
  assert.equal(rows[0]['time.text'], '11/21 23:00–11/22 00:30')
})

test('翌日の 0 時ちょうどに終わる予定は日付を付けない', () => {
  const time = (start: string, end: string) => ok([meeting('x', 'upcoming', { start, end })]).data.src[0]['time.text']
  assert.equal(time('2026-11-21T23:00:00+09:00', '2026-11-22T00:00:00+09:00'), '23:00–00:00')
  // 月と年をまたぐ場合も同じ
  assert.equal(time('2026-12-31T23:00:00+09:00', '2027-01-01T00:00:00+09:00'), '23:00–00:00')
  // 0 時を過ぎる場合と、2 日後の 0 時に終わる場合は日付を付ける
  assert.equal(time('2026-11-21T23:00:00+09:00', '2026-11-22T00:01:00+09:00'), '11/21 23:00–11/22 00:01')
  assert.equal(time('2026-11-21T23:00:00+09:00', '2026-11-23T00:00:00+09:00'), '11/21 23:00–11/23 00:00')
})

test('エラーコードごとの placeholder', () => {
  const expected = {
    calendar_access_restricted: 'カレンダーへのアクセスが管理者により制限されています',
    calendar_fetch_failed: '予定の取得に失敗しました',
    invalid_arguments: '引数が不正です',
  }
  for (const [code, text] of Object.entries(expected)) {
    const v = view({ ...header, status: 'error', meetings: [], error: { code: code as ErrorCode, message: 'x' } })
    assert.equal(v.placeholder, text)
    assert.deepEqual(v.data.src, [])
  }
})

test('プロバイダは表示名で区別し、アイコンは標準シンボルで共通', () => {
  const cases: [Provider, string][] = [
    ['zoom', 'Zoom'],
    ['google_meet', 'Google Meet'],
    ['microsoft_teams', 'Microsoft Teams'],
    ['webex', 'Webex'],
    ['other', 'Web会議'],
  ]
  for (const [provider, name] of cases) {
    const [row] = ok([
      meeting('m', 'upcoming', { meetingUrl: { url: 'https://example.com/', provider, source: 'url' } }),
    ]).data.src
    assert.equal(row['meta.text'], `${name} · 仕事`)
    assert.deepEqual(row['icon.image'], { type: 'symbol', src: 'video.fill' })
  }
})
