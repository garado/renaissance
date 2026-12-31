<script lang="ts">
  import { api, call } from '../lib/api'
  import { errorMessage } from '../lib/session.svelte'
  import { today } from '../lib/dates'
  import { targetLabel, recentCount, recentTarget, type Habit } from '../lib/habits'
  import { ulid } from '../lib/ulid'
  import HabitDays from './HabitDays.svelte'

  let { campaignId, onOpen, adding = $bindable(false), count = $bindable() }: {
    count?: number
    campaignId: string
    onOpen: (habit: Habit) => void
    adding?: boolean
  } = $props()

  const now = today()
  let habits = $state<Habit[] | null>(null)
  let error = $state<string | null>(null)
  let draft = $state('')

  const shown = $derived((habits ?? []).filter((h) => h.status !== 'archived'))

  async function load() {
    try {
      habits = await call(api.GET('/habits', { params: { query: { campaign_id: campaignId } } }))
    } catch (err) {
      error = errorMessage(err)
    }
  }

  $effect(() => {
    void load()
  })

  function replace(h: Habit) {
    habits = (habits ?? []).map((x) => (x.id === h.id ? h : x))
    error = null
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
      const h = await call(api.POST('/habits', { body: { id: ulid(), campaign_id: campaignId, name } }))
      habits = [...(habits ?? []), h]
      error = null
    } catch (err) {
      draft = name
      error = errorMessage(err)
    }
  }

  $effect(() => {
    if (habits) count = habits.filter((h) => h.status === 'active').length
  })
</script>

<section>
  {#if error}<p class="error">{error}</p>{/if}
  {#if habits}
    {#if shown.length === 0 && !adding}<p class="muted">No habits added</p>{/if}
    <ul>
      {#each shown as h (h.id)}
        <li class={{ paused: h.status === 'paused' }}>
          <button type="button" class="name" onclick={() => onOpen(h)}>{h.name}</button>
          <span class="meta">
            {#if h.status === 'paused'}
              <span class="muted">paused</span>
            {:else}
              <span class="muted count">{recentCount(h, now)}/{recentTarget(h, now)} last 7 days</span>
            {/if}
            <HabitDays habit={h} onChange={replace} onError={(m) => (error = m)} />
          </span>
          <span class="muted target">{targetLabel(h.per_week)}</span>
        </li>
      {/each}
    </ul>
    {#if adding}
      <input
        class="add"
        bind:value={draft}
        onkeydown={add}
        onblur={() => { if (!draft.trim()) adding = false }}
        placeholder="habit, e.g. skincare"
        aria-label="New habit"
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
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.6rem; }
  li { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 1rem; align-items: baseline; }
  .name { text-align: left; overflow-wrap: anywhere; }
  .name:hover { color: var(--muted); }
  .paused .name { color: var(--muted); }
  .meta { display: inline-flex; gap: 0.75rem; align-items: center; justify-self: end; }
  .count, .target { font-size: 0.72rem; font-variant-numeric: tabular-nums; }
  .target { grid-column: 1; }
  .add { padding: 0.2rem 0; border-bottom: 1px solid transparent; }
  .add:focus { border-bottom-color: var(--fg); }
</style>
