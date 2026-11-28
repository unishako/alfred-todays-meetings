// osascript (JXA) の ObjC ブリッジのうち、使う分だけの型宣言。
// 公式の型は無い。引数なしのメソッドは JXA ではプロパティとして呼ぶ。
// コンパイラは実際の API との一致を確認できないため、変更したら実機で確認する。

interface NSObject {
  isNil(): boolean
}
interface NSData extends NSObject {}
interface NSString extends NSObject {
  dataUsingEncoding(encoding: number): NSData
}
interface NSDate extends NSObject {
  readonly timeIntervalSince1970: number
}
interface NSArray<T> extends NSObject {
  readonly count: number
  objectAtIndex(index: number): T
}
interface NSURL extends NSObject {
  readonly absoluteString: NSString
}
interface NSColorSpace extends NSObject {}
interface NSColor extends NSObject {
  colorUsingColorSpace(space: NSColorSpace): NSColor
  readonly redComponent: number
  readonly greenComponent: number
  readonly blueComponent: number
}
interface NSFileHandle extends NSObject {
  writeData(data: NSData): void
}
interface NSPredicate extends NSObject {}

interface EKCalendar extends NSObject {
  readonly calendarIdentifier: NSString
  readonly title: NSString
  readonly color: NSColor
}
interface EKParticipant extends NSObject {
  readonly isCurrentUser: boolean
  readonly participantStatus: number
}
interface EKEvent extends NSObject {
  readonly calendar: EKCalendar
  readonly calendarItemIdentifier: NSString
  readonly title: NSString
  readonly startDate: NSDate
  readonly endDate: NSDate
  readonly isAllDay: boolean
  readonly attendees: NSArray<EKParticipant>
  readonly URL: NSURL
  readonly location: NSString
  readonly notes: NSString
}
interface EKEventStore extends NSObject {
  requestFullAccessToEventsWithCompletion(completion: () => void): void
  predicateForEventsWithStartDateEndDateCalendars(start: NSDate, end: NSDate, calendars: NSObject): NSPredicate
  eventsMatchingPredicate(predicate: NSPredicate): NSArray<EKEvent>
}

declare const $: {
  /** nil */
  (): NSObject
  /** JavaScript の文字列を NSString にする */
  (value: string): NSString
  readonly EKEventStore: {
    readonly alloc: { readonly init: EKEventStore }
    authorizationStatusForEntityType(entityType: number): number
  }
  readonly NSDate: {
    dateWithTimeIntervalSince1970(seconds: number): NSDate
    dateWithTimeIntervalSinceNow(seconds: number): NSDate
  }
  readonly NSRunLoop: { readonly currentRunLoop: { runUntilDate(date: NSDate): void } }
  readonly NSColorSpace: { readonly sRGBColorSpace: NSColorSpace }
  readonly NSFileHandle: {
    readonly fileHandleWithStandardOutput: NSFileHandle
    readonly fileHandleWithStandardError: NSFileHandle
  }
  readonly NSUTF8StringEncoding: number
  exit(code: number): never
}

declare const ObjC: {
  import(framework: 'EventKit' | 'AppKit' | 'stdlib'): void
  unwrap(value: NSString): string
}
