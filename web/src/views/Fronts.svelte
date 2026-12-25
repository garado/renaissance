<script lang="ts">
  import type { Campaign, Front } from '../lib/api'
  import { frontsState } from '../lib/fronts.svelte'
  import { byOldest, byRecent, byText, Sort } from '../lib/sort.svelte'
  import { Choice } from '../lib/choice.svelte'
  import CampaignModal from '../components/CampaignModal.svelte'
  import FrontBoard from '../components/FrontBoard.svelte'
  import FrontModal from '../components/FrontModal.svelte'
  import ChoiceControl from '../components/ChoiceControl.svelte'

  const sort = new Sort<Front>('fronts', [
    byText((f) => f.name),
    byRecent((f) => f.last_touched_at, 'last touched', 'touched'),
    byOldest((f) => f.last_touched_at, 'stalest', 'stalest'),
  ], 'touched')

  /** Board: one kanban column per front. List: fronts stacked, lanes side by side. */
  const view = new Choice('view.fronts', [
    { id: 'board', label: 'board' },
    { id: 'list', label: 'list' },
  ])

  const visible = $derived(
    sort.apply(frontsState.fronts),
  )

  let editingFront = $state<Front | null>(null)
  let editingCampaign = $state<Campaign | null>(null)

  $effect(() => {
    void frontsState.load()
    frontsState.live.start()
    return () => frontsState.live.stop()
  })
</script>

<div class="bar">
  <div class="controls">
    <ChoiceControl label="view" choice={view} />
    <ChoiceControl label="sort" choice={sort} />
  </div>
  <div class="controls">
    <span class="muted count">{#if frontsState.loaded}{frontsState.fronts.length} fronts{/if}</span>
  </div>
</div>

{#if frontsState.error}
  <p class="error">
    {frontsState.error}
    <button onclick={() => (frontsState.error = null)} aria-label="dismiss">×</button>
  </p>
{/if}

{#if frontsState.loaded}
  <div class={['fronts', view.current]}>
    {#each visible as front (front.id)}
      <FrontBoard {front} layout={view.current} onEditFront={() => (editingFront = front)} onEditCampaign={(c) => (editingCampaign = c)} />
    {/each}
  </div>
{:else if !frontsState.error}
  <p class="muted">loading…</p>
{/if}

{#if editingFront}
  <FrontModal front={editingFront} onClose={() => (editingFront = null)} />
{/if}
{#if editingCampaign}
  <CampaignModal campaign={editingCampaign} editor={frontsState} onClose={() => (editingCampaign = null)} />
{/if}

<style>
  .bar {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 1rem;
  }
  .controls {
    display: flex;
    align-items: baseline;
    gap: 2rem;
    flex-wrap: wrap;
  }
  .count { font-variant-numeric: tabular-nums; }

  .error {
    color: var(--danger);
    margin: 0 0 1rem;
    display: flex;
    gap: 0.75rem;
  }

  .fronts {
    display: flex;
    flex-direction: column;
    gap: 2rem;
    padding-bottom: 2rem;
  }
  /* Board view: fronts side by side, scrolling sideways, like the campaigns board. */
  .fronts.board {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 17rem;
    justify-content: start;
    align-items: start;
    gap: 1.75rem;
    overflow-x: auto;
    padding-bottom: 1.5rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
</style>
