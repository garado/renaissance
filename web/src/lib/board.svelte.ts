import { api, call, type Board, type Campaign, type Front, type Task, type TaskPatch } from './api'
import type { CampaignEditor } from './campaign-editor'
import { store } from './store.svelte'
import { Toggle } from './toggle.svelte'
import { groupsState } from './groups.svelte'
import { positionAt } from './positions'
import { errorMessage, isConflict } from './session.svelte'
import { ulid } from './ulid'

export type ColumnId = string | null

type Changes = Omit<TaskPatch, 'version'>

const byPosition = (a: { position: number; created_at: string }, b: { position: number; created_at: string }) =>
  a.position - b.position || a.created_at.localeCompare(b.created_at)

class BoardState implements CampaignEditor {
  readonly showDone = new Toggle('filter.campaigns.done', 'done')
  get includeDone(): boolean {
    return this.showDone.on
  }
  get fronts(): Front[] {
    return store.fronts
  }
  get campaigns(): Campaign[] {
    return store.campaigns
  }
  // the active campaigns with their shown tasks, derived from the shared store
  board = $derived.by((): Board | null => {
    if (!store.loaded) return null
    const shown = (t: Task) => t.status !== 'dropped' && (t.status !== 'done' || this.includeDone)
    return {
      last_seq: store.seq,
      inbox: store.tasks.filter((t) => t.campaign_id === null && shown(t)).sort(byPosition),
      campaigns: store.campaigns
        .filter((c) => c.status === 'active')
        .sort(byPosition)
        .map((c) => ({ ...c, tasks: store.tasks.filter((t) => t.campaign_id === c.id && shown(t)).sort(byPosition) })),
    }
  })
  error = $state<string | null>(null)

  dragging = $state<Task | null>(null)
  dropColumn = $state<ColumnId | undefined>(undefined)
  dropIndex = $state(0)

  readonly live = { start: () => store.start(), stop: () => {} }

  front(id: string | null | undefined): Front | undefined {
    return store.front(id)
  }

  frontName(id: string | null | undefined): string {
    return this.fronts.find((f) => f.id === id)?.name ?? ''
  }

  tasksOf(column: ColumnId): Task[] {
    if (!this.board) return []
    if (column === null) return this.board.inbox
    return this.board.campaigns.find((c) => c.id === column)?.tasks ?? []
  }

  async load(): Promise<void> {
    await Promise.all([store.loaded ? store.sync() : store.load(), groupsState.load()])
    if (store.error) this.#fail(new Error(store.error))
  }

  async createTask(column: ColumnId, title: string): Promise<boolean> {
    try {
      const task = await call(api.POST('/tasks', { body: { id: ulid(), title, campaign_id: column } }))
      store.putTask(task)
      void store.sync()
      this.error = null
      return true
    } catch (err) {
      this.#fail(err)
      return false
    }
  }

  findCampaign(id: string): Campaign | undefined {
    return store.campaign(id)
  }

  async updateCampaign(
    campaign: Campaign,
    changes: Parameters<CampaignEditor['updateCampaign']>[1],
  ): Promise<Campaign | undefined> {
    try {
      const updated = await call(api.PATCH('/campaigns/{id}', {
        params: { path: { id: campaign.id } },
        body: { version: campaign.version, ...changes },
      }))
      store.putCampaign(updated)
      this.error = null
      void store.sync()
      return updated
    } catch (err) {
      if (isConflict(err)) this.error = 'That campaign changed somewhere else. Showing the latest version.'
      else this.#fail(err)
      await store.load()
    }
  }

  findTask(id: string): Task | undefined {
    return store.task(id)
  }

  async updateTask(task: Task, changes: Changes): Promise<Task | undefined> {
    try {
      const updated = await call(api.PATCH('/tasks/{id}', {
        params: { path: { id: task.id } },
        body: { version: task.version, ...changes },
      }))
      store.putTask(updated)
      this.error = null
      void store.sync()
      return updated
    } catch (err) {
      if (isConflict(err)) {
        this.error = 'That task changed somewhere else. Showing the latest version.'
      } else {
        this.#fail(err)
      }
      await store.load()
    }
  }

  async cycleStatus(task: Task): Promise<void> {
    const next = { todo: 'started', started: 'done', done: 'todo', dropped: 'todo' } as const
    await this.updateTask(task, { status: next[task.status] })
  }

  async moveTask(task: Task, column: ColumnId, index: number): Promise<void> {
    const others = this.tasksOf(column).filter((t) => t.id !== task.id)
    const position = positionAt(others.map((t) => t.position), index)
    const changes: Changes = { position }
    if (task.campaign_id !== column) changes.campaign_id = column
    if (position === task.position && changes.campaign_id === undefined) return
    store.putTask({ ...task, ...changes } as Task)
    await this.updateTask(task, changes)
  }

  #fail(err: unknown): void {
    const message = errorMessage(err)
    if (message !== null) this.error = message
  }
}

export const boardState = new BoardState()
