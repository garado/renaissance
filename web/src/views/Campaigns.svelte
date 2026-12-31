<script lang="ts">
  import type { Board, Campaign, Task } from '../lib/api'
  import { jumpRows, usePageKeys } from '../lib/page-keys.svelte'
  import { fillHeight } from '../lib/fill-height'
  import { boardState } from '../lib/board.svelte'
  import CampaignSheet from '../components/CampaignSheet.svelte'
  import { sheetCollapsed } from '../lib/collapsed.svelte'
  import CampaignColumn from '../components/CampaignColumn.svelte'
  import CampaignModal from '../components/CampaignModal.svelte'
  import TaskModal from '../components/TaskModal.svelte'
  import ChoiceControl from '../components/ChoiceControl.svelte'
  import { Choice, usePageView } from '../lib/choice.svelte'
  import { flipAll, Toggle } from '../lib/toggle.svelte'
  import ToggleControl from '../components/ToggleControl.svelte'
  import { byRecent, byText, Sort } from '../lib/sort.svelte'
  import { byDueThenPriority, byPriority } from '../lib/priority'
  import { sortKey } from '../lib/fuzzy'

  type BoardCampaign = Board['campaigns'][number]

  const lastActivity = (c: BoardCampaign) =>
    c.tasks.reduce((latest, t) => (t.updated_at > latest ? t.updated_at : latest), c.updated_at)

  const sort = new Sort<BoardCampaign>('campaigns', [
    byText((c) => c.name),
    byRecent((c) => c.created_at, 'newest', 'newest'),
    byRecent(lastActivity, 'last updated', 'updated'),
    byPriority((c) => c.priority),
    { id: 'front', label: 'front', compare: (a, b) => boardState.frontName(a.front_id).localeCompare(boardState.frontName(b.front_id)) },
    { id: 'due', label: 'due', compare: (a, b) => (a.due_on ? sortKey(a.due_on) : '9999').localeCompare(b.due_on ? sortKey(b.due_on) : '9999') },
  ], 'updated')

  const view = new Choice('view.campaigns', [
    { id: 'board', label: 'board' },
    { id: 'sheets', label: 'sheets' },
  ])
  usePageView(view)

  const showDormant = new Toggle('show.campaigns.dormant', 'dormant', { initial: true })
  const shownTasks = (tasks: Task[]) =>
    (showDormant.on ? [...tasks] : tasks.filter((t) => t.deferred_until === null && !t.blocked))
      .sort((a, b) => byDueThenPriority({ due_on: a.effective_due, priority: a.effective_priority }, { due_on: b.effective_due, priority: b.effective_priority }))

  const filtered = $derived(
    boardState.board ? boardState.board.campaigns.filter((c) => showDormant.on || !c.dormant) : [],
  )
  const campaigns = $derived(sort.apply(filtered))

  const groupKeys = $derived([...filtered.map((c) => c.id), 'inbox'])
  const shown = [boardState.showDone, showDormant]
  const allCollapsed = $derived(groupKeys.every((k) => sheetCollapsed.has(k)))
  const toggleAll = () => sheetCollapsed.set(allCollapsed ? [] : groupKeys)
  usePageKeys({
    jump: (dir) => { if (view.current === 'sheets') jumpRows(dir, document.querySelector<HTMLElement>('[data-sheet]')) },
    toggleAll: () => { if (view.current === 'sheets') toggleAll() },
    showAll: () => flipAll(shown),
  })

  let editing = $state<Task | null>(null)
  let editingCampaign = $state<Campaign | null>(null)

  $effect(() => {
    void boardState.load()
    boardState.live.start()
    return () => boardState.live.stop()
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
    <span class="muted count">
      {#if boardState.board}
        {filtered.length < boardState.board.campaigns.length ? `${filtered.length} of ` : ''}{boardState.board.campaigns.length} campaigns
      {/if}
    </span>
  </div>
</div>

{#if boardState.error}
  <p class="error">
    {boardState.error}
    <button onclick={() => (boardState.error = null)} aria-label="dismiss">×</button>
  </p>
{/if}

{#if boardState.board && view.current === 'sheets'}
  <CampaignSheet
    campaigns={filtered}
    inbox={boardState.board.inbox}
    showInbox={showDormant.on || boardState.board.inbox.length > 0}
    {lastActivity}
    onOpenTask={(t) => (editing = t)}
    onOpenCampaign={(c) => (editingCampaign = boardState.findCampaign(c.id) ?? c)}
  />
{:else if boardState.board}
  <div class="columns" data-board {@attach fillHeight()}>
    <div class="track" data-board-track>
      {#if showDormant.on || boardState.board.inbox.length > 0}
        <CampaignColumn column={null} title="inbox" tasks={shownTasks(boardState.board.inbox)} onOpen={(t) => (editing = t)} />
      {/if}
      {#each campaigns as campaign (campaign.id)}
        <CampaignColumn
          column={campaign.id}
          title={campaign.name}
          {campaign}
          tasks={shownTasks(campaign.tasks)}
          onOpen={(t) => (editing = t)}
          onEditCampaign={() => (editingCampaign = boardState.findCampaign(campaign.id) ?? campaign)}
        />
      {/each}
    </div>
  </div>
{:else if !boardState.error}
  <p class="muted">loading…</p>
{/if}

{#if editing}
  <TaskModal task={editing} onClose={() => (editing = null)} />
{/if}
{#if editingCampaign}
  <CampaignModal campaign={editingCampaign} editor={boardState} onClose={() => (editingCampaign = null)} />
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
    margin: 0 0 1.5rem;
    display: flex;
    gap: 0.75rem;
  }

  .columns {
    flex: 1;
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
