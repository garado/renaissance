<script lang="ts">
  import { tip } from '../lib/tooltip.svelte'
  import { parseRepeat, repeatLabel } from '../lib/repeat'

  let { value, onChange }: { value: string | null; onChange: (value: string | null) => void } = $props()

  const presets = [
    { id: '1d', label: 'daily' },
    { id: '1w', label: 'weekly' },
    { id: '1m', label: 'monthly' },
    { id: '1y', label: 'yearly' },
  ]

  let customOpen = $state(false)
  const custom = $derived(customOpen || (value !== null && !presets.some((p) => p.id === value)))
  let text = $state('')
  let invalid = $state(false)

  $effect(() => {
    if (!invalid) text = value && custom ? repeatLabel(value) : ''
  })

  function commit() {
    const parsed = parseRepeat(text)
    if (parsed === undefined) {
      invalid = true
      return false
    }
    invalid = false
    if (parsed === null) customOpen = false
    if (parsed !== value) onChange(parsed)
    return true
  }
</script>

<div class="repeat">
  <div class="options">
    {#each presets as p (p.label)}
      <button
        type="button"
        class={{ active: !custom && value === p.id }}
        onclick={() => {
          customOpen = false
          invalid = false
          onChange(value === p.id ? null : p.id)
        }}
      >{p.label}</button>
    {/each}
    <button
      type="button"
      class={{ active: custom }}
      onclick={() => {
        if (!custom) return (customOpen = true)
        customOpen = false
        invalid = false
        if (value !== null) onChange(null)
      }}
    >custom</button>
  </div>
  {#if custom}
    <input
      class={{ invalid }}
      bind:value={text}
      placeholder="every 2 weeks"
      aria-label="Repeat every"
      onblur={commit}
      onkeydown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          if (commit()) e.currentTarget.blur()
        }
      }}
      {@attach tip(invalid ? 'try every 2 weeks, 3 months or 10 days' : undefined)}
      {@attach (el) => { if (customOpen && !value) el.focus() }}
    />
  {/if}
</div>

<style>
  .repeat { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
  .options { flex-wrap: nowrap; }
  input {
    width: 14rem;
    max-width: 100%;
    padding: 0.2rem 0;
    border-bottom: 1px solid var(--fg);
  }
  input.invalid { border-bottom-color: var(--danger); }
</style>
