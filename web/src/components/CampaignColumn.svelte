<script lang="ts">
  import type { Campaign, Front, Task } from '../lib/api'
  import { boardState, type ColumnId } from '../lib/board.svelte'
  import { dueText, isPast } from '../lib/dates'
  import { dropIndexAt } from '../lib/drag'
  import FrontChip from './FrontChip.svelte'
  import BellSimpleZIcon from 'phosphor-svelte/lib/BellSimpleZIcon'
  import { tip } from '../lib/tooltip.svelte'
  import TaskRow from './TaskRow.svelte'
  import { fraction, progressText } from '../lib/counters'

  let {
    column, title, campaign = null, tasks, onOpen, onEditCampaign,
  }: {
    column: ColumnId
    title: string
    campaign?: Campaign | null
    tasks: Task[]
    onOpen: (task: Task) => void
    onEditCampaign?: () => void
  } = $props()

  let list: HTMLElement
  let draft = $state('')

  const fronts = $derived(
    campaign
      ? [campaign.front_id, ...campaign.tag_front_ids]
        .map((id) => boardState.front(id))
        .filter((f): f is Front => f !== undefined)
      : [],
  )

  const isTarget = $derived(boardState.dragging !== null && boardState.dropColumn === column)
  const others = $derived(tasks.filter((t) => t.id !== boardState.dragging?.id))

  function onDragOver(e: DragEvent) {
    if (!boardState.dragging) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    boardState.dropColumn = column
    boardState.dropIndex = dropIndexAt(list, e.clientY, boardState.dragging.id, 'task')
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    const task = boardState.dragging
    const index = boardState.dropIndex
    boardState.dragging = null
    boardState.dropColumn = undefined
    if (!task) return
    void boardState.moveTask(task, column, index)
  }

  async function add(e: SubmitEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    draft = ''
    if (!(await boardState.createTask(column, text))) draft = text
  }
</script>

<section class={['column', { target: isTarget }]}>
  <header>
    {#if onEditCampaign}
      <button class="title-button" onclick={onEditCampaign}><h2>{title}{@render zz()}</h2></button>
    {:else}
      <h2>{title}{@render zz()}</h2>
    {/if}
    {#if fronts.length > 0}
      <div class="chips">
        {#each fronts as front (front.id)}<FrontChip {front} />{/each}
      </div>
    {/if}
    {#if campaign?.counters?.[0]}
      <div class="counter">
        <span class="counter-text">{progressText(campaign.counters[0])}</span>
        {#if fraction(campaign.counters[0]) !== null}
          <span class="counter-bar"><span class="counter-fill" style:width="{fraction(campaign.counters[0])! * 100}%"></span></span>
        {/if}
      </div>
    {/if}
    {#if campaign?.due_on}
      <div class={['due', { overdue: isPast(campaign.due_on) }]}>{dueText(campaign.due_on)}</div>
    {/if}
  </header>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <ul
    bind:this={list}
    ondragover={onDragOver}
    ondrop={onDrop}
    ondragleave={(e) => {
      if (!list.contains(e.relatedTarget as Node)) boardState.dropColumn = undefined
    }}
  >
    {#each tasks as task (task.id)}
      <li class={{ line: isTarget && others.indexOf(task) === boardState.dropIndex }}>
        <TaskRow {task} onOpen={() => onOpen(task)} />
      </li>
    {/each}
    <li class={['end', { line: isTarget && boardState.dropIndex >= others.length }]}>
      <form onsubmit={add}>
        <input
          bind:value={draft}
          placeholder="+ add task"
          aria-label="Add a task to {title}"
          onkeydown={(e) => e.key === 'Escape' && (e.currentTarget as HTMLInputElement).blur()}
        />
      </form>
    </li>
  </ul>
</section>

{#snippet zz()}
  {#if campaign?.kind === 'ongoing' && !campaign.active_habit_count && !tasks.some((t) => t.status === 'todo' || t.status === 'started')}
    <span class="zz" aria-label="resting" {@attach tip('resting')}><BellSimpleZIcon size="0.8em" /></span>
  {/if}
{/snippet}

<style>
  .counter { display: flex; flex-direction: column; gap: 0.25rem; margin: 0.5rem 0; }
  .counter-text { font-size: 0.72rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .counter-bar { display: block; height: 2px; background: var(--border); }
  .counter-fill { display: block; height: 100%; background: var(--fg); }
  .column {
    display: flex;
    flex-direction: column;
  }

  header {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding-bottom: 0.35rem;
  }
  h2 {
    font-size: 1.25rem;
    font-weight: 400;
    line-height: 1.2;
    margin: 0;
    overflow-wrap: break-word;
  }
  .title-button { text-align: left; }
  .title-button:hover h2 { color: var(--muted); }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 0.9rem;
  }
  .due { font-size: 0.75rem; color: var(--muted); }
  .overdue { color: var(--danger); }
  .zz { display: inline-flex; vertical-align: -0.15em; margin-left: 0.4rem; color: var(--muted); }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
    min-height: 3rem;
  }
  li { border-top: 1px solid transparent; }
  li.line { border-top-color: var(--fg); }

  .end input {
    width: 100%;
    padding: 0.25rem 0.1rem;
    border-bottom: 1px solid transparent;
  }
  .end input:focus { border-bottom-color: var(--fg); }
</style>
