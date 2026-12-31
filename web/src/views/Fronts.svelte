<script lang="ts">
  import type { Campaign, Front } from '../lib/api'
  import { jumpRows, usePageKeys } from '../lib/page-keys.svelte'
  import { fillHeight } from '../lib/fill-height'
  import { frontsState } from '../lib/fronts.svelte'
  import { byOldest, byText, Sort } from '../lib/sort.svelte'
  import { Choice, usePageView } from '../lib/choice.svelte'
  import CampaignModal from '../components/CampaignModal.svelte'
  import FrontBoard from '../components/FrontBoard.svelte'
  import FrontSheet from '../components/FrontSheet.svelte'
  import { frontSheetCollapsed } from '../lib/collapsed.svelte'
  import FrontModal from '../components/FrontModal.svelte'
  import ChoiceControl from '../components/ChoiceControl.svelte'
  import { flipAll } from '../lib/toggle.svelte'
  import ToggleControl from '../components/ToggleControl.svelte'

  const sort = new Sort<Front>('fronts', [
    byText((f) => f.name),
    byOldest((f) => f.last_touched_at, 'updated', 'touched'),
  ], 'az', { directional: true, fallback: 'az' })

  const view = new Choice('view.fronts', [
    { id: 'board', label: 'board' },
    { id: 'sheets', label: 'sheets' },
  ])
  usePageView(view)

  const visible = $derived(
    sort.apply(frontsState.fronts),
  )
  const shown = [frontsState.showLane.next, frontsState.showLane.someday, frontsState.showLane.done, frontsState.showDormant]
  const allCollapsed = $derived(frontsState.fronts.every((f) => frontSheetCollapsed.has(f.id)))
  const toggleAll = () => frontSheetCollapsed.set(allCollapsed ? [] : frontsState.fronts.map((f) => f.id))
  usePageKeys({
    jump: (dir) => { if (view.current === 'sheets') jumpRows(dir, document.querySelector<HTMLElement>('[data-sheet]')) },
    toggleAll: () => { if (view.current === 'sheets') toggleAll() },
    showAll: () => flipAll(shown),
  })

  let editingFront = $state<Front | null>(null)
  let editingCampaign = $state<Campaign | null>(null)

  let adding = $state(false)
  let draft = $state('')

  async function addFront(e: SubmitEvent) {
    e.preventDefault()
    const name = draft.trim()
    if (!name) return
    if (await frontsState.createFront(name)) {
      draft = ''
      adding = false
    }
  }

  $effect(() => {
    void frontsState.load()
    frontsState.live.start()
    return () => frontsState.live.stop()
  })
</script>

<div class="bar">
  <div class="controls">
    <ChoiceControl label="view" choice={view} />
    {#if view.current === 'board'}<ChoiceControl label="sort" choice={sort} />{/if}
    <ToggleControl label="show" toggles={shown} />
    {#if view.current === 'sheets'}
      <button onclick={toggleAll}>{allCollapsed ? 'expand all' : 'collapse all'}</button>
    {/if}
  </div>
  <div class="controls">
    <span class="muted count">{#if frontsState.loaded}{frontsState.fronts.length} fronts{/if}</span>
    {#if adding}
      <form onsubmit={addFront}>
        <input
          class="new-front"
          bind:value={draft}
          placeholder="front name"
          aria-label="New front name"
          {@attach (el) => el.focus()}
          onkeydown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
          onblur={() => {
            if (!draft.trim()) adding = false
          }}
        />
      </form>
    {:else}
      <button onclick={() => (adding = true)}>+ front</button>
    {/if}
  </div>
</div>

{#if frontsState.error}
  <p class="error">
    {frontsState.error}
    <button onclick={() => (frontsState.error = null)} aria-label="dismiss">×</button>
  </p>
{/if}

{#if frontsState.loaded && view.current === 'sheets'}
  <FrontSheet fronts={frontsState.fronts} onEditFront={(f) => (editingFront = f)} onEditCampaign={(c) => (editingCampaign = c)} />
{:else if frontsState.loaded}
  <div class="fronts" data-board {@attach fillHeight()}>
    <div class="track" data-board-track>
      {#each visible as front (front.id)}
        <FrontBoard {front} onEditFront={() => (editingFront = front)} onEditCampaign={(c) => (editingCampaign = c)} />
      {/each}
    </div>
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
  .new-front { border-bottom: 1px solid var(--fg); padding: 0; width: 10rem; }

  .error {
    color: var(--danger);
    margin: 0 0 1rem;
    display: flex;
    gap: 0.75rem;
  }

  .fronts {
    overflow-x: auto;
    overflow-y: hidden;
    padding-bottom: 0.5rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
  /* scrolls up/down with no scrollbar; the outer box scrolls sideways */
  .track {
    height: 100%;
    width: max-content;
    overflow-y: auto;
    scrollbar-width: none;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 17rem;
    justify-content: start;
    align-items: start;
    gap: 1.75rem;
  }
  .track::-webkit-scrollbar { display: none; }
</style>
