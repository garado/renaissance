import { api, call, type Board, type Campaign, type Front, type Task, type TaskPatch } from './api'
import type { CampaignEditor } from './campaign-editor'
import { Live } from './live'
import { Toggle } from './toggle.svelte'
import { groupsState } from './groups.svelte'
import { positionAt } from './positions'
import { errorMessage, isConflict } from './session.svelte'
import { ulid } from './ulid'

export type ColumnId = string | null

type Changes = Omit<TaskPatch, 'version'>

class BoardState implements CampaignEditor {
  board = $state<Board | null>(null)
  fronts = $state<Front[]>([])
  campaigns = $state<Campaign[]>([])
  readonly showDone = new Toggle('filter.campaigns.done', 'done', { onChange: () => void this.load() })
  get includeDone(): boolean {
    return this.showDone.on
  }
  error = $state<string | null>(null)

  dragging = $state<Task | null>(null)
  dropColumn = $state<ColumnId | undefined>(undefined)
  dropIndex = $state(0)

  #loading = false
  #reloadQueued = false
  readonly live = new Live(() => this.load(), () => this.dragging !== null || this.#loading || !this.board)

  front(id: string | null | undefined): Front | undefined {
    return this.fronts.find((f) => f.id === id)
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
    if (this.#loading) {
      this.#reloadQueued = true
      return
    }
    this.#loading = true
    try {
      const [board, fronts, campaigns] = await Promise.all([
        call(api.GET('/board', { params: { query: { include_done: this.includeDone } } })),
        call(api.GET('/fronts')),
        call(api.GET('/campaigns')),
        groupsState.load(),
      ])
      this.board = board
      this.fronts = fronts
      this.campaigns = campaigns
      this.live.seq = board.last_seq
    } catch (err) {
      this.#fail(err)
    } finally {
      this.#loading = false
    }
    if (this.#reloadQueued) {
      this.#reloadQueued = false
      await this.load()
    }
  }

  async createTask(column: ColumnId, title: string): Promise<boolean> {
    try {
      const task = await call(api.POST('/tasks', { body: { id: ulid(), title, campaign_id: column } }))
      this.#put(task)
      this.error = null
      return true
    } catch (err) {
      this.#fail(err)
      return false
    }
  }

  findCampaign(id: string): Campaign | undefined {
    return this.campaigns.find((c) => c.id === id)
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
      this.error = null
      await this.load()
      return updated
    } catch (err) {
      if (isConflict(err)) this.error = 'That campaign changed somewhere else. Showing the latest version.'
      else this.#fail(err)
      await this.load()
    }
  }

  findTask(id: string): Task | undefined {
    if (!this.board) return undefined
    return [this.board.inbox, ...this.board.campaigns.map((c) => c.tasks)].flat().find((t) => t.id === id)
  }

  async updateTask(task: Task, changes: Changes): Promise<Task | undefined> {
    try {
      const updated = await call(api.PATCH('/tasks/{id}', {
        params: { path: { id: task.id } },
        body: { version: task.version, ...changes },
      }))
      this.#put(updated)
      this.error = null
      for (const id of new Set([task.campaign_id, updated.campaign_id])) if (id) void this.#refreshCampaign(id)
      return updated
    } catch (err) {
      if (isConflict(err)) {
        this.error = 'That task changed somewhere else. Showing the latest version.'
      } else {
        this.#fail(err)
      }
      await this.load()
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
    this.#put({ ...task, ...changes } as Task)
    await this.updateTask(task, changes)
  }

  async #refreshCampaign(id: string): Promise<void> {
    try {
      const fresh = await call(api.GET('/campaigns/{id}', { params: { path: { id } } }))
      const at = this.board?.campaigns.findIndex((c) => c.id === id) ?? -1
      if (this.board && at !== -1) this.board.campaigns[at] = { ...fresh, tasks: this.board.campaigns[at].tasks }
    } catch {
      // the next full load catches up
    }
  }

  #put(task: Task): void {
    if (!this.board) return
    for (const list of [this.board.inbox, ...this.board.campaigns.map((c) => c.tasks)]) {
      const i = list.findIndex((t) => t.id === task.id)
      if (i !== -1) list.splice(i, 1)
    }
    const hidden = task.deleted_at !== null || task.status === 'dropped' || (task.status === 'done' && !this.includeDone)
    if (hidden) return
    const list = task.campaign_id === null
      ? this.board.inbox
      : this.board.campaigns.find((c) => c.id === task.campaign_id)?.tasks
    if (!list) return
    const at = list.findIndex((t) => t.position > task.position)
    list.splice(at === -1 ? list.length : at, 0, task)
  }

  #fail(err: unknown): void {
    const message = errorMessage(err)
    if (message === null) this.live.stop()
    else this.error = message
  }
}

export const boardState = new BoardState()
