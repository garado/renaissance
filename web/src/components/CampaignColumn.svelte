<script lang="ts">
  import type { Campaign, Front, Task } from '../lib/api'
  import { dormantTip } from '../lib/dormant'
  import { boardState, type ColumnId } from '../lib/board.svelte'
  import { dueText, isPast, today } from '../lib/dates'
  import { dropIndexAt } from '../lib/drag'
  import FrontChip from './FrontChip.svelte'
  import BellSimpleZIcon from 'phosphor-svelte/lib/BellSimpleZIcon'
  import { tip } from '../lib/tooltip.svelte'
  import TaskRow from './TaskRow.svelte'
  import BlockedMark from './BlockedMark.svelte'
  import { fraction, periodText, valueText, type Counter } from '../lib/counters'
  import { api, call } from '../lib/api'
  import { ulid } from '../lib/ulid'
  import { modals } from '../lib/modals.svelte'
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import PlusCircleIcon from 'phosphor-svelte/lib/PlusCircleIcon'
  import PlayCircleIcon from 'phosphor-svelte/lib/PlayCircleIcon'
  import { timerState } from '../lib/timer.svelte'
  import { toggleDay, recentCount, recentTarget, type Habit } from '../lib/habits'
  import { errorMessage } from '../lib/session.svelte'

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
  let addingTask = $state(false)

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
  const now = today()
  const habits = $derived(campaign?.habits ?? [])
  const counters = $derived(campaign?.counters ?? [])

  async function countOne(c: Counter) {
    try {
      await call(api.POST('/work-logs', { body: { id: ulid(), campaign_id: c.campaign_id, counter_id: c.id, amount: 1 } }))
      await boardState.load()
    } catch (err) {
      boardState.error = errorMessage(err)
    }
  }

  async function tickToday(h: Habit) {
    try {
      await toggleDay(h, now)
      await boardState.load()
    } catch (err) {
      boardState.error = errorMessage(err)
    }
  }
  const countText = (c: Counter) =>
    [c.target ? `${valueText(c, c.progress)}/${valueText(c, c.target)}` : valueText(c, c.progress), periodText(c)].filter(Boolean).join(' ')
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
    {#if campaign?.due_on}
      <div class={['due', { overdue: isPast(campaign.due_on) }]}>{dueText(campaign.due_on)}</div>
    {/if}
  </header>

  {#if habits.length > 0}
    <div class="sec"><span class="label">habits <span class="count">({habits.length})</span></span></div>
    <ul class="extras">
      {#each habits as h (h.id)}
        <li class="row">
          <button
            class="mark"
            onclick={() => tickToday(h)}
            aria-label="{h.name}: {h.checks.includes(now) ? 'done today' : 'not done today'}"
            aria-pressed={h.checks.includes(now)}
            {@attach tip(h.checks.includes(now) ? 'done today' : 'mark done today')}
          >
            {#if h.checks.includes(now)}<CheckCircleIcon size="1.05rem" weight="fill" />{:else}<CircleIcon size="1.05rem" weight="bold" />{/if}
          </button>
          <button class="body" onclick={() => modals.show({ kind: 'habit', habit: h })}>
            <span class="title">{h.name}</span>
            <span class="meta">{h.per_week === 7 ? 'daily · ' : ''}{recentCount(h, now)}/{recentTarget(h, now)} last 7 days</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  {#if counters.length > 0}
    <div class="sec"><span class="label">counters <span class="count">({counters.length})</span></span></div>
    <ul class="extras">
      {#each counters as c (c.id)}
        <li class="row counter">
          {#if c.measure === 'time'}
            <button class="mark" onclick={() => timerState.startCampaign(c.campaign_id)} disabled={timerState.busy} aria-label="Start the timer on {title}" {@attach tip('start the timer')}>
              <PlayCircleIcon size="1.05rem" weight="bold" />
            </button>
          {:else}
            <button class="mark" onclick={() => countOne(c)} aria-label="Count one {c.name}" {@attach tip(`+1 ${c.name}`)}>
              <PlusCircleIcon size="1.05rem" weight="bold" />
            </button>
          {/if}
          <button class="body" onclick={() => modals.show({ kind: 'counter', counter: c })}>
            <span class="title">{c.name} <span class="inline">({countText(c)})</span></span>
            {#if fraction(c) !== null}
              <span class="bar"><span class="fill" style:width="{fraction(c)! * 100}%"></span></span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <div class="sec">
    <span class="label">tasks <span class="count">({tasks.length})</span></span>
    <button class="plus" onclick={() => (addingTask = true)} aria-label="Add a task to {title}">+</button>
  </div>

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
      <li class={{ line: isTarget && others.indexOf(task) === boardState.dropIndex, deferred: task.deferred_until !== null || task.blocked }}>
        <TaskRow {task} onOpen={() => onOpen(task)} />
      </li>
    {/each}
    <li class={['end', { line: isTarget && boardState.dropIndex >= others.length }]}>
      {#if addingTask}
        <form onsubmit={add}>
          <input
            bind:value={draft}
            placeholder="task name"
            aria-label="Add a task to {title}"
            {@attach (el) => el.focus()}
            onkeydown={(e) => e.key === 'Escape' && (e.currentTarget as HTMLInputElement).blur()}
            onblur={() => { if (!draft.trim()) addingTask = false }}
          />
        </form>
      {/if}
    </li>
  </ul>
</section>

{#snippet zz()}
  {#if campaign}<BlockedMark item={campaign} />{/if}
  {#if campaign?.dormant}
    <span class="zz" aria-label="dormant" {@attach tip(dormantTip(campaign))}><BellSimpleZIcon size="0.8em" /></span>
  {/if}
{/snippet}

<style>
  .sec { display: flex; justify-content: space-between; align-items: baseline; margin: 1.6rem 0 -0.3rem; }
  .sec:first-of-type { margin-top: 0.6rem; }
  .count { margin-left: 0.2rem; font-variant-numeric: tabular-nums; }
  .plus { color: var(--muted); font-size: 1.1rem; line-height: 1; padding: 0 0.1rem; }
  .plus:hover { color: var(--fg); }
  .extras { min-height: 0; }
  .row { display: flex; align-items: flex-start; gap: 0.5rem; padding: 0.25rem 0.1rem; }
  .mark { flex: none; display: flex; margin-top: 0.15rem; }
  .counter { align-items: center; }
  .counter .mark { margin-top: 0.1rem; }
  .mark:hover { color: var(--muted); }
  .body { flex: 1; min-width: 0; text-align: left; display: flex; flex-direction: column; gap: 0.15rem; line-height: 1.35; }
  .body .title { font-size: 1.05rem; overflow-wrap: anywhere; }
  .body:hover .title { color: var(--muted); }
  .inline { color: var(--muted); font-size: 0.85em; }
  .body .meta { font-size: 0.72rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .bar { display: block; height: 2px; background: var(--border); margin-top: 0.1rem; }
  .fill { display: block; height: 100%; background: var(--fg); }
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
  li.deferred { opacity: 0.5; }
</style>
