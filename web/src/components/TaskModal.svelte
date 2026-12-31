<script lang="ts">
  import MarkdownField from './MarkdownField.svelte'
  import BlockedMark from './BlockedMark.svelte'
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'
  import { entryLabel, entryPeriod, parseEntry } from '../lib/fuzzy'
  import Select from './Select.svelte'
  import { localDateOf, today } from '../lib/dates'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import { useModalToggleAll } from '../lib/page-keys.svelte'
  import type { Task, TaskPatch, TaskStatus } from '../lib/api'
  import { Autosave, watchChanges } from '../lib/autosave.svelte'
  import { boardState } from '../lib/board.svelte'
  import Modal from './Modal.svelte'
  import { api, call } from '../lib/api'
  import { refreshAll } from '../lib/refresh'
  import { undoState } from '../lib/undo.svelte'
  import { PRIORITIES, type Priority } from '../lib/priority'
  import { modals, type Open } from '../lib/modals.svelte'
  import CampaignLogs from './CampaignLogs.svelte'
  import FuzzyDateInput from './FuzzyDateInput.svelte'
  import DateInput from './DateInput.svelte'
  import TaskLinks from './TaskLinks.svelte'
  import { store } from '../lib/store.svelte'
  import RepeatInput from './RepeatInput.svelte'
  import { tip } from '../lib/tooltip.svelte'
  import ChoiceControl from './ChoiceControl.svelte'
  import { Choice, useModalView } from '../lib/choice.svelte'
  import TimeRow from './TimeRow.svelte'
  import PencilSimpleIcon from 'phosphor-svelte/lib/PencilSimpleIcon'
  import CampaignPicker from './CampaignPicker.svelte'

  let { task, onClose }: { task: Task; onClose: () => void } = $props()

  const sideView = new Choice('view.task-window', [
    { id: 'checklist', label: 'subtasks', key: 's' },
    { id: 'logs', label: 'logs', key: 'l' },
  ])
  useModalView(sideView)

  // svelte-ignore state_referenced_locally
  const start = { ...task }
  let title = $state(start.title)
  let notes = $state(start.notes ?? '')
  const bySubtask = (a: { text: string; done: boolean }, b: { text: string; done: boolean }) =>
    Number(a.done) - Number(b.done) || a.text.localeCompare(b.text, undefined, { sensitivity: 'base' })
  let checklist = $state(start.checklist.map((i) => ({ ...i })).sort(bySubtask))
  // not while typing, so rows don't jump
  const resort = () => checklist.sort(bySubtask)
  let showDone = $state(false)
  const firstDone = $derived(checklist.findIndex((i) => i.done))
  const doneCount = $derived(checklist.filter((i) => i.done).length)
  useModalToggleAll(() => (showDone = !showDone))
  let blockedBy = $state([...start.blocked_by])
  let related = $state([...start.related])
  let addingLink = $state(false)
  const linkCount = $derived(
    blockedBy.length + related.length
      + store.tasks.filter((t) => t.blocked_by.includes(task.id) || (t.related.includes(task.id) && !related.includes(t.id))).length
      + store.campaigns.filter((c) => c.blocked_by.includes(task.id)).length,
  )
  let newItem = $state('')
  let addingItem = $state(false)
  let editingItem = $state<number | null>(null)

  const fit = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }
  const grow = (el: HTMLTextAreaElement) => {
    fit(el)
    el.focus()
  }
  let status = $state<TaskStatus>(start.status)
  // svelte-ignore state_referenced_locally
  let doneOn = $state(start.completed_at ? localDateOf(start.completed_at) : '')
  // svelte-ignore state_referenced_locally
  let savedDoneOn = doneOn
  const todayDate = today()
  let priority = $state<Priority | null>(start.priority ?? null)
  let sensitive = $state(start.sensitive)
  let inherit = $state(start.priority_inherit)
  const parent = $derived(boardState.campaigns.find((c) => c.id === campaignId))
  const handedDown = $derived(!inherit && !priority && (parent?.tasks_inherit_priority ?? false))
  let campaignId = $state<string>(start.campaign_id ?? '')
  let schedule = $state<string[]>([...start.schedule])
  let scheduleDraft = $state('')
  let draftBad = $state(false)
  const byStart = (a: string, b: string) => (entryPeriod(a)?.start ?? '').localeCompare(entryPeriod(b)?.start ?? '')
  function addEntry() {
    const v = parseEntry(scheduleDraft, today())
    draftBad = v === undefined
    if (!v) return
    if (!schedule.includes(v)) schedule = [...schedule, v].sort(byStart)
    scheduleDraft = ''
  }
  let dueOn = $state(start.due_on ?? '')
  let repeat = $state<string | null>(start.repeat)
  let repeatFrom = $state<Task['repeat_from']>(start.repeat_from)

  const statuses: TaskStatus[] = ['todo', 'started', 'done', 'dropped']
  let pickingCampaign = $state(false)

  const groups = $derived(
    boardState.fronts
      .map((front) => ({
        front,
        campaigns: boardState.campaigns.filter(
          (c) => c.front_id === front.id &&
            (!['done', 'dropped'].includes(c.status) || c.id === start.campaign_id),
        ),
      }))
      .filter((g) => g.campaigns.length > 0),
  )

  function addItem(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      ;(e.currentTarget as HTMLInputElement).blur()
      return
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    const text = newItem.trim()
    if (text) {
      checklist.push({ text, done: false })
      resort()
    }
    newItem = ''
  }

  type Changes = Omit<TaskPatch, 'version' | 'deleted' | 'completed_on' | 'scheduled_on'>

  function current(): Required<Changes> {
    return {
      title: title.trim() || saved.title,
      notes: notes.trim() || null,
      checklist: checklist
        .map((i) => ({ text: i.text.trim(), done: i.done, ...(i.sensitive ? { sensitive: true } : {}), ...(i.due_on ? { due_on: i.due_on } : {}) }))
        .filter((i) => i.text),
      status,
      priority,
      sensitive,
      priority_inherit: inherit,
      campaign_id: campaignId || null,
      schedule,
      due_on: dueOn || null,
      repeat,
      repeat_from: repeatFrom,
      blocked_by: blockedBy,
      related,
      position: saved.position,
    }
  }

  // svelte-ignore state_referenced_locally
  let saved: Required<Changes> = { ...start, priority: start.priority ?? null }
  // svelte-ignore state_referenced_locally
  let base = task

  let deleted = false
  let deleteError = $state<string | null>(null)

  async function persist(): Promise<string | null | undefined> {
    if (deleted) return undefined
    const now = current()
    const changes: Changes = {}
    for (const [k, v] of Object.entries(now) as [keyof Changes, unknown][]) {
      if (JSON.stringify(v) !== JSON.stringify(saved[k])) (changes as Record<string, unknown>)[k] = v
    }
    const body: Omit<TaskPatch, 'version' | 'deleted'> = { ...changes }
    if (status === 'done' && doneOn && doneOn !== savedDoneOn) body.completed_on = doneOn
    if (Object.keys(body).length === 0) return undefined
    let updated = await boardState.updateTask(base, body)
    if (!updated) {
      const latest = boardState.findTask(task.id)
      if (latest && latest.version !== base.version) {
        base = latest
        updated = await boardState.updateTask(base, body)
      }
    }
    if (!updated) return boardState.error ?? 'Could not save.'
    base = updated
    saved = { ...saved, ...changes } as Required<Changes>
    doneOn = savedDoneOn = updated.completed_at ? localDateOf(updated.completed_at) : ''
    return null
  }

  async function remove() {
    deleted = true
    const gone = await boardState.updateTask(base, { deleted: true })
    if (!gone) {
      deleted = false
      deleteError = boardState.error ?? 'Could not delete.'
      return
    }
    refreshAll()
    onClose()
    undoState.offer(`Deleted "${gone.title}"`, async () => {
      await call(api.PATCH('/tasks/{id}', { params: { path: { id: gone.id } }, body: { version: gone.version, deleted: false } }))
      refreshAll()
    })
  }

  const autosave = new Autosave(persist)

  function switchTo(open: Open) {
    void autosave.flush()
    onClose()
    modals.show(open, { kind: 'task', task: base })
  }
  watchChanges(
    () => JSON.stringify([title, notes, checklist, status, doneOn, priority, sensitive, inherit, campaignId, schedule, dueOn, repeat, repeatFrom, blockedBy, related]),
    () => autosave.schedule(),
  )
