<script lang="ts">
  import CheckSquareIcon from 'phosphor-svelte/lib/CheckSquareIcon'
  import SquareIcon from 'phosphor-svelte/lib/SquareIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { Task, TaskPatch, TaskStatus } from '../lib/api'
  import { boardState } from '../lib/board.svelte'
  import Modal from './Modal.svelte'
  import { PRIORITIES, type Priority } from '../lib/priority'
  import { timerState } from '../lib/timer.svelte'

  let { task, onClose }: { task: Task; onClose: () => void } = $props()

  // The form edits a copy; only changed fields are sent.
  // svelte-ignore state_referenced_locally
  const start = { ...task }
  let title = $state(start.title)
  let notes = $state(start.notes ?? '')
  let checklist = $state(start.checklist.map((i) => ({ ...i })))
  let newItem = $state('')
  let status = $state<TaskStatus>(start.status)
  let priority = $state<Priority | null>(start.priority ?? null)
  let campaignId = $state<string>(start.campaign_id ?? '')
  let scheduledOn = $state(start.scheduled_on ?? '')
  let dueOn = $state(start.due_on ?? '')
  let saving = $state(false)
  let saveError = $state<string | null>(null)
  // The version we send. After a conflict it moves to the latest one, so saving again overwrites.
  // svelte-ignore state_referenced_locally
  let base = task

  const statuses: TaskStatus[] = ['todo', 'started', 'done', 'dropped']

  /** Campaigns you can move to, grouped by front. Closed ones only if already chosen. */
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
    if (e.key !== 'Enter') return
    e.preventDefault() // don't submit the form
    const text = newItem.trim()
    if (text) checklist.push({ text, done: false })
    newItem = ''
  }

  async function save() {
    if (!title.trim()) return
    const changes: Omit<TaskPatch, 'version'> = {}
    if (title.trim() !== start.title) changes.title = title.trim()
    if ((notes.trim() || null) !== start.notes) changes.notes = notes.trim() || null
    const items = checklist.map((i) => ({ text: i.text.trim(), done: i.done })).filter((i) => i.text)
    if (JSON.stringify(items) !== JSON.stringify(start.checklist)) changes.checklist = items
    if (status !== start.status) changes.status = status
    if (priority !== (start.priority ?? null)) changes.priority = priority
    if ((campaignId || null) !== start.campaign_id) changes.campaign_id = campaignId || null
    if ((scheduledOn || null) !== start.scheduled_on) changes.scheduled_on = scheduledOn || null
    if ((dueOn || null) !== start.due_on) changes.due_on = dueOn || null
    if (Object.keys(changes).length > 0) {
      saving = true
      const updated = await boardState.updateTask(base, changes)
      saving = false
      if (!updated) {
        // Keep the window open so nothing typed is lost.
        const latest = boardState.findTask(task.id)
        if (latest && latest.version !== base.version) {
          base = latest
          saveError = 'This task was changed somewhere else. Save again to overwrite those changes, or cancel.'
        } else {
          saveError = boardState.error ?? 'Could not save.'
        }
        return
      }
    }
    onClose()
  }
</script>

<Modal label="Edit task" {onClose} onSubmit={save} {saving} error={saveError}>
    <input class="field title" bind:value={title} aria-label="Title" />

    <div class="row">
      <span class="label">timer</span>
      {#if timerState.isRunningOnTask(task.id)}
        <button type="button" class="timer-btn" onclick={() => timerState.stop()} disabled={timerState.busy}>
          ■ stop <span class="muted">{timerState.elapsed}</span>
        </button>
      {:else if !start.campaign_id}
        <span class="muted small">move this task into a campaign to time it</span>
      {:else}
        <button type="button" class="timer-btn" onclick={() => timerState.startTask(task.id)} disabled={timerState.busy}>▶ start</button>
        {#if timerState.running}
          <span class="muted small">stops {timerState.label}</span>
        {/if}
      {/if}
    </div>

    <div class="row">
      <span class="label">status</span>
      <div class="options">
        {#each statuses as s (s)}
          <button type="button" class={{ active: status === s }} onclick={() => (status = s)}>{s}</button>
        {/each}
      </div>
    </div>

    <div class="row">
      <span class="label">priority</span>
      <div class="options">
        {#each PRIORITIES as p (p)}
          <!-- clicking the chosen one clears it -->
          <button type="button" class={{ active: priority === p }} onclick={() => (priority = priority === p ? null : p)}>{p}</button>
        {/each}
      </div>
    </div>

    <label class="row">
      <span class="label">campaign</span>
      <select bind:value={campaignId}>
        <option value="">inbox</option>
        {#each groups as g (g.front.id)}
          <optgroup label={g.front.name}>
            {#each g.campaigns as c (c.id)}
              <option value={c.id}>{c.name}</option>
            {/each}
          </optgroup>
        {/each}
      </select>
    </label>

    <div class="dates">
      <label class="row">
        <span class="label">scheduled</span>
        <input type="date" bind:value={scheduledOn} />
        {#if scheduledOn}<button type="button" class="muted" onclick={() => (scheduledOn = '')}>clear</button>{/if}
      </label>
      <label class="row">
        <span class="label">due</span>
        <input type="date" bind:value={dueOn} />
        {#if dueOn}<button type="button" class="muted" onclick={() => (dueOn = '')}>clear</button>{/if}
      </label>
    </div>

    <div class="checklist">
      <span class="label">checklist {#if checklist.length}<span class="tally">{checklist.filter((i) => i.done).length}/{checklist.length}</span>{/if}</span>
      <ul>
        {#each checklist as item, i (i)}
          <li>
            <button type="button" class="tick" onclick={() => (item.done = !item.done)} aria-label={item.done ? 'Untick' : 'Tick'}>
              {#if item.done}<CheckSquareIcon size="1rem" weight="fill" />{:else}<SquareIcon size="1rem" />{/if}
            </button>
            <input class={{ done: item.done }} bind:value={item.text} aria-label="Checklist item" />
            <button type="button" class="remove" onclick={() => checklist.splice(i, 1)} aria-label="Remove item"><XIcon size="0.8rem" /></button>
          </li>
        {/each}
      </ul>
      <input class="add" bind:value={newItem} onkeydown={addItem} placeholder="+ add item" aria-label="Add checklist item" />
    </div>

    <label class="stack">
      <span class="label">notes</span>
      <textarea bind:value={notes} rows="6"></textarea>
    </label>

</Modal>

<style>
  .timer-btn { font-variant-numeric: tabular-nums; }
  .small { font-size: 0.8rem; }
  .dates { display: flex; flex-direction: column; gap: 0.6rem; }

  .checklist { display: flex; flex-direction: column; gap: 0.3rem; }
  .tally { margin-left: 0.5rem; }
  .checklist ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.15rem; }
  .checklist li { display: flex; align-items: center; gap: 0.5rem; }
  .checklist li input { flex: 1; padding: 0.15rem 0; border-bottom: 1px solid transparent; }
  .checklist li input:focus, .add:focus { border-bottom-color: var(--fg); }
  .checklist li input.done { color: var(--muted); text-decoration: line-through; }
  .tick, .remove { display: flex; }
  .remove { color: var(--muted); opacity: 0; }
  .checklist li:hover .remove, .remove:focus-visible { opacity: 1; }
  .add { padding: 0.15rem 0; border-bottom: 1px solid transparent; margin-left: 1.5rem; }
</style>
