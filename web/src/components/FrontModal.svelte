<script lang="ts">
  import type { components } from '../lib/api-types'
  import type { Front } from '../lib/api'
  import { frontsState } from '../lib/fronts.svelte'
  import { FRONT_PALETTE } from '../lib/palette'
  import Modal from './Modal.svelte'

  let { front, onClose }: { front: Front; onClose: () => void } = $props()

  // svelte-ignore state_referenced_locally
  const start = { ...front }
  let name = $state(start.name)
  let status = $state(start.status)
  let color = $state(start.color)
  let description = $state(start.description ?? '')
  let saving = $state(false)
  let saveError = $state<string | null>(null)
  // svelte-ignore state_referenced_locally
  let base = front

  async function save() {
    if (!name.trim()) return
    const changes: Omit<components['schemas']['FrontPatch'], 'version'> = {}
    if (name.trim() !== start.name) changes.name = name.trim()
    if (status !== start.status) changes.status = status
    if (color.toLowerCase() !== start.color) changes.color = color.toLowerCase()
    if ((description.trim() || null) !== start.description) changes.description = description.trim() || null
    if (Object.keys(changes).length > 0) {
      saving = true
      const updated = await frontsState.updateFront(base, changes)
      saving = false
      if (!updated) {
        const latest = frontsState.front(front.id)
        if (latest && latest.version !== base.version) {
          base = latest
          saveError = 'This front was changed somewhere else. Save again to overwrite those changes, or cancel.'
        } else {
          saveError = frontsState.error ?? 'Could not save.'
        }
        return
      }
    }
    onClose()
  }
</script>

<Modal label="Edit front" {onClose} onSubmit={save} {saving} error={saveError}>
  <input class="field title" bind:value={name} aria-label="Name" />

  <div class="row">
    <span class="label">status</span>
    <div class="options">
      {#each ['active', 'paused'] as const as s (s)}
        <button type="button" class={{ active: status === s }} onclick={() => (status = s)}>{s}</button>
      {/each}
    </div>
  </div>

  <div class="row">
    <span class="label">colour</span>
    <div class="swatches">
      {#each FRONT_PALETTE as c (c)}
        <button
          type="button"
          class={['swatch', { picked: color.toLowerCase() === c }]}
          style:--c={c}
          aria-label="Colour {c}"
          aria-pressed={color.toLowerCase() === c}
          onclick={() => (color = c)}
        ></button>
      {/each}
      <label class="custom" title="Pick any colour">
        <input type="color" bind:value={color} aria-label="Custom colour" />
        <span class="muted">custom</span>
      </label>
    </div>
  </div>

  <label class="stack">
    <span class="label">description</span>
    <textarea bind:value={description} rows="4"></textarea>
  </label>
</Modal>

<style>
  .swatches {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .swatch {
    width: 1.1rem;
    height: 1.1rem;
    background: var(--c);
    border: 1px solid var(--c);
    outline-offset: 2px;
  }
  .swatch.picked { outline: 1px solid var(--fg); }
  .custom {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-left: 0.4rem;
    cursor: pointer;
    font-size: 0.85rem;
  }
  input[type='color'] {
    width: 1.1rem;
    height: 1.1rem;
    padding: 0;
    border: 1px solid var(--border-strong);
    cursor: pointer;
  }
  input[type='color']::-webkit-color-swatch-wrapper { padding: 0; }
  input[type='color']::-webkit-color-swatch { border: none; }
  input[type='color']::-moz-color-swatch { border: none; }
</style>
