import { ApiFailure } from './api'

/** App-wide sign-in state. Any page that gets a 401 sets `unauthorized`; App shows the token screen. */
class Session {
  unauthorized = $state(false)
}

export const session = new Session()

/** Message to show for an error, or null if it was a rejected token (the token screen takes over). */
export function errorMessage(err: unknown): string | null {
  if (err instanceof ApiFailure && err.status === 401) {
    session.unauthorized = true
    return null
  }
  return err instanceof Error ? err.message : String(err)
}

export const isConflict = (err: unknown) => err instanceof ApiFailure && err.status === 409
