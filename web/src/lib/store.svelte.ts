import { api, call, type Campaign, type Front, type Task } from './api'
import { errorMessage } from './session.svelte'

const POLL_MS = 4000
// beyond this many changed entities a full reload is cheaper than fetching each
const FULL_RELOAD_AT = 40

// every front, campaign and task, kept current from the /events feed; views derive from this
class Store {
  fronts = $state<Front[]>([])
  campaigns = $state<Campaign[]>([])
  tasks = $state<Task[]>([])
  loaded = $state(false)
  error = $state<string | null>(null)

  seq = 0
  #timer: ReturnType<typeof setInterval> | undefined
  #syncing = false
  #loading: Promise<void> | null = null

  front(id: string | null | undefined): Front | undefined {
    return id ? this.fronts.find((f) => f.id === id) : undefined
  }

  campaign(id: string | null | undefined): Campaign | undefined {
    return id ? this.campaigns.find((c) => c.id === id) : undefined
  }

  task(id: string | null | undefined): Task | undefined {
    return id ? this.tasks.find((t) => t.id === id) : undefined
  }

  load(): Promise<void> {
    this.#loading ??= this.#load().finally(() => (this.#loading = null))
    return this.#loading
  }

  async #load(): Promise<void> {
    try {
      // cursor first, so nothing between it and the snapshot is missed
      const cursor = (await call(api.GET('/events/cursor'))).last_seq
      const [fronts, campaigns, tasks] = await Promise.all([
        call(api.GET('/fronts')),
        call(api.GET('/campaigns')),
        call(api.GET('/tasks')),
      ])
      this.fronts = fronts
      this.campaigns = campaigns
      this.tasks = tasks
      this.seq = Math.max(this.seq, cursor)
      this.loaded = true
      this.error = null
    } catch (err) {
      this.error = errorMessage(err)
    }
  }

  start(): void {
    if (this.#timer) return
    this.#timer = setInterval(() => void this.sync(), POLL_MS)
  }

  stop(): void {
    clearInterval(this.#timer)
    this.#timer = undefined
  }

  /** applies changes since the last seen event; safe to call any time */
  async sync(): Promise<void> {
    if (!this.loaded || this.#syncing || document.hidden) return
    this.#syncing = true
    try {
      const events = await call(api.GET('/events', { params: { query: { after: this.seq, limit: 1000 } } }))
      if (events.length === 0) return
      const tasks = new Set<string>()
      const campaigns = new Set<string>()
      const fronts = new Set<string>()
      const campaignTasks = new Set<string>()
      for (const e of events) {
        if (e.front_id) fronts.add(e.front_id)
        if (e.campaign_id) campaigns.add(e.campaign_id)
        const moved = (e.data as { campaign_id?: unknown }).campaign_id
        if (Array.isArray(moved)) for (const id of moved) if (typeof id === 'string') campaigns.add(id)
        if (e.entity_type === 'task') tasks.add(e.entity_id)
        else if (e.entity_type === 'campaign') {
          campaigns.add(e.entity_id)
          // its tasks' derived fields follow its settings
          campaignTasks.add(e.entity_id)
        } else if (e.entity_type === 'front') fronts.add(e.entity_id)
      }
      for (const t of this.tasks) {
        if (!t.blocked_by.some((id) => tasks.has(id))) continue
        tasks.add(t.id)
        if (t.campaign_id) campaigns.add(t.campaign_id)
      }
      for (const c of this.campaigns) if (c.blocked_by.some((id) => tasks.has(id))) campaigns.add(c.id)
      const last = events[events.length - 1].seq
      if (events.length === 1000 || tasks.size + campaigns.size + fronts.size > FULL_RELOAD_AT) {
        await this.#load()
        return
      }
      await Promise.all([
        ...[...tasks].map((id) => this.#refetch('task', id)),
        ...[...campaigns].map((id) => this.#refetch('campaign', id)),
        ...[...fronts].map((id) => this.#refetch('front', id)),
        ...[...campaignTasks].map((id) => this.#refetchTasksOf(id)),
      ])
      this.seq = last
    } catch {
      // try again next tick
    } finally {
      this.#syncing = false
    }
  }

  async #refetch(kind: 'task' | 'campaign' | 'front', id: string): Promise<void> {
    try {
      if (kind === 'task') this.putTask(await call(api.GET('/tasks/{id}', { params: { path: { id } } })))
      else if (kind === 'campaign') this.putCampaign(await call(api.GET('/campaigns/{id}', { params: { path: { id } } })))
      else this.putFront(await call(api.GET('/fronts/{id}', { params: { path: { id } } })))
    } catch (err) {
      if ((err as { status?: number }).status !== 404) throw err
      this.#remove(kind, id)
    }
  }

  async #refetchTasksOf(campaignId: string): Promise<void> {
    const fresh = await call(api.GET('/tasks', { params: { query: { campaign_id: campaignId } } }))
    for (const t of fresh) this.putTask(t)
  }

  putTask(t: Task): void {
    if (t.deleted_at !== null) return this.#remove('task', t.id)
    const i = this.tasks.findIndex((x) => x.id === t.id)
    if (i === -1) this.tasks.push(t)
    else this.tasks[i] = t
  }

  putCampaign(c: Campaign): void {
    if (c.deleted_at !== null) return this.#remove('campaign', c.id)
    const i = this.campaigns.findIndex((x) => x.id === c.id)
    if (i === -1) this.campaigns.push(c)
    else this.campaigns[i] = c
  }

  putFront(f: Front): void {
    const i = this.fronts.findIndex((x) => x.id === f.id)
    if (i === -1) this.fronts.push(f)
    else this.fronts[i] = f
  }

  #remove(kind: 'task' | 'campaign' | 'front', id: string): void {
    if (kind === 'task') this.tasks = this.tasks.filter((t) => t.id !== id)
    else if (kind === 'campaign') {
      this.campaigns = this.campaigns.filter((c) => c.id !== id)
      this.tasks = this.tasks.filter((t) => t.campaign_id !== id)
    } else this.fronts = this.fronts.filter((f) => f.id !== id)
  }
}

export const store = new Store()
