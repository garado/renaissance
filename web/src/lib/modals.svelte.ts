import type { components } from './api-types'
import { api, call, type Campaign, type Front, type Task } from './api'
import { boardState } from './board.svelte'
import { frontsState } from './fronts.svelte'
import { refreshAll } from './refresh'
import { store } from './store.svelte'
import type { CalendarEvent } from './calendar-events.svelte'

type WorkLog = components['schemas']['WorkLog']
type Habit = components['schemas']['Habit']
type Counter = components['schemas']['Counter']

export type Open =
  | { kind: 'campaign'; campaign: Campaign }
  | { kind: 'task'; task: Task }
  | { kind: 'front'; front: Front }
  | { kind: 'log'; log: WorkLog }
  | { kind: 'habit'; habit: Habit }
  | { kind: 'counter'; counter: Counter }
  | { kind: 'calendar-event'; event: CalendarEvent | null; day?: string }
  | { kind: 'new-log'; campaignId: string; taskId?: string; taskTitle?: string; counterId?: string }

// one edit window at a time, rendered by App; closing goes back to the previous one
class Modals {
  current = $state<Open | null>(null)
  #history: Open[] = []
  #turn = 0

  show(open: Open, from?: Open): void {
    this.#turn++
    if (from) this.#history.push(from)
    void boardState.load()
    void frontsState.load()
    this.current = open
  }

  async close(): Promise<void> {
    const back = this.#history.pop()
    if (!back) {
      this.#turn++
      this.current = null
      refreshAll()
      return
    }
    const local = fromStore(back)
    const turn = ++this.#turn
    this.current = local
    const latest = await fresh(local)
    if (turn === this.#turn && version(latest) !== version(local)) this.current = latest
  }
}

function fromStore(open: Open): Open {
  if (open.kind === 'campaign') return { kind: 'campaign', campaign: store.campaign(open.campaign.id) ?? open.campaign }
  if (open.kind === 'task') return { kind: 'task', task: store.task(open.task.id) ?? open.task }
  return open
}

const version = (open: Open) => (open.kind === 'campaign' ? open.campaign.version : open.kind === 'task' ? open.task.version : null)

async function fresh(open: Open): Promise<Open> {
  try {
    if (open.kind === 'campaign') {
      return { kind: 'campaign', campaign: await call(api.GET('/campaigns/{id}', { params: { path: { id: open.campaign.id } } })) }
    }
    if (open.kind === 'task') {
      return { kind: 'task', task: await call(api.GET('/tasks/{id}', { params: { path: { id: open.task.id } } })) }
    }
  } catch {
    // fall back to what we had
  }
  return open
}

export const modals = new Modals()
