<script lang="ts">
  import type { Choice } from '../lib/choice.svelte'
  import { Sort } from '../lib/sort.svelte'

  let { label, choice, counts }: { label: string; choice: Choice<any>; counts?: Record<string, number> } = $props()
</script>

<div class="choice" role="group" aria-label={label}>
  <span class="muted">{label}</span>
  {#each choice.options as option, i (option.id)}
    {#if i > 0}<span aria-hidden="true">/</span>{/if}
    <button
      type="button"
      class={{ active: choice.current === option.id }}
      aria-pressed={choice.current === option.id}
      onclick={() => choice.set(option.id)}
    >{option.label}{#if counts?.[option.id] !== undefined}<span class="dir">({counts[option.id]})</span>{/if}{#if choice.current === option.id && choice instanceof Sort && choice.directional}<span class="dir">({choice.dir})</span>{/if}</button>
  {/each}
</div>

<style>
  .choice {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    white-space: nowrap;
  }
  .muted { margin-right: 0.2rem; }
  .dir { display: inline-block; margin-left: 0.3em; text-decoration: none; }
</style>
