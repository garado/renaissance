<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import type { components } from '../lib/api-types'
  import { localDateOf, today } from '../lib/dates'
  import type { Campaign } from '../lib/api'
  import { Autosave, watchChanges } from '../lib/autosave.svelte'
  import type { CampaignEditor } from '../lib/campaign-editor'
  import type { CampaignStatus } from '../lib/fronts.svelte'
  import FrontChip from './FrontChip.svelte'
  import GroupPicker from './GroupPicker.svelte'
  import Select from './Select.svelte'
  import FuzzyDateInput from './FuzzyDateInput.svelte'
  import DateInput from './DateInput.svelte'
  import ChoiceControl from './ChoiceControl.svelte'
  import { Choice, useModalView } from '../lib/choice.svelte'
  import { groupsState } from '../lib/groups.svelte'
  import { errorMessage } from '../lib/session.svelte'
  import Modal from './Modal.svelte'
  import { Toggle } from '../lib/toggle.svelte'
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import { api, call } from '../lib/api'
  import { refreshAll } from '../lib/refresh'
  import { undoState } from '../lib/undo.svelte'
  import { PRIORITIES, type Priority } from '../lib/priority'
  import CampaignLogs from './CampaignLogs.svelte'
  import CampaignLinks from './CampaignLinks.svelte'
  import CampaignTasks from './CampaignTasks.svelte'
  import CampaignHabits from './CampaignHabits.svelte'
  import CampaignCounters from './CampaignCounters.svelte'
  import { modals, type Open } from '../lib/modals.svelte'
  import { autogrow } from '../lib/autogrow'
  import TimeRow from './TimeRow.svelte'

  let { campaign, editor, onClose }: { campaign: Campaign; editor: CampaignEditor; onClose: () => void } = $props()

  let addingTask = $state(false)
  let addingHabit = $state(false)
  let addingCounter = $state(false)
  // svelte-ignore state_referenced_locally
  let taskCount = $state(campaign.open_task_count)
  // svelte-ignore state_referenced_locally
  let habitCount = $state(campaign.active_habit_count)
  // svelte-ignore state_referenced_locally
  let counterCount = $state(campaign.counters.length)
  const sideView = new Choice('view.campaign-window', [
    { id: 'tasks', label: 'tasks', key: 't' },
    { id: 'habits', label: 'habits', key: 'h' },
    { id: 'counters', label: 'counters', key: 'c' },
    { id: 'logs', label: 'logs', key: 'l' },
  ])
  useModalView(sideView)

  // svelte-ignore state_referenced_locally
  const start = { ...campaign, tag_front_ids: [...campaign.tag_front_ids] }
  let name = $state(start.name)
  let status = $state<CampaignStatus>(start.status)
  // svelte-ignore state_referenced_locally
  let doneOn = $state(start.completed_at ? localDateOf(start.completed_at) : '')
  // svelte-ignore state_referenced_locally
  let savedDoneOn = doneOn
  const todayDate = today()
  let kind = $state<Campaign['kind']>(start.kind)
  let priority = $state<Priority | null>(start.priority ?? null)
  let tasksInherit = $state(start.tasks_inherit_priority)
  let tasksDates = $state(start.tasks_inherit_dates)
  let frontId = $state(start.front_id)
  let groupId = $state<string | null>(start.group_id)
  let tags = $state<string[]>([...start.tag_front_ids])
  let dueOn = $state(start.due_on ?? '')
  let scheduledOn = $state(start.scheduled_on ?? '')
  let description = $state(start.description ?? '')
  const more = new Toggle('campaign.more', 'more')
  // svelte-ignore state_referenced_locally
  let blockedBy = $state([...campaign.blocked_by])
  let addingLink = $state(false)

  const statuses = $derived<CampaignStatus[]>(kind === 'ongoing' ? ['active', 'next', 'someday', 'dropped'] : ['active', 'next', 'someday', 'done', 'dropped'])

  function setKind(k: Campaign['kind']) {
    kind = k
    if (k === 'ongoing' && status === 'done') status = 'active'
  }
  const others = $derived(editor.fronts.filter((f) => f.id !== frontId))
  const frontGroups = $derived(groupsState.inFront(frontId))
  let groupError = $state<string | null>(null)

  async function createGroup(name: string): Promise<string | null> {
    try {
      groupError = null
      return (await groupsState.create(frontId, name)).id
    } catch (err) {
      groupError = errorMessage(err) ?? 'Could not create the group.'
      return null
    }
  }

  function toggleTag(id: string) {
    tags = tags.includes(id) ? tags.filter((t) => t !== id) : [...tags, id]
  }

  type Changes = Omit<components['schemas']['CampaignPatch'], 'version'>
  type Fields = Required<Pick<Changes, 'name' | 'kind' | 'status' | 'priority' | 'tasks_inherit_priority' | 'tasks_inherit_dates' | 'front_id' | 'group_id' | 'tag_front_ids' | 'due_on' | 'scheduled_on' | 'description' | 'blocked_by'>>

  function current(): Fields {
    return {
      name: name.trim() || saved.name,
      kind,
      status,
      priority,
      tasks_inherit_priority: tasksInherit,
      tasks_inherit_dates: tasksDates,
      front_id: frontId,
      group_id: frontGroups.some((g) => g.id === groupId) ? groupId : null,
      tag_front_ids: tags.filter((t) => t !== frontId).sort(),
      due_on: dueOn || null,
      scheduled_on: scheduledOn || null,
      description: description.trim() || null,
      blocked_by: blockedBy,
    }
  }

  // svelte-ignore state_referenced_locally
  let saved: Fields = {
    name: start.name, kind: start.kind, status: start.status, priority: start.priority ?? null, tasks_inherit_priority: start.tasks_inherit_priority, tasks_inherit_dates: start.tasks_inherit_dates, front_id: start.front_id, group_id: start.group_id,
    tag_front_ids: [...start.tag_front_ids].sort(), due_on: start.due_on, scheduled_on: start.scheduled_on, description: start.description, blocked_by: [...start.blocked_by],
  }
  // svelte-ignore state_referenced_locally
  let base = campaign

  let deleted = false
  let deleteError = $state<string | null>(null)

  async function persist(): Promise<string | null | undefined> {
    if (deleted) return undefined
    const changes: Changes = {}
    for (const [k, v] of Object.entries(current()) as [keyof Fields, unknown][]) {
      if (JSON.stringify(v) !== JSON.stringify(saved[k])) (changes as Record<string, unknown>)[k] = v
    }
    if (status === 'done' && doneOn && doneOn !== savedDoneOn) changes.completed_on = doneOn
    if (Object.keys(changes).length === 0) return undefined
    let updated = await editor.updateCampaign(base, changes)
    if (!updated) {
      const latest = editor.findCampaign(campaign.id)
      if (latest && latest.version !== base.version) {
        base = latest
        updated = await editor.updateCampaign(base, changes)
      }
    }
    if (!updated) return editor.error ?? 'Could not save.'
    base = updated
    const { completed_on: _, ...kept } = changes
    saved = { ...saved, ...kept } as Fields
    doneOn = savedDoneOn = updated.completed_at ? localDateOf(updated.completed_at) : ''
    return null
  }

  async function remove() {
    deleted = true
    const gone = await editor.updateCampaign(base, { deleted: true })
    if (!gone) {
      deleted = false
      deleteError = editor.error ?? 'Could not delete.'
      return
    }
    refreshAll()
    onClose()
    undoState.offer(`Deleted "${gone.name}" and its tasks`, async () => {
      await call(api.PATCH('/campaigns/{id}', { params: { path: { id: gone.id } }, body: { version: gone.version, deleted: false } }))
      refreshAll()
    })
  }

  const autosave = new Autosave(persist)

  function switchTo(open: Open) {
    void autosave.flush()
    onClose()
    modals.show(open, { kind: 'campaign', campaign: base })
  }
  watchChanges(
    () => JSON.stringify([name, kind, scheduledOn, status, doneOn, priority, tasksInherit, tasksDates, frontId, groupId, tags, dueOn, description, blockedBy]),
    () => autosave.schedule(),
  )
