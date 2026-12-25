<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call, type Campaign, type Front } from '../lib/api'
  import { formatDuration, parseDuration, today } from '../lib/dates'
  import { errorMessage, isConflict } from '../lib/session.svelte'
  import { ulid } from '../lib/ulid'
  import Modal from './Modal.svelte'
  import { refreshAll } from '../lib/refresh'
  import { undoState } from '../lib/undo.svelte'
  import { Autosave, watchChanges } from '../lib/autosave.svelte'
  import CampaignPicker from './CampaignPicker.svelte'

  type WorkLog = components['schemas']['WorkLog']

  /**
   * Logs new work, or edits/deletes `log` when given.
   * onSaved runs after a successful save or delete, so open pages can refresh.
   */
  let { log = null, onClose, onSaved }: { log?: WorkLog | null; onClose: () => void; onSaved?: () => void } = $props()

  const now = today()
  // svelte-ignore state_referenced_locally
  const start = log
  let fronts = $state<Front[]>([])
  let campaigns = $state<Campaign[]>([])
  let campaignId = $state(start?.campaign_id ?? '')
  let workedOn = $state(start?.worked_on ?? now)
  let duration = $state(start?.minutes ? formatDuration(start.minutes) : '')
  let note = $state(start?.note ?? '')
  let saving = $state(false)
  let saveError = $state<string | null>(null)
  // One id per new log, so pressing save twice can't log the work twice.
  const id = start?.id ?? ulid()

  /** Open campaigns (plus the log's own, even if closed): active first, then by front. */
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

  type Fields = { campaign_id: string; worked_on: string; minutes: number | null; note: string | null }

  // What was last saved (null until a new log is first created), and the log
  // whose version we send (null until then too).
  // svelte-ignore state_referenced_locally
  let saved: Fields | null = start
    ? { campaign_id: start.campaign_id, worked_on: start.worked_on, minutes: start.minutes, note: start.note }
    : null
  // svelte-ignore state_referenced_locally
  let base = $state<WorkLog | null>(start)
  let deleted = false

  /**
   * Saves on its own (see autosave below). A new log is created as soon as it
   * has a campaign; after that, only changed fields are sent.
   */
  async function persist(): Promise<string | null | undefined> {
    if (deleted) return undefined
    if (!campaignId) return base ? 'Pick a campaign.' : undefined // nothing to create yet
    if (minutes === undefined) return 'Duration not understood. Try 45m, 1h, 1h 30m or 1.5h.'
    const now: Fields = { campaign_id: campaignId, worked_on: workedOn, minutes, note: note.trim() || null }
    try {
      if (!base) {
        // The client-made id makes a retried create harmless.
        base = await call(api.POST('/work-logs', { body: { id, ...now } }))
        saved = now
        onSaved?.()
        return null
      }
      const changes = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== saved![k as keyof Fields]))
      if (Object.keys(changes).length === 0) return undefined
      const send = (version: number) => call(api.PATCH('/work-logs/{id}', {
        params: { path: { id: base!.id } },
        body: { version, ...changes },
      }))
      try {
        base = await send(base.version)
      } catch (err) {
        // Changed elsewhere meanwhile: retry on the newest version with only our changes.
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

  const autosave = new Autosave(persist)
  watchChanges(() => JSON.stringify([campaignId, workedOn, duration, note]), () => autosave.schedule())

  async function remove() {
    if (!base) return
    saving = true
    try {
      const gone = await call(api.PATCH('/work-logs/{id}', {
        params: { path: { id: base.id } },
        body: { version: base.version, deleted: true },
      }))
      deleted = true // nothing left to autosave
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


<Modal label={start ? 'Edit work log' : 'Log work'} {onClose} onDelete={base ? remove : undefined} {autosave} {saving} error={saveError}>
  <h2 class="title">{start ? 'edit work log' : 'log work'}</h2>

  <div class="row">
    <span class="label">campaign</span>
    <CampaignPicker campaigns={options} {fronts} bind:value={campaignId} />
  </div>

  <label class="row">
    <span class="label">day</span>
    <input type="date" bind:value={workedOn} max={now} />
  </label>

  <label class="row">
    <span class="label">duration</span>
    <input class={['duration', { invalid: minutes === undefined }]} bind:value={duration} placeholder="optional, e.g. 1h 30m" />
  </label>

  <label class="stack">
    <span class="label">note</span>
    <textarea bind:value={note} rows="3" placeholder="optional"></textarea>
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
</style>
