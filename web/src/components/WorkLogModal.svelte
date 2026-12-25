<script lang="ts">
  import { api, call, type Campaign, type Front } from '../lib/api'
  import { parseDuration, today } from '../lib/dates'
  import { errorMessage } from '../lib/session.svelte'
  import { ulid } from '../lib/ulid'
  import Modal from './Modal.svelte'
  import CampaignPicker from './CampaignPicker.svelte'

  /** onSaved runs after a successful save, so the open page can refresh. */
  let { onClose, onSaved }: { onClose: () => void; onSaved?: () => void } = $props()

  const now = today()
  let fronts = $state<Front[]>([])
  let campaigns = $state<Campaign[]>([])
  let campaignId = $state('')
  let workedOn = $state(now)
  let duration = $state('')
  let note = $state('')
  let saving = $state(false)
  let saveError = $state<string | null>(null)
  // One id per window, so pressing save twice can't log the work twice.
  const id = ulid()

  /** Open campaigns: active first, then next, then someday; by front within each. */
  const rank = { active: 0, next: 1, someday: 2, done: 3, dropped: 4 } as const
  const options = $derived(
    campaigns
      .filter((c) => c.status === 'active' || c.status === 'next' || c.status === 'someday')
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
    saving = true
    try {
      await call(api.POST('/work-logs', {
        body: { id, campaign_id: campaignId, worked_on: workedOn, minutes, note: note.trim() || null },
      }))
      onSaved?.()
      onClose()
    } catch (err) {
      saveError = errorMessage(err)
    } finally {
      saving = false
    }
  }
</script>

<Modal label="Log work" {onClose} onSubmit={save} {saving} error={saveError}>
  <h2 class="title">log work</h2>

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
