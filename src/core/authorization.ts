// カレンダーの権限
import type { ErrorCode, MeetingsError } from './types.ts'

/** EKAuthorizationStatus の値 */
const AUTHORIZATION = { notDetermined: 0, restricted: 1, denied: 2, fullAccess: 3, writeOnly: 4 }

/** フルアクセスがあれば null、無ければエラーを返す (権限を要求した後の状態を渡す) */
export function authorizationError(status: number): MeetingsError | null {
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
