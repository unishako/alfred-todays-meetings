// Web会議URL の検出。JXA には URL クラスが無いため、正規表現で解析する。
import type { CalendarEvent, MeetingURL, Provider, URLSource } from './types.ts'

// 判定順に並べる。paths が無いプロバイダはパスを問わない
const PROVIDERS: { id: Provider; hosts: string[]; paths?: string[] }[] = [
  { id: 'zoom', hosts: ['zoom.us', 'zoomgov.com'], paths: ['/j/', '/my/', '/w/'] },
  { id: 'google_meet', hosts: ['meet.google.com'] },
  { id: 'microsoft_teams', hosts: ['teams.microsoft.com', 'teams.live.com'], paths: ['/l/meetup-join/', '/meet/'] },
  { id: 'webex', hosts: ['webex.com'] },
]

/** https の URL を { host, path } に分解する。不正なら null */
export function parseHTTPS(text: string | null | undefined): { host: string; path: string } | null {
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
  return text
    .trim()
    .replace(/^</, '')
    .replace(/[.,)>]+$/, '')
}

function candidates(text: string | null): string[] {
  const found: string[] = text?.match(/https:\/\/[^\s<>"']+/g) ?? []
  return found.map(normalizeURL)
}

function knownProvider(text: string): Provider | null {
  const url = parseHTTPS(text)
  if (!url) return null
  const found = PROVIDERS.find(
    ({ hosts, paths }) =>
      hosts.some((h) => url.host === h || url.host.endsWith(`.${h}`)) &&
      (!paths || paths.some((p) => url.path.startsWith(p))),
  )
  return found?.id ?? null
}

/** url → location → notes の順に既知プロバイダを探し、無ければ url フィールドの https URL を other とする */
export function detectMeetingURL({ url, location, notes }: Pick<CalendarEvent, URLSource>): MeetingURL | null {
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
