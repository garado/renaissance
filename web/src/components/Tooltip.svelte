<script lang="ts">
  import { tooltip } from '../lib/tooltip.svelte'

  /** Draws the open tooltip above its element (below if there's no room), kept inside the window. */
  const GAP = 6
  const MARGIN = 8

  let box = $state<HTMLElement>()
  let left = $state(0)
  let top = $state(0)

  $effect(() => {
    const a = tooltip.anchor
    void tooltip.text
    if (!a || !box) return
    const w = box.offsetWidth
    const h = box.offsetHeight
    left = Math.min(Math.max(a.left + a.width / 2 - w / 2, MARGIN), window.innerWidth - w - MARGIN)
    top = a.top - h - GAP >= MARGIN ? a.top - h - GAP : a.bottom + GAP
  })
</script>

{#if tooltip.anchor}
  <div class="tooltip" role="tooltip" bind:this={box} style:left="{left}px" style:top="{top}px">{tooltip.text}</div>
{/if}

<style>
  .tooltip {
    position: fixed;
    z-index: 1000;
    max-width: 22rem;
    padding: 0.3rem 0.5rem;
    background: var(--bg-raised);
    color: var(--fg);
    border: 1px solid var(--border-strong);
    font-size: 0.75rem;
    line-height: 1.4;
    white-space: pre-line; /* tooltips can have several lines */
    pointer-events: none;
  }
</style>
