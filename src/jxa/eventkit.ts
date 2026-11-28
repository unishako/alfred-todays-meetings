// EventKit から予定を読む
import { authorizationError } from '../core/authorization.ts'
import type { CalendarEvent, CalendarSource } from '../core/types.ts'

ObjC.import('EventKit')
ObjC.import('AppKit')

const ENTITY_EVENT = 0
const PARTICIPANT_DECLINED = 3
const STATUS_NOT_DETERMINED = 0
const WAIT_SECONDS = 60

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
  while (!done && authorizationStatus() === STATUS_NOT_DETERMINED && Date.now() < deadline) {
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1))
  }
}

const text = (value: NSString): string | null => (value.isNil() ? null : ObjC.unwrap(value))
const toDate = (nsDate: NSDate) => new Date(Math.round(Number(nsDate.timeIntervalSince1970) * 1000))
const toNSDate = (date: Date) => $.NSDate.dateWithTimeIntervalSince1970(date.getTime() / 1000)
const list = <T>(array: NSArray<T>): T[] =>
  array.isNil() ? [] : Array.from({ length: Number(array.count) }, (_, i) => array.objectAtIndex(i))

/** NSColor を "#RRGGBB" にする。変換できなければ null */
function hexColor(color: NSColor): string | null {
  if (color.isNil()) return null
  const srgb = color.colorUsingColorSpace($.NSColorSpace.sRGBColorSpace)
  if (srgb.isNil()) return null
  const byte = (v: unknown) =>
    Math.round(Math.min(Math.max(Number(v), 0), 1) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${byte(srgb.redComponent)}${byte(srgb.greenComponent)}${byte(srgb.blueComponent)}`.toUpperCase()
}

/** EKEvent を core の入力形式にする。カレンダーや日時が無い予定は null */
function toEvent(event: EKEvent): CalendarEvent | null {
  const calendar = event.calendar
  if (calendar.isNil() || event.startDate.isNil() || event.endDate.isNil()) return null
  const me = list(event.attendees).find((a) => a.isCurrentUser)
  return {
    identifier: ObjC.unwrap(event.calendarItemIdentifier),
    title: text(event.title),
    start: toDate(event.startDate),
    end: toDate(event.endDate),
    isAllDay: Boolean(event.isAllDay),
    isDeclined: me !== undefined && Number(me.participantStatus) === PARTICIPANT_DECLINED,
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

/** fetchMeetings に渡す取得元。権限が未決定なら先に要求する */
export const eventKitSource: CalendarSource = (range) => {
  if (authorizationStatus() === STATUS_NOT_DETERMINED) requestAccess()
  const error = authorizationError(authorizationStatus())
  if (error) return { error }
  // 権限取得直後は新しいストアで読む
  const store = $.EKEventStore.alloc.init
  const predicate = store.predicateForEventsWithStartDateEndDateCalendars(
    toNSDate(range.start),
    toNSDate(range.end),
    $(),
  )
  const events = list(store.eventsMatchingPredicate(predicate))
    .map(toEvent)
    .filter((event): event is CalendarEvent => event !== null)
  return { events }
}