</script>

<Modal label="Edit campaign" {onClose} {autosave} onDelete={remove} error={deleteError} wide tall>
  <div class="cols">
  <div class="fields">
  <div class="heading">
    <span class="label">campaign<BlockedMark id={campaign.id} /></span>
    <input class="field title" bind:value={name} aria-label="Name" />
  </div>

  <TimeRow campaignId={campaign.id} />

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
        <button type="button" class={{ active: priority === p }} onclick={() => (priority = priority === p ? null : p)}>{p}</button>
      {/each}
    </div>
  </div>

  <div class="row">
    <span class="label">scheduled</span>
    <FuzzyDateInput value={scheduledOn || null} label="Scheduled" onChange={(v) => (scheduledOn = v ?? '')} />
  </div>

  <div class="row">
    <span class="label">due</span>
    <FuzzyDateInput value={dueOn || null} label="Due" onChange={(v) => (dueOn = v ?? '')} />
  </div>

  <div class="stack">
    <div class="links-head">
      <span class="label">links ({blockedBy.length})</span>
      <button type="button" class="plus" onclick={() => (addingLink = true)} aria-label="Add a link">+</button>
    </div>
    <CampaignLinks campaignId={campaign.id} bind:blockedBy bind:adding={addingLink} onOpen={(task) => switchTo({ kind: 'task', task })} />
  </div>

  <label class="stack">
    <span class="label">description</span>
    <textarea bind:value={description} rows="1" placeholder="Enter description text" {@attach autogrow}></textarea>
  </label>

  <button type="button" class="more" onclick={() => more.flip()}>
    {more.on ? 'less' : 'more'}{#if more.on}<CaretDownIcon size="0.7rem" />{:else}<CaretRightIcon size="0.7rem" />{/if}
  </button>
  {#if more.on}
  <div class="row">
    <span class="label">type</span>
    <div class="options">
      <button type="button" class={{ active: kind === 'project' }} onclick={() => setKind('project')}>project</button>
      <button type="button" class={{ active: kind === 'ongoing' }} onclick={() => setKind('ongoing')}>ongoing</button>
    </div>
  </div>

  <div class="row">
    <span class="label">task priority</span>
    <div class="options">
      <button type="button" class={{ active: !tasksInherit }} onclick={() => (tasksInherit = false)}>own</button>
      <button type="button" class={{ active: tasksInherit }} onclick={() => (tasksInherit = true)}>inherit</button>
    </div>
  </div>

  <div class="row">
    <span class="label">task dates</span>
    <div class="options">
      <button type="button" class={{ active: !tasksDates }} onclick={() => (tasksDates = false)}>own</button>
      <button type="button" class={{ active: tasksDates }} onclick={() => (tasksDates = true)}>campaign</button>
    </div>
  </div>

  <div class="row">
    <span class="label">primary front</span>
    <Select
      label="Primary front"
      options={editor.fronts.map((f) => ({ value: f.id, label: f.name }))}
      bind:value={frontId}
      onchange={() => (groupId = null)}
    />
  </div>

  <div class="row">
    <span class="label">group</span>
    <GroupPicker groups={frontGroups} value={groupId} onPick={(id) => (groupId = id)} onCreate={createGroup} />
  </div>
  {#if groupError}<p class="group-error">{groupError}</p>{/if}

  <div class="row">
    <span class="label">other fronts</span>
    <div class="tags">
      {#each others as f (f.id)}
        <button
          type="button"
          class={['tag', { on: tags.includes(f.id) }]}
          aria-pressed={tags.includes(f.id)}
          onclick={() => toggleTag(f.id)}
        ><FrontChip front={f} /></button>
      {/each}
    </div>
  </div>

  {/if}
  </div>
  <div class="side">
    <div class="side-head">
      <ChoiceControl label="view" choice={sideView} counts={{ tasks: taskCount, habits: habitCount, counters: counterCount }} />
      {#if sideView.current === 'tasks'}
        <button type="button" class="plus" onclick={() => (addingTask = true)} aria-label="Add a task">+</button>
      {:else if sideView.current === 'habits'}
        <button type="button" class="plus" onclick={() => (addingHabit = true)} aria-label="Add a habit">+</button>
      {:else if sideView.current === 'counters'}
        <button type="button" class="plus" onclick={() => (addingCounter = true)} aria-label="Add a counter">+</button>
      {:else}
        <button type="button" class="plus" onclick={() => switchTo({ kind: 'new-log', campaignId: campaign.id })} aria-label="Add a log">+</button>
      {/if}
    </div>
    <div class="side-body">
    {#if sideView.current === 'tasks'}
      <CampaignTasks bind:adding={addingTask} bind:count={taskCount} campaignId={campaign.id} onOpen={(task) => switchTo({ kind: 'task', task })} />
    {:else if sideView.current === 'habits'}
      <CampaignHabits bind:adding={addingHabit} bind:count={habitCount} campaignId={campaign.id} onOpen={(habit) => switchTo({ kind: 'habit', habit })} />
    {:else if sideView.current === 'counters'}
      <CampaignCounters
        bind:adding={addingCounter}
        bind:count={counterCount}
        campaignId={campaign.id}
        onOpen={(counter) => switchTo({ kind: 'counter', counter })}
        onLog={(counter) => switchTo({ kind: 'new-log', campaignId: campaign.id, counterId: counter.id })}
      />
    {:else}
      <CampaignLogs campaignId={campaign.id} onOpen={(log) => switchTo({ kind: 'log', log })} />
    {/if}
    </div>
  </div>
  </div>
</Modal>


<style>
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 0.6rem;
  }
  .tag { opacity: 0.35; }
  .tag.on { opacity: 1; }
  .tag:hover { opacity: 0.8; }
  .tag :global(.chip) { min-width: 6rem; }
  .group-error { color: var(--danger); margin: 0; font-size: 0.85rem; }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 2.5rem;
  }
  .fields { display: flex; flex-direction: column; gap: 0.6rem; min-width: 0; }
  .more { display: inline-flex; align-items: center; gap: 0.3rem; align-self: flex-start; margin-top: 0.75rem; font-size: 0.8rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }
  .more:hover { color: var(--fg); }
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
</style>