</script>

<Modal label="Edit task" {onClose} {autosave} onDelete={remove} error={deleteError} wide tall>
  <div class="cols">
  <div class="fields">
    <div class="heading">
      <span class="label">task<BlockedMark id={task.id} /></span>
      <input class="field title" bind:value={title} aria-label="Title" />
    </div>

    <div class="row">
      <span class="label">campaign</span>
      {#if pickingCampaign}
        <CampaignPicker
          campaigns={groups.flatMap((g) => g.campaigns)}
          fronts={groups.map((g) => g.front)}
          bind:value={campaignId}
          inbox
          autofocus
          onDone={() => (pickingCampaign = false)}
        />
      {:else}
        <span class="campaign">
          {#if parent}
            <button type="button" class="campaign-link" onclick={() => switchTo({ kind: 'campaign', campaign: parent })}>{parent.name}</button>
          {:else}
            <span class="muted">inbox</span>
          {/if}
          <button type="button" class="pencil" onclick={() => (pickingCampaign = true)} aria-label="Change campaign" {@attach tip('change campaign')}><PencilSimpleIcon size="1rem" /></button>
        </span>
      {/if}
    </div>

    <TimeRow taskId={task.id} campaignId={start.campaign_id} />

    <div class="row">
      <span class="label">status</span>
      <div class="options">
        {#each statuses as s (s)}
          <button type="button" class={{ active: status === s }} onclick={() => (status = s)}>{s}</button>
        {/each}
      </div>
    </div>
    {#if status === 'done'}
      <div class="row">
        <span class="label">done on</span>
        <DateInput bind:value={doneOn} max={todayDate} label="Done on" />
      </div>
    {/if}

    <div class="row">
      <span class="label">priority</span>
      <div class="options">
        {#each PRIORITIES as p (p)}
          <button type="button" class={{ active: !inherit && priority === p }} onclick={() => { priority = !inherit && priority === p ? null : p; inherit = false }}>{p}</button>
        {/each}
        {#if parent}
          <button type="button" class={{ active: inherit }} onclick={() => (inherit = !inherit)}>inherit{#if inherit} ({parent.priority ?? '-'}){/if}</button>
        {/if}
        {#if handedDown}<span class="muted handed">{parent?.priority ?? '-'} (campaign)</span>{/if}
      </div>
    </div>

    <div class="row">
      <span class="label">sensitive</span>
      <div class="options">
        <button type="button" class={{ active: !sensitive }} onclick={() => (sensitive = false)}>no</button>
        <button type="button" class={{ active: sensitive }} onclick={() => (sensitive = true)}>yes</button>
      </div>
    </div>


    <div class="dates">
      <div class="row">
        <span class="label">scheduled</span>
        <div class="schedule">
          {#each schedule as entry (entry)}
            <span class="entry">{entryLabel(entry)}<button type="button" class="x" onclick={() => (schedule = schedule.filter((e) => e !== entry))} aria-label="remove {entryLabel(entry)}">×</button></span>
          {/each}
          <input
            class={['add-date', { invalid: draftBad }]}
            bind:value={scheduleDraft}
            placeholder={schedule.length ? '+' : '-'}
            aria-label="Add a scheduled date"
            oninput={() => (draftBad = false)}
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addEntry() } }}
            onblur={addEntry}
            {@attach tip('a date, or a range like mar 3 - mar 7')}
          />
        </div>
      </div>
      <div class="row">
        <span class="label">due</span>
        <FuzzyDateInput value={dueOn || null} label="Due" onChange={(v) => (dueOn = v ?? '')} />
      </div>
    </div>

    <div class="row">
      <span class="label">repeat</span>
      <RepeatInput value={repeat} onChange={(v) => (repeat = v)} />
    </div>
    {#if repeat}
      <div class="row">
        <span class="label">counted from</span>
        <div class="options">
          <button type="button" class={{ active: repeatFrom === 'due' }} onclick={() => (repeatFrom = 'due')} {@attach tip('the next one keeps the rhythm of the dates')}>dates</button>
          <button type="button" class={{ active: repeatFrom === 'done' }} onclick={() => (repeatFrom = 'done')} {@attach tip('the next one counts from the day you finish')}>done</button>
        </div>
      </div>
    {/if}

    <div class="stack">
      <div class="links-head">
        <span class="label">links ({linkCount})</span>
        <button type="button" class="plus" onclick={() => (addingLink = true)} aria-label="Add a link">+</button>
      </div>
      <TaskLinks taskId={task.id} bind:blockedBy bind:related bind:adding={addingLink} onOpen={(t) => switchTo({ kind: 'task', task: t })} onOpenCampaign={(c) => switchTo({ kind: 'campaign', campaign: c })} />
    </div>

    <label class="stack">
      <span class="label">description</span>
      <MarkdownField bind:value={notes} placeholder="Enter description text" />
    </label>
  </div>

  <div class="side">
    <div class="side-head">
      <ChoiceControl label="view" choice={sideView} />
      {#if sideView.current === 'checklist'}
        <button type="button" class="plus" onclick={() => (addingItem = true)} aria-label="Add a subtask">+</button>
      {:else if campaignId}
        <button type="button" class="plus" onclick={() => switchTo({ kind: 'new-log', campaignId, taskId: task.id, taskTitle: title })} aria-label="Add a log">+</button>
      {/if}
    </div>
    <div class="side-body">
    {#if sideView.current === 'checklist'}
    <div class="checklist">
      {#if checklist.length === 0 && !addingItem}<p class="muted empty">No subtasks added</p>{/if}
      <ul>
        {#each checklist as item, i (i)}
          {#if i === firstDone}
            <li>
              <button type="button" class="fold" onclick={() => (showDone = !showDone)}>
                done ({doneCount}){#if showDone}<CaretDownIcon size="0.7rem" />{:else}<CaretRightIcon size="0.7rem" />{/if}
              </button>
            </li>
          {/if}
          {#if !item.done || showDone}
          <li>
            <button type="button" class="tick" onclick={() => { item.done = !item.done; resort() }} aria-label={item.done ? 'Untick' : 'Tick'}>
              {#if item.done}<CheckCircleIcon size="1rem" weight="fill" />{:else}<CircleIcon size="1rem" weight="bold" />{/if}
            </button>
            {#if editingItem === i}
              <textarea
                class="item-edit"
                rows="1"
                bind:value={item.text}
                aria-label="Subtask"
                {@attach grow}
                oninput={(e) => fit(e.currentTarget)}
                onkeydown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    e.preventDefault()
                    e.stopPropagation()
                    e.currentTarget.blur()
                  }
                }}
                onblur={() => { editingItem = null; resort() }}
              ></textarea>
            {:else}
              <button type="button" class={['item-text', { done: item.done }]} onclick={() => (editingItem = i)}><span class={{ sensitive: item.sensitive }}>{item.text}</span></button>
            {/if}
            <span class={['tail', { set: item.due_on }]}>
              <span class="item-due">
                <FuzzyDateInput compact empty="" value={item.due_on ?? null} label="Subtask due" warnPast={!item.done} onChange={(v) => { if (v) item.due_on = v; else delete item.due_on }} />
              </span>
              <button type="button" class="remove" onclick={() => checklist.splice(i, 1)} aria-label="Remove subtask"><XIcon size="0.8rem" /></button>
            </span>
          </li>
          {/if}
        {/each}
      </ul>
      {#if addingItem}
        <input
          class="add"
          bind:value={newItem}
          onkeydown={addItem}
          onblur={() => {
            if (!newItem.trim()) addingItem = false
          }}
          placeholder="subtask"
          aria-label="Add subtask"
          {@attach (el) => el.focus()}
        />
      {/if}
    </div>
    {:else}
    <CampaignLogs taskId={task.id} onOpen={(log) => switchTo({ kind: 'log', log })} />
    {/if}
    </div>
  </div>
  </div>
</Modal>

<style>
  .options:has(.handed) { row-gap: 0.1rem; }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 2.5rem;
  }
  .fields { display: flex; flex-direction: column; gap: 0.9rem; min-width: 0; }
  /* sized by the fields column, so a long list scrolls on its own instead of stretching the window */
  .side { display: flex; flex-direction: column; gap: 0.75rem; min-width: 0; contain: size; min-height: 22rem; }
  .side-body { flex: 1; min-height: 0; padding-right: 0.75rem; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .side-head { display: flex; justify-content: space-between; align-items: baseline; }
  .plus { color: var(--muted); font-size: 1.1rem; line-height: 1; }
  .plus:hover { color: var(--fg); }
  .links-head { display: flex; justify-content: space-between; align-items: baseline; }
  @media (max-width: 48rem) {
    .cols { grid-template-columns: minmax(0, 1fr); }
    .side { contain: none; min-height: 0; }
    .side-body { max-height: 60vh; }
  }
  .dates { display: flex; flex-direction: column; gap: 0.5rem; }
  /* same box as the picker input, so the row keeps its height when it swaps */
  .campaign { flex: 1; min-width: 0; display: flex; align-items: baseline; justify-content: space-between; gap: 0.6rem; padding: 0.2rem 0; border-bottom: 1px solid transparent; }
  .pencil { display: inline-flex; align-self: center; color: var(--muted); }
  .pencil:hover { color: var(--fg); }
  .campaign-link { padding: 0; text-align: left; min-width: 0; overflow-wrap: anywhere; }
  .campaign-link:hover { color: var(--muted); }

  .checklist { display: flex; flex-direction: column; gap: 0.5rem; }
  .empty { margin: 0; }
  .checklist ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; }
  .checklist li { position: relative; display: flex; align-items: flex-start; gap: 0.5rem; }
  .fold { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.8rem; color: var(--muted); }
  .fold:hover { color: var(--fg); }
  /* a set due keeps its slot; otherwise due + remove float over the text end on hover */
  /* one text line tall, so the calendar icon and x centre on the first line */
  .tail { flex: none; display: flex; align-items: center; gap: 0.5rem; height: 1.55rem; }
  .tail:not(.set) {
    position: absolute;
    top: 0;
    right: 0;
    padding-left: 1.5rem;
    background: linear-gradient(to right, transparent, var(--bg) 1.5rem);
    opacity: 0;
  }
  .checklist li:hover .tail, .tail:focus-within { opacity: 1; }
  .tick { margin-top: 0.22rem; }
  .tick, .remove { flex: none; }
  .item-text {
    flex: 1;
    min-width: 0;
    text-align: left;
    padding: 0;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .item-text:hover { color: var(--muted); }
  .item-text.done { color: var(--muted); text-decoration: line-through; }
  .item-edit {
    flex: 1;
    min-width: 0;
    padding: 0;
    border-bottom: 1px solid var(--fg);
    overflow: hidden;
  }
  .add:focus { border-bottom-color: var(--fg); }
  .tick, .remove { display: flex; }
  .remove { color: var(--muted); opacity: 0; }
  .checklist li:hover .remove, .remove:focus-visible { opacity: 1; }
  .item-due { flex: none; }
  .item-due :global(input) { width: 4.5rem; text-align: right; }
  .item-due :global(input:not(.past)) { color: var(--muted); }
  .add { padding: 0.2rem 0 0.2rem 1.5rem; border-bottom: 1px solid transparent; }
  .schedule { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.3rem 0.8rem; min-width: 0; }
  .entry { display: inline-flex; align-items: baseline; gap: 0.25rem; }
  .x { color: var(--muted); }
  .x:hover { color: var(--danger); }
  .add-date { width: 9rem; padding: 0.1rem 0; border-bottom: 1px solid var(--border-strong); }
  .add-date:focus { border-bottom-color: var(--fg); }
  .add-date.invalid { border-bottom-color: var(--danger); }
</style>
