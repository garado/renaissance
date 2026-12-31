<script lang="ts">
  import { api, call } from '../lib/api'
  import { errorMessage } from '../lib/session.svelte'
  import { fraction, progressText, type Counter } from '../lib/counters'
  import { ulid } from '../lib/ulid'
  import { tip } from '../lib/tooltip.svelte'
  import { timerState } from '../lib/timer.svelte'

  let { campaignId, onOpen, onLog, adding = $bindable(false), count = $bindable() }: {
    count?: number
    campaignId: string
    onOpen: (counter: Counter) => void
    onLog: (counter: Counter) => void
    adding?: boolean
  } = $props()

  let counters = $state<Counter[] | null>(null)
  let error = $state<string | null>(null)
  let draft = $state('')
  let busy = $state(false)

  async function load() {
    try {
      counters = await call(api.GET('/counters', { params: { query: { campaign_id: campaignId } } }))
      error = null
    } catch (err) {
      error = errorMessage(err)
    }
  }

  $effect(() => {
    void load()
  })

  async function plusOne(c: Counter) {
    if (busy) return
    busy = true
    try {
      await call(api.POST('/work-logs', { body: { id: ulid(), campaign_id: campaignId, counter_id: c.id, amount: 1 } }))
      await load()
    } catch (err) {
      error = errorMessage(err)
    } finally {
      busy = false
    }
  }

  async function add(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      ;(e.currentTarget as HTMLInputElement).blur()
      return
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    const name = draft.trim()
    if (!name) return
    draft = ''
    try {
      const c = await call(api.POST('/counters', { body: { id: ulid(), campaign_id: campaignId, name } }))
      counters = [...(counters ?? []), c]
      error = null
      onOpen(c)
    } catch (err) {
      draft = name
      error = errorMessage(err)
    }
  }

  $effect(() => {
    if (counters) count = counters.length
  })
</script>

<section>
  {#if error}<p class="error">{error}</p>{/if}
  {#if counters}
    {#if counters.length === 0 && !adding}<p class="muted">No counters added</p>{/if}
    <ul>
      {#each counters as c (c.id)}
        <li>
          <div class="top">
            <button type="button" class="name" onclick={() => onOpen(c)}>{progressText(c)}</button>
            <span class="actions">
              {#if c.measure === 'time'}
                <button type="button" class="muted" onclick={() => timerState.startCampaign(campaignId)} disabled={timerState.busy} {@attach tip('start the timer on this campaign')}>▶ start</button>
              {:else}
                <button type="button" class="muted" onclick={() => plusOne(c)} disabled={busy} {@attach tip(`count one ${c.name}`)}>+1</button>
                <button type="button" class="muted" onclick={() => onLog(c)} {@attach tip('count with a note')}>+ note</button>
              {/if}
            </span>
          </div>
          {#if fraction(c) !== null}
            <span class="bar" aria-hidden="true"><span class="fill" style:width="{fraction(c)! * 100}%"></span></span>
          {/if}
        </li>
      {/each}
    </ul>
    {#if adding}
      <input
        class="add"
        bind:value={draft}
        onkeydown={add}
        onblur={() => { if (!draft.trim()) adding = false }}
        placeholder="what you count, e.g. books"
        aria-label="New counter"
        {@attach (el) => el.focus()}
      />
    {/if}
  {:else if !error}
    <p class="muted">loading…</p>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 0.5rem; min-width: 0; }
  p { margin: 0; }
  .error { color: var(--danger); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.8rem; }
  li { display: flex; flex-direction: column; gap: 0.3rem; }
  .top { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
  .name { text-align: left; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .name:hover { color: var(--muted); }
  .actions { display: inline-flex; gap: 0.9rem; flex: none; font-size: 0.85rem; }
  .actions button:hover { color: var(--fg); }
  .bar { height: 3px; background: var(--border); display: block; }
  .fill { display: block; height: 100%; background: var(--fg); }
  .add { padding: 0.2rem 0; border-bottom: 1px solid transparent; }
  .add:focus { border-bottom-color: var(--fg); }
</style>
