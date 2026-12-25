<script lang="ts">
  import type { components } from '../lib/api-types'
  import type { Front } from '../lib/api'
  import { Autosave, watchChanges } from '../lib/autosave.svelte'
  import { frontsState } from '../lib/fronts.svelte'
  import { FRONT_PALETTE } from '../lib/palette'
  import Modal from './Modal.svelte'
  import { tip } from '../lib/tooltip.svelte'

  let { front, onClose }: { front: Front; onClose: () => void } = $props()

  // svelte-ignore state_referenced_locally
  const start = { ...front }
  let name = $state(start.name)
  let color = $state(start.color)
  let description = $state(start.description ?? '')

  type Changes = Omit<components['schemas']['FrontPatch'], 'version'>
  type Fields = { name: string; color: string; description: string | null }

  const current = (): Fields => ({
    name: name.trim() || saved.name, // an empty name isn't saved
    color: color.toLowerCase(),
    description: description.trim() || null,
  })

  // What the form last saved, and the entity whose version we send.
  // svelte-ignore state_referenced_locally
  let saved: Fields = { name: start.name, color: start.color, description: start.description }
  // svelte-ignore state_referenced_locally
  let base = front

  async function persist(): Promise<string | null | undefined> {
    const changes: Changes = {}
    for (const [k, v] of Object.entries(current()) as [keyof Fields, unknown][]) {
      if (v !== saved[k]) (changes as Record<string, unknown>)[k] = v
    }
    if (Object.keys(changes).length === 0) return undefined
    let updated = await frontsState.updateFront(base, changes)
    if (!updated) {
      // Changed elsewhere meanwhile: retry on the newest version with only our changes.
      const latest = frontsState.front(front.id)
      if (latest && latest.version !== base.version) {
        base = latest
        updated = await frontsState.updateFront(base, changes)
      }
    }
    if (!updated) return frontsState.error ?? 'Could not save.'
    base = updated
    saved = { ...saved, ...changes } as Fields
    return null
  }

  const autosave = new Autosave(persist)
  watchChanges(() => JSON.stringify([name, color, description]), () => autosave.schedule())
</script>


<Modal label="Edit front" {onClose} {autosave}>
  <input class="field title" bind:value={name} aria-label="Name" />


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
      <label class="custom" {@attach tip('Pick any colour')}>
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
