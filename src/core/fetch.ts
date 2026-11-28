// 引数の解釈、抽出、境界A (MeetingsResult)
import { iso8601, makeRange, parseDay, startOfDay } from './date.ts'
import type {
  CalendarEvent,
  CalendarSource,
  DateRange,
  Meeting,
  MeetingsError,
  MeetingsResult,
  Timing,
} from './types.ts'
import { detectMeetingURL } from './url.ts'

const MAX_DAYS = 14

const invalid = (message: string) => ({ error: { code: 'invalid_arguments' as const, message } })

/** `[--from YYYY-MM-DD] [--days 1..14]` を解釈する。{ range } か { error } を返す */
export function parseRange(
  args: string[],
  now: Date,
): { range: DateRange; error?: undefined } | { error: MeetingsError; range?: undefined } {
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

  // biome-ignore lint/complexity/useMathMinMax: Date の比較。Math.max は数値を返すので使えない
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
export function extractMeetings(events: CalendarEvent[], range: DateRange, now: Date): Meeting[] {
  return events
    .flatMap((event) => {
      const meeting = toMeeting(event, range, now)
      return meeting ? [{ time: event.start.getTime(), meeting }] : []
    })
    .sort((a, b) => a.time - b.time || compare(a.meeting.title, b.meeting.title))
    .map((entry) => entry.meeting)
}

/** 境界A (MeetingsResult) */
export function fetchMeetings(args: string[], now: Date, source: CalendarSource): MeetingsResult {
  const header = (range: DateRange) => ({
    schemaVersion: '1.0' as const,
    generatedAt: iso8601(now),
    range: { start: iso8601(range.start), end: iso8601(range.end) },
  })
  const failure = (range: DateRange, error: MeetingsError): MeetingsResult => ({
    ...header(range),
    status: 'error',
    meetings: [],
    error,
  })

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
