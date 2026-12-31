<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call, type Campaign, type Front } from '../lib/api'
  import { formatDuration, parseDuration, today } from '../lib/dates'
  import { errorMessage, isConflict } from '../lib/session.svelte'
  import { ulid } from '../lib/ulid'
  import Modal from './Modal.svelte'
  import DateInput from './DateInput.svelte'
  import { refreshAll } from '../lib/refresh'
  import { undoState } from '../lib/undo.svelte'
  import { Autosave, watchChanges } from '../lib/autosave.svelte'
  import CampaignPicker from './CampaignPicker.svelte'
  import { timerState } from '../lib/timer.svelte'
  import { tip } from '../lib/tooltip.svelte'
  import { autogrow } from '../lib/autogrow'
  import { store } from '../lib/store.svelte'
  import Select, { type SelectOption } from './Select.svelte'
  import XIcon from 'phosphor-svelte/lib/XIcon'

  type WorkLog = components['schemas']['WorkLog']

  let { log = null, campaign = '', taskId = null, taskTitle = null, counter = null, journal: startJournal = false, onClose, onSaved }: {
    journal?: boolean
    counter?: string | null
    log?: WorkLog | null
    campaign?: string
    taskId?: string | null
    taskTitle?: string | null
    onClose: () => void
    onSaved?: () => void
  } = $props()

  const now = today()
  // svelte-ignore state_referenced_locally
  const start = log
  let fronts = $state<Front[]>([])
  let campaigns = $state<Campaign[]>([])
  // svelte-ignore state_referenced_locally
  let campaignId = $state(start?.campaign_id ?? campaign)
  // svelte-ignore state_referenced_locally
  let journal = $state(start ? start.campaign_id === null : startJournal)
  // svelte-ignore state_referenced_locally
  let taskIds = $state<string[]>(start ? start.task_ids : taskId ? [taskId] : [])
  // svelte-ignore state_referenced_locally
  const startTitles = new Map(start?.task_id ? [[start.task_id, start.task_title]] : taskId ? [[taskId, taskTitle]] : [])
  // svelte-ignore state_referenced_locally
  const startCampaign = campaignId
  // tasks follow the campaign: switching campaigns hides them (and drops them on save)
  const chosen = $derived(journal ? [] : taskIds.filter((id) => {
    const t = store.task(id)
    return t ? t.campaign_id === campaignId : campaignId === startCampaign
  }))
  const titleOf = (id: string) => store.task(id)?.title ?? startTitles.get(id) ?? '-'
  const taskOptions = $derived.by((): SelectOption[] => {
    const left = store.tasks.filter((t) => t.campaign_id === campaignId && t.status !== 'dropped' && !chosen.includes(t.id))
    return [
      { value: '', label: '-' },
      ...left.filter((t) => t.status !== 'done').map((t) => ({ value: t.id, label: t.title })),
      ...left.filter((t) => t.status === 'done').map((t) => ({ value: t.id, label: t.title, group: 'done' })),
    ]
  })
  let adding = $state('')
  function addTask(id: string) {
    if (id && !taskIds.includes(id)) taskIds = [...chosen, id]
    adding = ''
  }
  let workedOn = $state(start?.worked_on ?? now)
  let duration = $state(start?.minutes ? formatDuration(start.minutes) : '')
  let note = $state(start?.note ?? '')
  let sensitive = $state(start?.sensitive ?? false)
  let saving = $state(false)
  let saveError = $state<string | null>(null)
  const id = start?.id ?? ulid()

  const rank = { active: 0, next: 1, someday: 2, done: 3, dropped: 4 } as const
  const options = $derived(
    campaigns
      .filter((c) => c.status === 'active' || c.status === 'next' || c.status === 'someday' || c.id === start?.campaign_id)
      .sort((a, b) =>
        rank[a.status] - rank[b.status] ||
        fronts.findIndex((f) => f.id === a.front_id) - fronts.findIndex((f) => f.id === b.front_id)),
  )

  const minutes = $derived(parseDuration(duration))

  $effect(() => {
    void (async () => {
      try {
        ;[fronts, campaigns] = await Promise.all([call(api.GET('/fronts')), call(api.GET('/campaigns'))])
      } catch (err) {
        saveError = errorMessage(err)
      }
    })()
  })

  // svelte-ignore state_referenced_locally
  let counterId = $state<string | null>(start?.counter_id ?? counter)
  // svelte-ignore state_referenced_locally
  let amountText = $state(start?.amount != null ? String(start.amount) : counter ? '1' : '')
  const counters = $derived((campaigns.find((c) => c.id === campaignId)?.counters ?? []).filter((c) => c.measure === 'count'))
  // until campaigns load, keep what we were given
  const counting = $derived(campaigns.length === 0 || counters.some((c) => c.id === counterId) ? counterId : null)
  const amount = $derived.by(() => {
    if (!counting) return null
    const n = Number(amountText.trim() || '1')
    return Number.isFinite(n) && n !== 0 ? n : undefined
  })

  type Fields = { campaign_id: string | null; task_ids: string[]; worked_on: string; minutes: number | null; note: string | null; counter_id: string | null; amount: number | null; sensitive: boolean }

  // svelte-ignore state_referenced_locally
  let saved: Fields | null = start
    ? { campaign_id: start.campaign_id, task_ids: start.task_ids, worked_on: start.worked_on, minutes: start.minutes, note: start.note, counter_id: start.counter_id, amount: start.amount, sensitive: start.sensitive }
    : null
  // svelte-ignore state_referenced_locally
  let base = $state<WorkLog | null>(start)
  let deleted = false

  async function persist(): Promise<string | null | undefined> {
    if (deleted) return undefined
    if (!base && fieldsKey() === untouched) return undefined
    if (journal && !note.trim()) return base ? 'needs a note' : undefined
    if (!journal && !campaignId) return base ? 'Pick a campaign.' : undefined
    if (minutes === undefined && !journal) return 'Duration not understood. Try 45m, 1h, 1h 30m or 1.5h.'
    if (amount === undefined) return 'Amount must be a number other than 0.'
    const now: Fields = journal
      ? { campaign_id: null, task_ids: [], worked_on: workedOn, minutes: null, note: note.trim() || null, counter_id: null, amount: null, sensitive }
      : { campaign_id: campaignId, task_ids: chosen, worked_on: workedOn, minutes: minutes ?? null, note: note.trim() || null, counter_id: counting, amount, sensitive }
    try {
      if (!base) {
        base = await call(api.POST('/work-logs', { body: { id, ...now } }))
        saved = now
        onSaved?.()
        return null
      }
      const changes = Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(saved![k as keyof Fields])))
      if (Object.keys(changes).length === 0) return undefined
      const send = (version: number) => call(api.PATCH('/work-logs/{id}', {
        params: { path: { id: base!.id } },
        body: { version, ...changes },
      }))
      try {
        base = await send(base.version)
      } catch (err) {
        const latest = (err as { body?: { error?: { details?: { current?: WorkLog } } } }).body?.error?.details?.current
        if (!isConflict(err) || !latest) throw err
        base = await send(latest.version)
      }
      saved = { ...saved!, ...changes }
      onSaved?.()
      return null
    } catch (err) {
      return errorMessage(err) ?? 'Could not save.'
    }
  }

  const fieldsKey = () => JSON.stringify([journal, sensitive, campaignId, chosen, workedOn, duration, note, counterId, amountText])
  // a new log closed untouched was a misclick: create nothing
  const untouched = fieldsKey()
  const autosave = new Autosave(persist)
  watchChanges(() => JSON.stringify([journal, sensitive, campaignId, chosen, workedOn, duration, note, counting, amountText]), () => autosave.schedule())

  async function resume() {
    await autosave.flush()
    onClose()
    await timerState.resume()
    refreshAll()
  }

  async function remove() {
    if (!base) return
    saving = true
    try {
      const gone = await call(api.PATCH('/work-logs/{id}', {
        params: { path: { id: base.id } },
        body: { version: base.version, deleted: true },
      }))
      deleted = true
      onSaved?.()
      onClose()
      undoState.offer('Deleted the work log', async () => {
        await call(api.PATCH('/work-logs/{id}', { params: { path: { id: gone.id } }, body: { version: gone.version, deleted: false } }))
        refreshAll()
      })
    } catch (err) {
      saveError = isConflict(err)
        ? 'This log was changed somewhere else. Close and open it again to see the latest.'
        : errorMessage(err)
    } finally {
      saving = false
    }
  }
