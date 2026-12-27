import createClient from 'openapi-fetch'
import type { components, paths } from './api-types'
import { load, save } from './storage'

type S = components['schemas']
export type Front = S['Front']
export type Campaign = S['Campaign']
export type CampaignGroup = S['CampaignGroup']
export type Task = S['Task']
export type TaskPatch = S['TaskPatch']
export type TaskStatus = S['TaskStatus']
export type Board = paths['/board']['get']['responses']['200']['content']['application/json']

const TOKEN_KEY = 'renaissance.token'
// dev only: token from VITE_DEV_TOKEN
export const getToken = () =>
  load(TOKEN_KEY) ?? (import.meta.env.DEV ? import.meta.env.VITE_DEV_TOKEN ?? null : null)
export const setToken = (token: string | null) => save(TOKEN_KEY, token)

export const api = createClient<paths>({ baseUrl: '/api' })
api.use({
  onRequest({ request }) {
    const token = getToken()
    if (token) request.headers.set('Authorization', `Bearer ${token}`)
    return request
  },
})

export class ApiFailure extends Error {
  readonly status: number
  readonly body: unknown

  constructor(status: number, body: unknown) {
    const message = (body as { error?: { message?: string } } | undefined)?.error?.message
    super(message ?? `Request failed (${status})`)
    this.status = status
    this.body = body
  }
}

export async function call<R extends { data?: unknown; error?: unknown; response: Response }>(
  request: Promise<R>,
): Promise<NonNullable<R['data']>> {
  let result: R
  try {
    result = await request
  } catch {
    throw new ApiFailure(0, { error: { message: 'Server unreachable' } })
  }
  if (!result.response.ok) throw new ApiFailure(result.response.status, result.error)
  return result.data as NonNullable<R['data']>
}
