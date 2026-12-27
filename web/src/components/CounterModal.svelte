<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call } from '../lib/api'
  import { Autosave, watchChanges } from '../lib/autosave.svelte'
  import { errorMessage, isConflict } from '../lib/session.svelte'
  import { formatDuration, parseDuration } from '../lib/dates'
  import { fraction, historyLabel, progressText, valueText, type Counter } from '../lib/counters'
  import { refreshAll } from '../lib/refresh'
  import { undoState } from '../lib/undo.svelte'
  import { tip } from '../lib/tooltip.svelte'
  import Modal from './Modal.svelte'

  type CounterPatch = components['schemas']['CounterPatch']
  type Fields = {
    name: string
    measure: Counter['measure']
    target: number | null
    period: Counter['period']
    window_days: number | null
  }

  let { counter, onClose }: { counter: Counter; onClose: () => void } = $props()

  // svelte-ignore state_referenced_locally
  const start = { ...counter }
  let name = $state(start.name)
  let measure = $state<Counter['measure']>(start.measure)
  let targetText = $state(start.target == null ? '' : start.measure === 'time' ? formatDuration(start.target) : String(start.target))
  let period = $state<Counter['period']>(start.period)
  let daysText = $state(String(start.window_days ?? 14))
  // svelte-ignore state_referenced_locally
  let base = $state<Counter>(counter)
  let error = $state<string | null>(null)
  let deleted = false

  const periods: { id: Counter['period']; label: string }[] = [
    { id: 'total', label: 'total' },
    { id: 'week', label: 'per week' },
    { id: 'month', label: 'per month' },
    { id: 'year', label: 'per year' },
    { id: 'rolling', label: 'last' },
  ]

  // minutes for time counters
  const target = $derived.by(() => {
    const t = targetText.trim()
    if (!t) return null
    if (measure === 'time') return parseDuration(t) ?? undefined
    const n = Number(t)
    return Number.isFinite(n) && n > 0 ? n : undefined
  })

  const windowDays = $derived.by(() => {
    if (period !== 'rolling') return null
    const n = Number(daysText.trim())
    return Number.isInteger(n) && n >= 1 && n <= 365 ? n : undefined
  })

  // svelte-ignore state_referenced_locally
  let saved: Fields = { name: start.name, measure: start.measure, target: start.target, period: start.period, window_days: start.window_days }

  async function send(changes: Omit<CounterPatch, 'version'>): Promise<Counter> {
    const patch = (version: number) => call(api.PATCH('/counters/{id}', { params: { path: { id: base.id } }, body: { version, ...changes } }))
    try {
      return await patch(base.version)
    } catch (err) {
      const latest = (err as { body?: { error?: { details?: { current?: Counter } } } }).body?.error?.details?.current
      if (!isConflict(err) || !latest) throw err
      return patch(latest.version)
    }
  }

  async function persist(): Promise<string | null | undefined> {
    if (deleted) return undefined
    if (target === undefined) return measure === 'time' ? 'Target not understood. Try 2h, 90m or 1h 30m.' : 'Target must be a number above 0, or empty.'
    if (windowDays === undefined) return 'Days must be a whole number from 1 to 365.'
    const now: Fields = { name: name.trim() || saved.name, measure, target, period, window_days: windowDays }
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
  watchChanges(() => JSON.stringify([name, measure, targetText, period, daysText]), () => autosave.schedule())

  async function remove() {
    await autosave.flush()
    deleted = true
    try {
      const gone = await send({ deleted: true })
      onClose()
      refreshAll()
      undoState.offer(`Deleted the counter "${gone.name}"`, async () => {
        await call(api.PATCH('/counters/{id}', { params: { path: { id: gone.id } }, body: { version: gone.version, deleted: false } }))
        refreshAll()
      })
    } catch (err) {
      deleted = false
      error = errorMessage(err) ?? 'Could not delete.'
    }
  }
</script>

<Modal label="Edit counter" {onClose} {autosave} onDelete={remove} {error}>
  <div class="heading">
    <span class="label">counter</span>
    <input class="field title" bind:value={name} aria-label="What is counted" />
  </div>

  <div class="row">
    <span class="label">measures</span>
    <div class="options">
      <button type="button" class={{ active: measure === 'count' }} onclick={() => (measure = 'count')} {@attach tip('logs add an amount, like +1 book')}>count</button>
      <button type="button" class={{ active: measure === 'time' }} onclick={() => (measure = 'time')} {@attach tip("adds up the time of all this campaign's logs")}>time</button>
    </div>
  </div>

  <div class="row">
    <span class="label">target</span>
    <input
      class={['num', { invalid: target === undefined }]}
      bind:value={targetText}
      inputmode={measure === 'time' ? 'text' : 'decimal'}
      placeholder={measure === 'time' ? 'e.g. 2h' : 'none'}
      aria-label="Target"
    />
  </div>

  <div class="row">
    <span class="label">counts</span>
    <div class="periods">
      <div class="options">
        {#each periods as p (p.id)}
          <button type="button" class={{ active: period === p.id }} onclick={() => (period = p.id)}>{p.label}</button>
        {/each}
      </div>
      {#if period === 'rolling'}
        <span class="days">
          <input class={['num', 'short', { invalid: windowDays === undefined }]} bind:value={daysText} inputmode="numeric" aria-label="Days" />
          <span class="muted">days</span>
        </span>
      {/if}
    </div>
  </div>

  <div class="row">
    <span class="label">progress</span>
    <div class="progress">
      <span>{progressText(base)}</span>
      {#if fraction(base) !== null}
        <span class="bar" aria-hidden="true"><span class="fill" style:width="{fraction(base)! * 100}%"></span></span>
      {/if}
    </div>
  </div>

  {#if base.history.length > 0}
    <div class="row">
      <span class="label">before</span>
      <ul class="history">
        {#each base.history as h (h.period)}
          <li><span class="muted">{historyLabel(h.period)}</span> {valueText(base, h.total)}{base.measure === 'count' ? ` ${base.name}` : ''}</li>
        {/each}
      </ul>
    </div>
  {/if}
</Modal>

<style>
  .num { width: 6rem; border-bottom: 1px solid var(--fg); padding: 0.2rem 0; }
  .num.short { width: 3rem; }
  .num.invalid { border-bottom-color: var(--danger); }
  .periods { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.5rem 0.75rem; }
  .days { display: inline-flex; align-items: baseline; gap: 0.4rem; }
  .progress { display: flex; flex-direction: column; gap: 0.35rem; flex: 1; min-width: 0; font-variant-numeric: tabular-nums; }
  .bar { height: 3px; background: var(--border); display: block; }
  .fill { display: block; height: 100%; background: var(--fg); }
  .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.2rem; font-variant-numeric: tabular-nums; }
</style>
