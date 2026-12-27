import { ApiFailure } from './api'

class Session {
  unauthorized = $state(false)
}

export const session = new Session()

export function errorMessage(err: unknown): string | null {
  if (err instanceof ApiFailure && err.status === 401) {
    session.unauthorized = true
    return null
  }
  return err instanceof Error ? err.message : String(err)
}

export const isConflict = (err: unknown) => err instanceof ApiFailure && err.status === 409
