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

  /** Board: lanes side by side. List: lanes stacked. */
  const view = new Choice('view.fronts', [
    { id: 'board', label: 'board' },
    { id: 'list', label: 'list' },
  ])

  const visible = $derived(
    sort.apply(frontsState.fronts.filter((f) => frontsState.includePaused || f.status === 'active')),
  )
  const activeCount = $derived(frontsState.fronts.filter((f) => f.status === 'active').length)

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
    <span class="muted count">{#if frontsState.loaded}{activeCount} active fronts{/if}</span>
    <button class={{ active: frontsState.includePaused }} onclick={() => (frontsState.includePaused = !frontsState.includePaused)}>show paused</button>
  </div>
</div>

{#if frontsState.error}
  <p class="error">
    {frontsState.error}
    <button onclick={() => (frontsState.error = null)} aria-label="dismiss">×</button>
  </p>
{/if}

{#if frontsState.loaded}
  <div class="fronts">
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
</style>
