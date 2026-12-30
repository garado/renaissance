<script lang="ts">
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'
  import CheckSquareOffsetIcon from 'phosphor-svelte/lib/CheckSquareOffsetIcon'
  import CircleHalfIcon from 'phosphor-svelte/lib/CircleHalfIcon'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import RepeatIcon from 'phosphor-svelte/lib/RepeatIcon'
  import { repeatLabel } from '../lib/repeat'
  import type { Task } from '../lib/api'
  import { boardState } from '../lib/board.svelte'
  import { dueText, isPast, shortDate } from '../lib/dates'
  import { tip } from '../lib/tooltip.svelte'
  import BlockedMark from './BlockedMark.svelte'

  let { task, onOpen }: { task: Task; onOpen: () => void } = $props()

  const ticked = $derived(task.checklist.filter((i) => i.done).length)
  const overdue = $derived(task.status !== 'done' && task.due_on !== null && isPast(task.due_on))
  const hasMeta = $derived(task.checklist.length > 0 || task.scheduled_on || task.due_on || task.repeat)

  function onDragStart(e: DragEvent) {
    boardState.dragging = task
    e.dataTransfer?.setData('text/plain', task.id)
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  }

  function onDragEnd() {
    boardState.dragging = null
    boardState.dropColumn = undefined
  }
</script>

<div
  class={['row', task.status, { dragging: boardState.dragging?.id === task.id }]}
  data-task={task.id}
  draggable="true"
  ondragstart={onDragStart}
  ondragend={onDragEnd}
  role="listitem"
>
  <button
    class="mark"
    onclick={() => boardState.cycleStatus(task)}
    aria-label="Status: {task.status}. Click to advance."
    {@attach tip(task.status)}
  >
    {#if task.status === 'done'}
      <CheckCircleIcon size="1.05rem" weight="fill" />
    {:else if task.status === 'started'}
      <CircleHalfIcon size="1.05rem" weight="fill" />
    {:else}
      <CircleIcon size="1.05rem" weight="bold" />
    {/if}
  </button>
  <button class="body" onclick={onOpen}>
    <span class="line"><span class={['title', { sensitive: task.sensitive }]}>{task.title}</span><BlockedMark item={task} /></span>
    {#if hasMeta}
      <span class="meta">
        {#if task.checklist.length > 0}
          <span class="part"><CheckSquareOffsetIcon size="0.85rem" />{ticked}/{task.checklist.length}</span>
        {/if}
        {#if task.scheduled_on}<span class="part">{shortDate(task.scheduled_on)}</span>{/if}
        {#if task.due_on}<span class={['part', { overdue }]}>{dueText(task.due_on)}</span>{/if}
        {#if task.repeat}<span class="part" {@attach tip(repeatLabel(task.repeat))}><RepeatIcon size="0.85rem" /></span>{/if}
      </span>
    {/if}
  </button>
</div>

<style>
  .row {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0.25rem 0.1rem;
    cursor: grab;
  }
  .row.dragging { opacity: 0.35; }

  .mark {
    flex: none;
    display: flex;
    margin-top: 0.15rem;
  }

  .body {
    flex: 1;
    min-width: 0;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 0.05rem;
    line-height: 1.35;
    cursor: pointer;
  }
  .title {
    font-size: 1.05rem;
    overflow-wrap: anywhere;
  }
  .done .title { color: var(--muted); text-decoration: line-through; }
  .body:hover .title { color: var(--muted); }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    font-size: 0.72rem;
  }
  .part { display: inline-flex; align-items: center; gap: 0.25rem; }
  .part + .part::before {
    content: '·';
    margin: 0 0.1rem 0 0.35rem;
  }
  .overdue { color: var(--danger); }
</style>
