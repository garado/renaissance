<script lang="ts">
  import { flipAll, type Toggle } from '../lib/toggle.svelte'

  let { label, toggles }: { label: string; toggles: Toggle[] } = $props()
</script>

<div class="toggles" role="group" aria-label={label}>
  <span class="muted">{label}</span>
  {#each toggles as t, i (t.label)}
    {#if i > 0}<span aria-hidden="true">/</span>{/if}
    <button class={{ active: t.on }} aria-pressed={t.on} onclick={() => t.flip()}>{t.text}</button>
  {/each}
  {#if toggles.length > 1}
    <button class="all" onclick={() => flipAll(toggles)}>toggle all</button>
  {/if}
</div>

<style>
  .toggles {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    white-space: nowrap;
  }
  .muted { margin-right: 0.2rem; }
  .all { margin-left: 0.8rem; }
</style>
