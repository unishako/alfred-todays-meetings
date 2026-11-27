#!/usr/bin/osascript -l JavaScript
// Alfred UI とターミナルから呼ばれる入口。処理は core.ts、ここは EventKit と入出力だけを持つ。
//   meetings fetch      [--from YYYY-MM-DD] [--days 1..14]  → 境界A (MeetingsResult)
//   meetings ui-actions [--from YYYY-MM-DD] [--days 1..14]  → 境界B (UpdateMeetings)
//   meetings open-url   <url>                               → 境界B (OpenMeeting / CloseUI)
ObjC.import('EventKit')
ObjC.import('AppKit')
ObjC.import('stdlib')

const ENTITY_EVENT = 0
const PARTICIPANT_DECLINED = 3
const STATUS = { notDetermined: 0, restricted: 1, denied: 2, fullAccess: 3, writeOnly: 4 }
const WAIT_SECONDS = 60

/** この script と同じフォルダの core.js を読み込む */
function loadCore(): typeof MeetingsCore {
  const args: string[] = ObjC.deepUnwrap($.NSProcessInfo.processInfo.arguments)
  const self = args.find(a => /(^|\/)meetings$/.test(a))
  if (!self) throw new Error(`script のパスが分かりません: ${args.join(' ')}`)
  const dir = ObjC.unwrap($(self).stringByDeletingLastPathComponent)
  const path = `${dir || '.'}/core.js`
  const source = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, $())
  if (source.isNil()) throw new Error(`core.js を読み込めません: ${path}`)
  return eval(`${ObjC.unwrap(source)}\n;MeetingsCore`)
}

function authorizationStatus(): number {
  return Number($.EKEventStore.authorizationStatusForEntityType(ENTITY_EVENT))
}

/** 権限が未決定ならダイアログを出し、応答があるまで待つ */
function requestAccess(): void {
  const store = $.EKEventStore.alloc.init
  let done = false
  store.requestFullAccessToEventsWithCompletion(() => {
    done = true
  })
  const deadline = Date.now() + WAIT_SECONDS * 1000
  while (!done && authorizationStatus() === STATUS.notDetermined && Date.now() < deadline) {
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1))
  }
}

/** フルアクセスがあれば null、無ければエラーを返す */
function authorize(): MeetingsError | null {
  if (authorizationStatus() === STATUS.notDetermined) requestAccess()
  const status = authorizationStatus()
  const error = (code: ErrorCode, message: string): MeetingsError => ({ code, message })
  switch (status) {
    case STATUS.fullAccess:
      return null
    case STATUS.notDetermined:
      return error('calendar_access_denied', 'Full access to events was not granted.')
    case STATUS.restricted:
      return error('calendar_access_restricted', 'EKAuthorizationStatus is restricted for events.')
    case STATUS.denied:
      return error('calendar_access_denied', 'EKAuthorizationStatus is denied for events.')
    case STATUS.writeOnly:
      return error('calendar_access_denied', 'EKAuthorizationStatus is writeOnly for events.')
    default:
      return error('calendar_fetch_failed', `Unknown EKAuthorizationStatus: ${status}`)
  }
}

const text = (value: any): string | null => (value.isNil() ? null : ObjC.unwrap(value))
const toDate = (nsDate: any) => new Date(Math.round(Number(nsDate.timeIntervalSince1970) * 1000))
const toNSDate = (date: Date) => $.NSDate.dateWithTimeIntervalSince1970(date.getTime() / 1000)
const list = (array: any): any[] =>
  array.isNil() ? [] : Array.from({ length: Number(array.count) }, (_, i) => array.objectAtIndex(i))

/** NSColor を "#RRGGBB" にする。変換できなければ null */
function hexColor(color: any): string | null {
  if (color.isNil()) return null
  const srgb = color.colorUsingColorSpace($.NSColorSpace.sRGBColorSpace)
  if (srgb.isNil()) return null
  const byte = (v: unknown) =>
    Math.round(Math.min(Math.max(Number(v), 0), 1) * 255).toString(16).padStart(2, '0')
  return `#${byte(srgb.redComponent)}${byte(srgb.greenComponent)}${byte(srgb.blueComponent)}`.toUpperCase()
}

/** EKEvent を core.ts の入力形式にする。カレンダーや日時が無い予定は null */
function toEvent(event: any): CalendarEvent | null {
  const calendar = event.calendar
  if (calendar.isNil() || event.startDate.isNil() || event.endDate.isNil()) return null
  const me = list(event.attendees).find(a => a.isCurrentUser)
  return {
    identifier: ObjC.unwrap(event.calendarItemIdentifier),
    title: text(event.title),
    start: toDate(event.startDate),
    end: toDate(event.endDate),
    isAllDay: Boolean(event.isAllDay),
    isDeclined: Boolean(me) && Number(me.participantStatus) === PARTICIPANT_DECLINED,
    url: event.URL.isNil() ? null : ObjC.unwrap(event.URL.absoluteString),
    location: text(event.location),
    notes: text(event.notes),
    calendar: {
      id: ObjC.unwrap(calendar.calendarIdentifier),
      title: ObjC.unwrap(calendar.title),
      color: hexColor(calendar.color),
    },
  }
}

/** core.fetchMeetings に渡す取得元 */
const eventKitSource: EventSource = range => {
  const error = authorize()
  if (error) return { error }
  // 権限取得直後は新しいストアで読む
  const store = $.EKEventStore.alloc.init
  const predicate = store.predicateForEventsWithStartDateEndDateCalendars(
    toNSDate(range.start), toNSDate(range.end), $())
  const events = list(store.eventsMatchingPredicate(predicate))
    .map(toEvent)
    .filter((event): event is CalendarEvent => event !== null)
  return { events }
}

function write(handle: any, line: string): void {
  handle.writeData($(`${line}\n`).dataUsingEncoding($.NSUTF8StringEncoding))
}

const output = (value: unknown) => write($.NSFileHandle.fileHandleWithStandardOutput, JSON.stringify(value))
const log = (line: string) => write($.NSFileHandle.fileHandleWithStandardError, line)

/** osascript が呼び出す */
function run(argv: string[]): void {
  const [command, ...args] = argv
  const core = loadCore()
  const fetch = () => core.fetchMeetings(args, new Date(), eventKitSource)

  switch (command) {
    case 'fetch': {
      const result = fetch()
      output(result)
      if (result.error) $.exit(1)
      break
    }
    case 'ui-actions': {
      const result = fetch()
      if (result.error) log(`${result.error.code}: ${result.error.message}`)
      output(core.renderActions(result))
      break
    }
    case 'open-url':
      output(core.openURLAction(args[0]))
      break
    default:
      log([
        'usage:',
        '  meetings fetch [--from YYYY-MM-DD] [--days 1..14]',
        '  meetings ui-actions [--from YYYY-MM-DD] [--days 1..14]',
        '  meetings open-url <url>',
      ].join('\n'))
      $.exit(2)
  }
}
