<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call } from '../lib/api'
  import { Autosave, watchChanges } from '../lib/autosave.svelte'
  import { errorMessage, isConflict } from '../lib/session.svelte'
  import { fraction, historyLabel, progressText, type Counter } from '../lib/counters'
  import { refreshAll } from '../lib/refresh'
  import { undoState } from '../lib/undo.svelte'
  import Modal from './Modal.svelte'

  type CounterPatch = components['schemas']['CounterPatch']
  type Fields = { name: string; target: number | null; period: Counter['period'] }

  let { counter, onClose }: { counter: Counter; onClose: () => void } = $props()

  // svelte-ignore state_referenced_locally
  const start = { ...counter }
  let name = $state(start.name)
  let targetText = $state(start.target != null ? String(start.target) : '')
  let period = $state<Counter['period']>(start.period)
  // svelte-ignore state_referenced_locally
  let base = $state<Counter>(counter)
  let error = $state<string | null>(null)
  let deleted = false

  const periods: { id: Counter['period']; label: string }[] = [
    { id: 'total', label: 'total' },
    { id: 'year', label: 'per year' },
    { id: 'month', label: 'per month' },
  ]

  const target = $derived.by(() => {
    const t = targetText.trim()
    if (!t) return null
    const n = Number(t)
    return Number.isFinite(n) && n > 0 ? n : undefined
  })

  // svelte-ignore state_referenced_locally
  let saved: Fields = { name: start.name, target: start.target, period: start.period }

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
    if (target === undefined) return 'Target must be a number above 0, or empty.'
    const now: Fields = { name: name.trim() || saved.name, target, period }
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
  watchChanges(() => JSON.stringify([name, targetText, period]), () => autosave.schedule())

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
    <span class="label">target</span>
    <input class={['num', { invalid: target === undefined }]} bind:value={targetText} inputmode="decimal" placeholder="none" aria-label="Target" />
  </div>

  <div class="row">
    <span class="label">counts</span>
    <div class="options">
      {#each periods as p (p.id)}
        <button type="button" class={{ active: period === p.id }} onclick={() => (period = p.id)}>{p.label}</button>
      {/each}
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
          <li><span class="muted">{historyLabel(h.period)}</span> {h.total} {base.name}</li>
        {/each}
      </ul>
    </div>
  {/if}
</Modal>

<style>
  .num { width: 6rem; border-bottom: 1px solid var(--fg); padding: 0.2rem 0; }
  .num.invalid { border-bottom-color: var(--danger); }
  .progress { display: flex; flex-direction: column; gap: 0.35rem; flex: 1; min-width: 0; font-variant-numeric: tabular-nums; }
  .bar { height: 3px; background: var(--border); display: block; }
  .fill { display: block; height: 100%; background: var(--fg); }
  .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.2rem; font-variant-numeric: tabular-nums; }
</style>
