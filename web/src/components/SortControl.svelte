<script lang="ts" generics="T">
  import type { Sort } from '../lib/sort.svelte'

  let { sort }: { sort: Sort<T> } = $props()
</script>

<div class="sort" role="group" aria-label="Sort">
  <span class="muted">sort</span>
  {#each sort.options as option, i (option.id)}
    {#if i > 0}<span class="sep" aria-hidden="true">/</span>{/if}
    <button
      class={{ active: sort.current === option.id }}
      aria-pressed={sort.current === option.id}
      onclick={() => sort.set(option.id)}
    >{option.label}</button>
  {/each}
</div>

<style>
  .sort {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    white-space: nowrap;
  }
  .muted { margin-right: 0.2rem; }
</style>
