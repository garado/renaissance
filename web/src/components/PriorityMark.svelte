<script lang="ts">
  import type { Priority } from '../lib/priority'
  import { tip } from '../lib/tooltip.svelte'

  /** ↑ for high, ↓ for low; nothing for med or not set, to keep things quiet. */
  let { priority }: { priority: Priority | null | undefined } = $props()
</script>

{#if priority === 'high'}
  <span class="mark high" aria-label="high priority" {@attach tip('high priority')}>↑</span>
{:else if priority === 'low'}
  <span class="mark low" aria-label="low priority" {@attach tip('low priority')}>↓</span>
{/if}

<style>
  .mark { margin-right: 0.3rem; font-weight: 700; }
  .high { color: var(--fg); }
  .low { color: var(--muted); }
</style>
