<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call } from '../lib/api'
  import { Autosave, watchChanges } from '../lib/autosave.svelte'
  import { errorMessage, isConflict } from '../lib/session.svelte'
  import { addDays, shortDate, today } from '../lib/dates'
  import { tip } from '../lib/tooltip.svelte'
  import { mondayOf, recentCount, recentTarget, weekTarget, type Habit } from '../lib/habits'
  import { refreshAll } from '../lib/refresh'
  import { undoState } from '../lib/undo.svelte'
  import Modal from './Modal.svelte'
  import HabitDays from './HabitDays.svelte'

  type HabitPatch = components['schemas']['HabitPatch']
  type Fields = { name: string; per_week: number; status: Habit['status'] }

  let { habit, onClose }: { habit: Habit; onClose: () => void } = $props()

  const now = today()
  // svelte-ignore state_referenced_locally
  const start = { ...habit }
  let name = $state(start.name)
  let perWeek = $state(start.per_week)
  let status = $state<Habit['status']>(start.status)
  // svelte-ignore state_referenced_locally
  let base = $state<Habit>(habit)
  let error = $state<string | null>(null)
  let deleted = false

  const statuses: Habit['status'][] = ['active', 'paused', 'archived']

  // done count for each of the last 8 weeks, oldest first
  const weeks = $derived(
    Array.from({ length: 8 }, (_, i) => {
      const monday = addDays(mondayOf(now), (i - 7) * 7)
      const sunday = addDays(monday, 6)
      return { monday, done: base.checks.filter((d) => d >= monday && d <= sunday).length, target: weekTarget(base, monday) }
    }),
  )

  // svelte-ignore state_referenced_locally
  let saved: Fields = { name: start.name, per_week: start.per_week, status: start.status }

  async function send(changes: Omit<HabitPatch, 'version'>): Promise<Habit> {
    const patch = (version: number) => call(api.PATCH('/habits/{id}', { params: { path: { id: base.id } }, body: { version, ...changes } }))
    try {
      return await patch(base.version)
    } catch (err) {
      const latest = (err as { body?: { error?: { details?: { current?: Habit } } } }).body?.error?.details?.current
      if (!isConflict(err) || !latest) throw err
      return patch(latest.version)
    }
  }

  async function persist(): Promise<string | null | undefined> {
    if (deleted) return undefined
    const now: Fields = { name: name.trim() || saved.name, per_week: perWeek, status }
    const changes = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== saved[k as keyof Fields]))
    if (Object.keys(changes).length === 0) return undefined
    try {
      base = await send(changes)
      saved = { ...saved, ...changes }
      return null
    } catch (err) {
      return errorMessage(err) ?? 'Could not save.'
    }
  }

  const autosave = new Autosave(persist)
  watchChanges(() => JSON.stringify([name, perWeek, status]), () => autosave.schedule())

  async function remove() {
    await autosave.flush()
    deleted = true
    try {
      const gone = await send({ deleted: true })
      onClose()
      refreshAll()
      undoState.offer(`Deleted the habit "${gone.name}"`, async () => {
        await call(api.PATCH('/habits/{id}', { params: { path: { id: gone.id } }, body: { version: gone.version, deleted: false } }))
        refreshAll()
      })
    } catch (err) {
      deleted = false
      error = errorMessage(err) ?? 'Could not delete.'
    }
  }
</script>

<Modal label="Edit habit" {onClose} {autosave} onDelete={remove} {error}>
  <div class="heading">
    <span class="label">habit</span>
    <input class="field title" bind:value={name} aria-label="Name" />
  </div>

  <div class="row">
    <span class="label">target</span>
    <div class="options">
      {#each [1, 2, 3, 4, 5, 6, 7] as n (n)}
        <button type="button" class={{ active: perWeek === n }} onclick={() => (perWeek = n)}>{n === 7 ? 'daily' : n}</button>
      {/each}
    </div>
  </div>
  {#if perWeek < 7}<p class="muted hint">{perWeek}× a week</p>{/if}

  <div class="row">
    <span class="label">status</span>
    <div class="options">
      {#each statuses as s (s)}
        <button type="button" class={{ active: status === s }} onclick={() => (status = s)}>{s}</button>
      {/each}
    </div>
  </div>

  <div class="row">
    <span class="label">last 7 days</span>
    <span class="line">
      <HabitDays habit={base} onChange={(h) => (base = h)} onError={(m) => (error = m)} />
      <span class="muted small">{recentCount(base, now)}/{recentTarget(base, now)} last 7 days</span>
    </span>
  </div>

  <div class="row">
    <span class="label">8 weeks</span>
    <span class="weeks">
      {#each weeks as w (w.monday)}
        <span class={['week', { met: w.done >= w.target }]} {@attach tip(`week of ${shortDate(w.monday)}: ${w.done}/${w.target}`)}>
          <span class="bar" style:height="{w.target === 0 ? 100 : Math.min(1, w.done / w.target) * 100}%"></span>
        </span>
      {/each}
    </span>
  </div>
</Modal>

<style>
  .hint { margin: -0.6rem 0 0 8rem; font-size: 0.8rem; }
  .line { display: inline-flex; gap: 0.75rem; align-items: center; }
  .small { font-size: 0.8rem; font-variant-numeric: tabular-nums; }
  .weeks { display: inline-flex; gap: 0.3rem; align-items: flex-end; height: 1.6rem; }
  .week { width: 0.6rem; height: 100%; display: flex; align-items: flex-end; border-bottom: 1px solid var(--border-strong); }
  .bar { width: 100%; background: var(--muted); }
  .week.met .bar { background: var(--fg); }
</style>