</script>

<Modal wide label={start ? "Edit work log" : "Log work"} {onClose} onDelete={base ? remove : undefined} {autosave} {saving} error={saveError}>
  <h2 class="title">{journal ? 'journal' : start ? 'Edit work log' : 'log work'}</h2>

  {#if base && !timerState.running && timerState.resumable?.id === base.id}
    <div class="row">
      <span class="label">timer</span>
      <button type="button" onclick={resume} disabled={timerState.busy} {@attach tip('keep timing it, as if it never stopped')}>▶ resume</button>
    </div>
  {/if}

  <div class="row">
    <span class="label">type</span>
    <div class="options">
      <button type="button" class={{ active: !journal }} onclick={() => (journal = false)}>campaign</button>
      <button type="button" class={{ active: journal }} onclick={() => (journal = true)}>journal</button>
    </div>
  </div>
  {#if !journal}
  <div class="row">
    <span class="label">campaign</span>
    <CampaignPicker campaigns={options} {fronts} bind:value={campaignId} />
  </div>
  {/if}
  {#if !journal && campaignId}
    <div class="row">
      <span class="label">tasks</span>
      <div class="tasks">
        {#each chosen as id (id)}
          <span class="task">{titleOf(id)}<button type="button" class="remove" onclick={() => (taskIds = chosen.filter((x) => x !== id))} aria-label="Remove task"><XIcon size="0.8rem" /></button></span>
        {/each}
        {#if taskOptions.length > 1}
          <Select options={taskOptions} bind:value={adding} label="Add a task" onchange={addTask} />
        {/if}
      </div>
    </div>
  {/if}

  <div class="row">
    <span class="label">day</span>
    <DateInput bind:value={workedOn} max={now} label="Day" />
  </div>

  {#if counters.length > 0 && !journal}
    <div class="row">
      <span class="label">counts</span>
      <div class="counts">
        <div class="options">
          <button type="button" class={{ active: !counting }} onclick={() => (counterId = null)}>none</button>
          {#each counters as c (c.id)}
            <button type="button" class={{ active: counting === c.id }} onclick={() => (counterId = c.id)}>{c.name}</button>
          {/each}
        </div>
        {#if counting}
          <input class={['amount', { invalid: amount === undefined }]} bind:value={amountText} inputmode="decimal" placeholder="1" aria-label="Amount" />
        {/if}
      </div>
    </div>
  {/if}

  {#if !journal}
  <label class="row">
    <span class="label">duration</span>
    <input class={['duration', { invalid: minutes === undefined }]} bind:value={duration} placeholder="optional, e.g. 1h 30m" />
  </label>
  {/if}

  <div class="row">
    <span class="label">sensitive</span>
    <div class="options">
      <button type="button" class={{ active: !sensitive }} onclick={() => (sensitive = false)}>no</button>
      <button type="button" class={{ active: sensitive }} onclick={() => (sensitive = true)}>yes</button>
    </div>
  </div>

  {#if base && base.ticked.length > 0}
    <div class="row">
      <span class="label">subtasks<br>completed</span>
      <span class="ticked">{#each base.ticked as text, i (i)}<span>✓ {text}</span>{/each}</span>
    </div>
  {/if}

  <label class="stack">
    <span class="label">note</span>
    <textarea bind:value={note} rows="1" placeholder={journal ? '-' : 'optional'} {@attach autogrow}></textarea>
  </label>
</Modal>

<style>
  h2 { font-weight: 400; margin: 0; }
  .duration {
    flex: 1;
    border-bottom: 1px solid var(--fg);
    padding: 0.2rem 0;
  }
  .duration.invalid { border-bottom-color: var(--danger); }
  .counts { display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; align-items: baseline; }
  .amount { width: 4rem; border-bottom: 1px solid var(--fg); padding: 0.2rem 0; }
  .amount.invalid { border-bottom-color: var(--danger); }
  .ticked { display: flex; flex-direction: column; }
  .tasks { display: flex; flex-direction: column; gap: 0.2rem; flex: 1; min-width: 0; }
  .task { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
  .remove { color: var(--muted); display: inline-flex; }
  .remove:hover { color: var(--fg); }
</style>
