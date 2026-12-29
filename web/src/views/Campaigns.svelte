<script lang="ts">
  import type { Board, Campaign, Task } from '../lib/api'
  import { isDeferred } from '../lib/fuzzy'
  import { today } from '../lib/dates'
  import { isDormant } from '../lib/dormant'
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
  import { Toggle } from '../lib/toggle.svelte'
  import ToggleControl from '../components/ToggleControl.svelte'
  import { byRecent, byText, Sort } from '../lib/sort.svelte'
  import { byDueThenPriority, effectiveDue, effectivePriority, byPriority } from '../lib/priority'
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
  const shownTasks = (tasks: Task[], campaign: Campaign | null = null) =>
    (showDormant.on ? [...tasks] : tasks.filter((t) => !isDeferred(t, today())))
      .map((t) => ({ t, key: { due_on: effectiveDue(t, campaign), priority: effectivePriority(t, campaign) } }))
      .sort((a, b) => byDueThenPriority(a.key, b.key))
      .map((x) => x.t)
  const dormant = (c: Campaign & { tasks: { status: string; scheduled_on: string | null }[] }) =>
    isDormant(c, c.tasks.filter((t) => (t.status === 'todo' || t.status === 'started') && !isDeferred(t, today())).length)

  const filtered = $derived(
    boardState.board ? boardState.board.campaigns.filter((c) => showDormant.on || !dormant(c)) : [],
  )
  const campaigns = $derived(sort.apply(filtered))

  const groupKeys = $derived([...filtered.map((c) => c.id), 'inbox'])
  const allCollapsed = $derived(groupKeys.every((k) => sheetCollapsed.has(k)))
  const toggleAll = () => sheetCollapsed.set(allCollapsed ? [] : groupKeys)
  usePageKeys({
    jump: (dir) => { if (view.current === 'sheets') jumpRows(dir, document.querySelector<HTMLElement>('[data-sheet]')) },
    toggleAll: () => { if (view.current === 'sheets') toggleAll() },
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
    <ToggleControl label="show" toggles={[boardState.showDone, showDormant]} />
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
    {#if showDormant.on || boardState.board.inbox.length > 0}
      <CampaignColumn column={null} title="inbox" tasks={shownTasks(boardState.board.inbox)} onOpen={(t) => (editing = t)} />
    {/if}
    {#each campaigns as campaign (campaign.id)}
      <CampaignColumn
        column={campaign.id}
        title={campaign.name}
        {campaign}
        tasks={shownTasks(campaign.tasks, campaign)}
        onOpen={(t) => (editing = t)}
        onEditCampaign={() => (editingCampaign = boardState.findCampaign(campaign.id) ?? campaign)}
      />
    {/each}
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
    overflow-y: auto;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 17rem;
    justify-content: start;
    align-items: start;
    gap: 1.75rem;
    overflow-x: auto;
    padding-bottom: 0.5rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
</style>
