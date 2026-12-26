<script lang="ts">
  import type { Toggle } from '../lib/toggle.svelte'

  /** "label  a / b": each toggle shows its current text, underlined while on. */
  let { label, toggles }: { label: string; toggles: Toggle[] } = $props()
</script>

<div class="toggles" role="group" aria-label={label}>
  <span class="muted">{label}</span>
  {#each toggles as t, i (t.label)}
    {#if i > 0}<span aria-hidden="true">/</span>{/if}
    <button class={{ active: t.on }} aria-pressed={t.on} onclick={() => t.flip()}>{t.text}</button>
  {/each}
</div>

<style>
  .toggles {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    white-space: nowrap;
  }
  .muted { margin-right: 0.2rem; }
</style>
