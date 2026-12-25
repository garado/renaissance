<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call, type Campaign, type Front } from '../lib/api'
  import { formatDuration, parseDuration, today } from '../lib/dates'
  import { errorMessage, isConflict } from '../lib/session.svelte'
  import { ulid } from '../lib/ulid'
  import Modal from './Modal.svelte'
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

  async function save() {
    if (!campaignId) {
      saveError = 'Pick a campaign.'
      return
    }
    if (minutes === undefined) {
      saveError = 'Duration not understood. Try 45m, 1h, 1h 30m or 1.5h.'
      return
    }
    const fields = { campaign_id: campaignId, worked_on: workedOn, minutes, note: note.trim() || null }
    saving = true
    try {
      if (start) {
        // Only what changed, with the version we loaded.
        const changes = Object.fromEntries(
          Object.entries(fields).filter(([k, v]) => v !== start[k as keyof typeof fields]),
        )
        if (Object.keys(changes).length > 0) {
          await call(api.PATCH('/work-logs/{id}', {
            params: { path: { id: start.id } },
            body: { version: start.version, ...changes },
          }))
        }
      } else {
        await call(api.POST('/work-logs', { body: { id, ...fields } }))
      }
      onSaved?.()
      onClose()
    } catch (err) {
      saveError = isConflict(err)
        ? 'This log was changed somewhere else. Close and open it again to see the latest.'
        : errorMessage(err)
    } finally {
      saving = false
    }
  }

  async function remove() {
    if (!start) return
    saving = true
    try {
      await call(api.PATCH('/work-logs/{id}', {
        params: { path: { id: start.id } },
        body: { version: start.version, deleted: true },
      }))
      onSaved?.()
      onClose()
    } catch (err) {
      saveError = isConflict(err)
        ? 'This log was changed somewhere else. Close and open it again to see the latest.'
        : errorMessage(err)
    } finally {
      saving = false
    }
  }
</script>

<Modal label={start ? 'Edit work log' : 'Log work'} {onClose} onSubmit={save} onDelete={start ? remove : undefined} {saving} error={saveError}>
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
