<script lang="ts">
  import type { Campaign, Front, Task } from '../lib/api'
  import { boardState, type ColumnId } from '../lib/board.svelte'
  import { dueText, isPast } from '../lib/dates'
  import { dropIndexAt } from '../lib/drag'
  import FrontChip from './FrontChip.svelte'
  import TaskRow from './TaskRow.svelte'
  import PriorityMark from './PriorityMark.svelte'

  let {
    column, title, campaign = null, tasks, onOpen, onEditCampaign, layout = 'board', reorderable = true,
  }: {
    column: ColumnId
    title: string
    layout?: string
    campaign?: Campaign | null
    tasks: Task[]
    onOpen: (task: Task) => void
    /** Opens the campaign edit window (not given for the inbox). */
    onEditCampaign?: () => void
    /** False when tasks are shown in a computed order (e.g. priority): drops go to the end. */
    reorderable?: boolean
  } = $props()

  let list: HTMLElement
  let draft = $state('')

  /** Primary front first, then the secondary fronts. */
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
    boardState.dropIndex = reorderable
      ? dropIndexAt(list, e.clientY, boardState.dragging.id, 'task')
      : boardState.tasksOf(column).filter((t) => t.id !== boardState.dragging?.id).length
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    const task = boardState.dragging
    const index = boardState.dropIndex
    boardState.dragging = null
    boardState.dropColumn = undefined
    if (!task) return
    // In a computed order, dropping back into the same column would only scramble your manual order.
    if (!reorderable && task.campaign_id === column) return
    void boardState.moveTask(task, column, index)
  }

  async function add(e: SubmitEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    draft = ''
    if (!(await boardState.createTask(column, text))) draft = text // keep what was typed
  }
</script>

<section class={['column', layout, { target: isTarget }]}>
  <header>
    {#if onEditCampaign}
      <button class="title-button" onclick={onEditCampaign}><h2><PriorityMark priority={campaign?.priority} />{title}</h2></button>
    {:else}
      <h2><PriorityMark priority={campaign?.priority} />{title}</h2>
    {/if}
    {#if fronts.length > 0}
      <div class="chips">
        {#each fronts as front (front.id)}<FrontChip {front} />{/each}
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

<style>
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
  /* List view: title, front labels and due date on one line. */
  .list header {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 1rem;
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
