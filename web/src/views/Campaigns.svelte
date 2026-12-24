<script lang="ts">
  import type { Task } from '../lib/api'
  import { boardState } from '../lib/board.svelte'
  import CampaignColumn from '../components/CampaignColumn.svelte'
  import TaskModal from '../components/TaskModal.svelte'

  let editing = $state<Task | null>(null)

  $effect(() => {
    void boardState.load()
    boardState.startPolling()
    return () => boardState.stopPolling()
  })
</script>

<div class="bar">
  <span class="muted count">
    {#if boardState.board}
      {boardState.board.campaigns.length} active campaigns
    {/if}
  </span>
  <button class={{ active: boardState.includeDone }} onclick={() => boardState.toggleDone()}>show done</button>
</div>

{#if boardState.error}
  <p class="error">
    {boardState.error}
    <button onclick={() => (boardState.error = null)} aria-label="dismiss">×</button>
  </p>
{/if}

{#if boardState.board}
  <div class="columns">
    <CampaignColumn column={null} title="inbox" tasks={boardState.board.inbox} onOpen={(t) => (editing = t)} />
    {#each boardState.board.campaigns as campaign (campaign.id)}
      <CampaignColumn
        column={campaign.id}
        title={campaign.name}
        {campaign}
        tasks={campaign.tasks}
        onOpen={(t) => (editing = t)}
      />
    {/each}
  </div>
{:else if !boardState.error}
  <p class="muted">loading…</p>
{/if}

{#if editing}
  <TaskModal task={editing} onClose={() => (editing = null)} />
{/if}

<style>
  .bar {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 1.5rem;
  }
  .count { font-variant-numeric: tabular-nums; }

  .error {
    color: var(--danger);
    margin: 0 0 1.5rem;
    display: flex;
    gap: 0.75rem;
  }

  /* Grid with subgrid columns, so every header line sits at the same height. */
  .columns {
    flex: 1;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 17rem;
    grid-template-rows: auto 1fr;
    justify-content: start;
    align-items: start;
    gap: 0 2.5rem;
    overflow-x: auto;
    padding-bottom: 1.5rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
</style>
