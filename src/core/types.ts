// 共通の型。JSON の形は contracts/*.schema.json から生成する (src/generated/)。
import type { CalendarInfo, Meeting, MeetingsError, MeetingURL } from '../generated/meetings-result.ts'

export type { MeetingRow, RowImage, UpdateMeetings, OpenMeeting, CloseUI } from '../generated/alfredui-actions.ts'
export type { ErrorResult, MeetingsResult, OkResult } from '../generated/meetings-result.ts'
export type { CalendarInfo, Meeting, MeetingsError, MeetingURL }

export type Provider = MeetingURL['provider']
export type URLSource = MeetingURL['source']
export type Timing = Meeting['timing']
export type ErrorCode = MeetingsError['code']

/** 検索範囲 (JSON にする前の形) */
export interface DateRange {
  start: Date
  end: Date
}

/** EventKit から取り出した予定 (EventKit の型に依存しない入力) */
export interface CalendarEvent {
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

export type CalendarSource = (range: DateRange) =>
  | { events: CalendarEvent[]; error?: undefined }
  | { error: MeetingsError; events?: undefined }
