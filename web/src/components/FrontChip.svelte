<script lang="ts">
  import type { Front } from '../lib/api'

  let { front }: { front: Front } = $props()
</script>

<!-- Fill, border and text are all derived from the front's one stored colour. -->
<span class="chip" style:--c={front.color}>{front.name.replace(/^the\s+|\s+front$/gi, '')}</span>

<style>
  .chip {
    display: inline-block;
    min-width: 7.5rem;
    padding: 0 0.5rem;
    font-size: 0.8rem;
    line-height: 1.35;
    text-align: center;
    text-transform: capitalize;
    white-space: nowrap;
    border: 1px solid var(--c);
    background: color-mix(in srgb, var(--c) 62%, white);
    color: color-mix(in srgb, var(--c) 45%, black);
  }
</style>
