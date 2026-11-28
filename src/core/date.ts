// 日時の変換 (ローカル時刻)
import type { DateRange } from './types.ts'

const pad = (n: number) => String(n).padStart(2, '0')
export const dayText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const clockText = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** 例: 2026-11-21T10:15:00+09:00 (ローカルのオフセット付き) */
export function iso8601(date: Date): string {
  const offset = -date.getTimezoneOffset()
  const sign = offset < 0 ? '-' : '+'
  const abs = Math.abs(offset)
  return (
    `${dayText(date)}T${clockText(date)}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  )
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function makeRange(start: Date, days: number): DateRange {
  const end = new Date(start.getTime())
  end.setDate(end.getDate() + days)
  return { start, end }
}

/** YYYY-MM-DD。2026-02-30 のような値は往復して一致しないので弾く */
export function parseDay(text: string | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? '')
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return dayText(date) === text ? date : null
}
