<script lang="ts">
  import type { components } from '../lib/api-types'
  import type { Campaign } from '../lib/api'
  import type { CampaignEditor } from '../lib/campaign-editor'
  import type { CampaignStatus } from '../lib/fronts.svelte'
  import FrontChip from './FrontChip.svelte'
  import Modal from './Modal.svelte'
  import { PRIORITIES, type Priority } from '../lib/priority'

  /** `editor` is the page's data store: frontsState or boardState. */
  let { campaign, editor, onClose }: { campaign: Campaign; editor: CampaignEditor; onClose: () => void } = $props()

  // svelte-ignore state_referenced_locally
  const start = { ...campaign, tag_front_ids: [...campaign.tag_front_ids] }
  let name = $state(start.name)
  let status = $state<CampaignStatus>(start.status)
  let priority = $state<Priority | null>(start.priority ?? null)
  let frontId = $state(start.front_id)
  let tags = $state<string[]>([...start.tag_front_ids])
  let dueOn = $state(start.due_on ?? '')
  let description = $state(start.description ?? '')
  let saving = $state(false)
  let saveError = $state<string | null>(null)
  // svelte-ignore state_referenced_locally
  let base = campaign

  const statuses: CampaignStatus[] = ['active', 'next', 'someday', 'done', 'dropped']
  const others = $derived(editor.fronts.filter((f) => f.id !== frontId))

  function toggleTag(id: string) {
    tags = tags.includes(id) ? tags.filter((t) => t !== id) : [...tags, id]
  }

  async function save() {
    if (!name.trim()) return
    const changes: Omit<components['schemas']['CampaignPatch'], 'version'> = {}
    if (name.trim() !== start.name) changes.name = name.trim()
    if (status !== start.status) changes.status = status
    if (priority !== (start.priority ?? null)) changes.priority = priority
    if (frontId !== start.front_id) changes.front_id = frontId
    const newTags = tags.filter((t) => t !== frontId).sort()
    if (JSON.stringify(newTags) !== JSON.stringify([...start.tag_front_ids].sort())) changes.tag_front_ids = newTags
    if ((dueOn || null) !== start.due_on) changes.due_on = dueOn || null
    if ((description.trim() || null) !== start.description) changes.description = description.trim() || null
    if (Object.keys(changes).length > 0) {
      saving = true
      const updated = await editor.updateCampaign(base, changes)
      saving = false
      if (!updated) {
        const latest = editor.findCampaign(campaign.id)
        if (latest && latest.version !== base.version) {
          base = latest
          saveError = 'This campaign was changed somewhere else. Save again to overwrite those changes, or cancel.'
        } else {
          saveError = editor.error ?? 'Could not save.'
        }
        return
      }
    }
    onClose()
  }
</script>

<Modal label="Edit campaign" {onClose} onSubmit={save} {saving} error={saveError}>
  <input class="field title" bind:value={name} aria-label="Name" />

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
    <span class="label">primary front</span>
    <select bind:value={frontId}>
      {#each editor.fronts as f (f.id)}
        <option value={f.id}>{f.name}</option>
      {/each}
    </select>
  </label>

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

  <label class="row">
    <span class="label">due</span>
    <input type="date" bind:value={dueOn} />
    {#if dueOn}<button type="button" class="muted" onclick={() => (dueOn = '')}>clear</button>{/if}
  </label>

  <label class="stack">
    <span class="label">description</span>
    <textarea bind:value={description} rows="4"></textarea>
  </label>
</Modal>

<style>
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 0.6rem;
  }
  /* Unselected fronts are faded; selected ones show in full colour. */
  .tag { opacity: 0.35; }
  .tag.on { opacity: 1; }
  .tag:hover { opacity: 0.8; }
  .tag :global(.chip) { min-width: 6rem; }
</style>
